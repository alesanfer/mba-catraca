import { withTx } from '../db/pool.js';
import { getEventForUpdate } from '../events/repo.js';

export type CancelResult =
  | { ok: true; refunded: number; cancelled: number }
  | { ok: false; error: 'not_found' | 'not_published' };

/**
 * R11: cancela um evento publicado, de forma irreversível, numa única transação.
 * - Trava a linha do evento (mesma trava da compra): nenhuma compra entra depois do cancelamento.
 * - confirmed → refunded, pending → cancelled. Como nada fica pendente, respostas tardias do gateway
 *   (que só alteram `pending`) são descartadas.
 */
export async function cancelEvent(eventId: string, organizerId: string): Promise<CancelResult> {
  return withTx(async (client) => {
    const event = await getEventForUpdate(client, eventId);
    if (!event || event.organizerId !== organizerId) return { ok: false, error: 'not_found' } as const;
    if (event.status !== 'published') return { ok: false, error: 'not_published' } as const;

    await client.query(
      `UPDATE events SET status = 'cancelled', cancelled_at = now(), updated_at = now() WHERE id = $1`,
      [eventId],
    );
    const { rows } = await client.query<{ status: string; n: number }>(
      `WITH changed AS (
         UPDATE tickets
            SET status = CASE status WHEN 'confirmed' THEN 'refunded' ELSE 'cancelled' END,
                resolved_at = now()
          WHERE event_id = $1 AND status IN ('confirmed', 'pending')
          RETURNING status
       )
       SELECT status, count(*)::int AS n FROM changed GROUP BY status`,
      [eventId],
    );
    const count = (s: string) => rows.find((r) => r.status === s)?.n ?? 0;
    return { ok: true, refunded: count('refunded'), cancelled: count('cancelled') } as const;
  });
}
