import type { FastifyInstance } from 'fastify';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { pool } from '../src/db/pool.js';
import { applyGatewayResponse, decideSimulated, FAST_RANGE_MS, SLOW_RANGE_MS } from '../src/tickets/gateway.js';
import { purchaseTicket } from '../src/tickets/purchase.js';
import { getTicket } from '../src/tickets/repo.js';
import { availableSeats, countOccupied } from '../src/tickets/seats.js';
import { getEvent } from '../src/events/repo.js';
import { createEventVia, eventForm, login, ORG_A, publishedEvent, setupApp, sleep, waitFor } from './helpers.js';

const CARD = {
  approveFast: '4000000000000001',
  declineFast: '4000000000000002',
  approveSlow: '4000000000000003',
  declineSlow: '4000000000000004',
  other: '4000000000000009',
};

let app: FastifyInstance;
let A: string;

beforeAll(async () => {
  app = await setupApp();
  A = await login(app, ORG_A);
});
afterAll(async () => {
  await app.close();
});

const buy = (eventId: string, cardNumber: unknown = CARD.approveFast, email = 'comprador@example.com') =>
  purchaseTicket({ eventId, channel: 'partner', buyerEmail: email, cardNumber });

const statusOf = async (id: string) => (await getTicket(pool, id))!.status;

describe('C03-2 — tabela do gateway simulado', () => {
  it('decide pelo final do cartão com as faixas de atraso (escala 1)', () => {
    const cases: Array<[string, string, [number, number]]> = [
      [CARD.approveFast, 'approved', FAST_RANGE_MS],
      [CARD.declineFast, 'declined', FAST_RANGE_MS],
      [CARD.approveSlow, 'approved', SLOW_RANGE_MS],
      [CARD.declineSlow, 'declined', SLOW_RANGE_MS],
      [CARD.other, 'declined', FAST_RANGE_MS],
    ];
    for (const [card, outcome, [min, max]] of cases) {
      for (let i = 0; i < 50; i++) {
        const d = decideSimulated(card, 1);
        expect(d.outcome).toBe(outcome);
        expect(d.delayMs).toBeGreaterThanOrEqual(min);
        expect(d.delayMs).toBeLessThanOrEqual(max);
      }
    }
    expect(FAST_RANGE_MS[0]).toBeGreaterThanOrEqual(2000);
    expect(FAST_RANGE_MS[1]).toBeLessThanOrEqual(5000);
    expect(SLOW_RANGE_MS[0]).toBeGreaterThanOrEqual(30000);
    expect(SLOW_RANGE_MS[1]).toBeLessThanOrEqual(40000);
  });
});

describe('C03-3 — cartão inválido', () => {
  it.each(['123', '40000000000000011', '400000000000000a', 4000000000000001, null, ''])(
    'rejeita %s sem criar ingresso',
    async (card) => {
      const id = await publishedEvent(app, A, { name: 'Cartão inválido' });
      const r = await buy(id, card);
      expect(r).toEqual({ ok: false, error: 'invalid_card' });
      expect(await countOccupied(pool, id)).toBe(0);
    },
  );
});

describe('C03-1 / C03-4 — pendente ocupa vaga; aprovação confirma; recusa libera (R05, R06, R08)', () => {
  it('compra nasce pending e ocupa vaga', async () => {
    const id = await publishedEvent(app, A, { capacity: 2 });
    const r = await buy(id, CARD.approveSlow);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.ticket.status).toBe('pending');
    expect(await countOccupied(pool, id)).toBe(1);
    const ev = (await getEvent(pool, id))!;
    expect(await availableSeats(pool, ev)).toBe(1);
  });

  it('aprovação confirma', async () => {
    const id = await publishedEvent(app, A);
    const r = await buy(id, CARD.approveFast);
    if (!r.ok) throw new Error('compra falhou');
    await waitFor(async () => (await statusOf(r.ticket.id)) === 'confirmed');
    expect(await countOccupied(pool, id)).toBe(1);
  });

  it('recusa declina e libera a vaga (lento e rápido)', async () => {
    const id = await publishedEvent(app, A, { capacity: 1 });
    const r = await buy(id, CARD.declineSlow);
    if (!r.ok) throw new Error('compra falhou');
    expect(await buy(id, CARD.approveFast)).toEqual({ ok: false, error: 'sold_out' });
    await waitFor(async () => (await statusOf(r.ticket.id)) === 'declined');
    expect(await countOccupied(pool, id)).toBe(0);
    const again = await buy(id, CARD.other);
    if (!again.ok) throw new Error('vaga não liberada');
    await waitFor(async () => (await statusOf(again.ticket.id)) === 'declined');
  });

  it('evento em rascunho não vende; inexistente também não', async () => {
    const draft = await createEventVia(app, A);
    expect(await buy(draft)).toEqual({ ok: false, error: 'event_not_available' });
    expect(await buy('evt_naoexiste')).toEqual({ ok: false, error: 'event_not_available' });
  });
});

