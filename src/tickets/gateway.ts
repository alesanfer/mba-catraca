import { randomInt } from 'node:crypto';
import type pg from 'pg';
import { config } from '../config.js';
import { withTx, type Db } from '../db/pool.js';

export type GatewayOutcome = 'approved' | 'declined';

export interface GatewayDecision {
  outcome: GatewayOutcome;
  delayMs: number;
}

/** Faixas usadas (dentro das do brief, com folga para o polling do despachante). */
export const FAST_RANGE_MS: [number, number] = [2000, 4500];
export const SLOW_RANGE_MS: [number, number] = [30000, 38000];

export function isValidCardNumber(card: unknown): card is string {
  return typeof card === 'string' && /^\d{16}$/.test(card);
}

/**
 * Gateway simulado (modo padrão): decide pelo final do cartão.
 * 0001 aprova (rápido) · 0002 recusa (rápido) · 0003 aprova (lento) · 0004 recusa (lento) · outro recusa (rápido).
 */
export function decideSimulated(card: string, scale = config.gatewayDelayScale): GatewayDecision {
  const last4 = card.slice(-4);
  const slow = last4 === '0003' || last4 === '0004';
  const outcome: GatewayOutcome = last4 === '0001' || last4 === '0003' ? 'approved' : 'declined';
  const [min, max] = slow ? SLOW_RANGE_MS : FAST_RANGE_MS;
  return { outcome, delayMs: Math.round(randomInt(min, max + 1) * scale) };
}

/** Envia a cobrança ao gateway (na mesma transação da compra). A resposta chega depois, pelo despachante. */
export async function requestAuthorization(client: pg.PoolClient, ticketId: string, card: string): Promise<void> {
  if (config.gatewayMode !== 'simulated') throw new Error(`GATEWAY_MODE não suportado: ${config.gatewayMode}`);
  const { outcome, delayMs } = decideSimulated(card);
  await client.query(
    `INSERT INTO gateway_charges (ticket_id, outcome, respond_at) VALUES ($1, $2, now() + make_interval(secs => $3::float / 1000))`,
    [ticketId, outcome, delayMs],
  );
}

/**
 * R08 + base de R11: aplica a resposta do gateway somente se o ingresso ainda estiver pendente.
 * Retorna true se mudou o status.
 */
export async function applyGatewayResponse(db: Db, ticketId: string, outcome: GatewayOutcome): Promise<boolean> {
  const { rowCount } = await db.query(
    `UPDATE tickets SET status = $2, resolved_at = now() WHERE id = $1 AND status = 'pending'`,
    [ticketId, outcome === 'approved' ? 'confirmed' : 'declined'],
  );
  return (rowCount ?? 0) > 0;
}

/** Entrega as respostas vencidas. Seguro com mais de um processo (SKIP LOCKED). */
export async function dispatchDueResponses(limit = 500): Promise<number> {
  return withTx(async (client) => {
    const { rows } = await client.query<{ ticketId: string; outcome: GatewayOutcome }>(
      `SELECT ticket_id AS "ticketId", outcome FROM gateway_charges
       WHERE delivered_at IS NULL AND respond_at <= now()
       ORDER BY respond_at LIMIT $1 FOR UPDATE SKIP LOCKED`,
      [limit],
    );
    for (const r of rows) {
      await applyGatewayResponse(client, r.ticketId, r.outcome);
      await client.query('UPDATE gateway_charges SET delivered_at = now() WHERE ticket_id = $1', [r.ticketId]);
    }
    return rows.length;
  });
}

export function startGatewayDispatcher(intervalMs = config.gatewayPollMs): () => void {
  let running = false;
  let stopped = false;
  const timer = setInterval(async () => {
    if (running || stopped) return;
    running = true;
    try {
      await dispatchDueResponses();
    } catch (err) {
      if (!stopped) console.error('[gateway] falha ao despachar respostas', err);
    } finally {
      running = false;
    }
  }, intervalMs);
  return () => {
    stopped = true;
    clearInterval(timer);
  };
}