describe('C03-5 — R07 sob concorrência', () => {
  it('10 rodadas × 30 compras simultâneas em lotação 5 → exatamente 5', async () => {
    for (let round = 0; round < 10; round++) {
      const id = await publishedEvent(app, A, { name: `Rajada ${round}`, capacity: 5 });
      const results = await Promise.all(
        Array.from({ length: 30 }, (_, i) => buy(id, CARD.approveFast, `carga${i}@example.com`)),
      );
      const ok = results.filter((r) => r.ok).length;
      const soldOut = results.filter((r) => !r.ok && r.error === 'sold_out').length;
      expect({ round, ok, soldOut }).toEqual({ round, ok: 5, soldOut: 25 });
      const { rows } = await pool.query('SELECT count(*)::int AS n FROM tickets WHERE event_id = $1', [id]);
      expect(rows[0].n).toBe(5);
    }
  });
});

describe('C03-6 — código único e preço vigente (R03, R09)', () => {
  it('grava o preço do momento da compra; códigos únicos de 8 caracteres', async () => {
    const id = await publishedEvent(app, A, { capacity: 3, price: '100,00' });
    const t1 = await buy(id);
    await app.inject({ method: 'POST', url: `/organizer/events/${id}/edit`, headers: { cookie: A }, payload: eventForm({ capacity: 3, price: '150,00' }) });
    const t2 = await buy(id);
    if (!t1.ok || !t2.ok) throw new Error('compra falhou');
    expect(t1.ticket.priceCents).toBe(10000);
    expect(t2.ticket.priceCents).toBe(15000);
    expect(t1.ticket.code).toMatch(/^[A-Z2-9]{8}$/);
    expect(t1.ticket.code).not.toBe(t2.ticket.code);
    const { rows } = await pool.query(
      `SELECT 1 FROM pg_indexes WHERE tablename = 'tickets' AND indexdef ILIKE '%UNIQUE%(code)%'`,
    );
    expect(rows).toHaveLength(1);
  });
});

describe('C03-7 — resposta tardia não altera ingresso que não está pendente', () => {
  it('applyGatewayResponse só muda pending', async () => {
    const id = await publishedEvent(app, A);
    const r = await buy(id, CARD.approveSlow);
    if (!r.ok) throw new Error('compra falhou');
    await pool.query(`UPDATE tickets SET status = 'cancelled' WHERE id = $1`, [r.ticket.id]);
    expect(await applyGatewayResponse(pool, r.ticket.id, 'approved')).toBe(false);
    expect(await statusOf(r.ticket.id)).toBe('cancelled');
  });
});

describe('C03-9 — X02: lotação × vagas ocupadas reais (R03, R05)', () => {
  it('com 2 ocupadas, reduzir para 1 é rejeitado e aumentar para 3 é aceito', async () => {
    const id = await publishedEvent(app, A, { name: 'X02', capacity: 2 });
    const a = await buy(id, CARD.approveFast);
    const b = await buy(id, CARD.approveSlow);
    expect(a.ok && b.ok).toBe(true);
    const down = await app.inject({ method: 'POST', url: `/organizer/events/${id}/edit`, headers: { cookie: A }, payload: eventForm({ name: 'X02', capacity: 1 }) });
    expect(down.statusCode).toBe(422);
    expect(down.body).toContain('A lotação não pode ser menor que as vagas ocupadas (2).');
    const up = await app.inject({ method: 'POST', url: `/organizer/events/${id}/edit`, headers: { cookie: A }, payload: eventForm({ name: 'X02', capacity: 3 }) });
    expect(up.statusCode).toBe(302);
    await sleep(10);
  });
});
