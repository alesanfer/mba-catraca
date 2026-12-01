import type { FastifyInstance } from 'fastify';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { config } from '../src/config.js';
import { pool } from '../src/db/pool.js';
import { cancelEvent } from '../src/cancellation/service.js';
import {
  createEventVia,
  eventForm,
  login,
  ORG_A,
  ORG_B,
  PARTICIPANT,
  publishedEvent,
  setupApp,
  sleep,
  waitFor,
} from './helpers.js';

let app: FastifyInstance;
let A: string;
let B: string;
let P: string;

beforeAll(async () => {
  app = await setupApp();
  A = await login(app, ORG_A);
  B = await login(app, ORG_B);
  P = await login(app, PARTICIPANT);
});
afterAll(async () => {
  await app.close();
});

const key = () => ({ 'x-api-key': config.partnerApiKey });
const apiBuy = (eventId: string, cardNumber: string, buyerEmail = 'parceiro@example.com') =>
  app.inject({ method: 'POST', url: `/api/partner/events/${eventId}/purchases`, headers: key(), payload: { buyerEmail, cardNumber } });
const apiTicket = async (id: string) => (await app.inject({ url: `/api/partner/tickets/${id}`, headers: key() })).json();
const apiEvents = async () => (await app.inject({ url: '/api/partner/events', headers: key() })).json() as Array<{ id: string }>;
const cancel = (id: string, cookie = A) => app.inject({ method: 'POST', url: `/organizer/events/${id}/cancel`, headers: { cookie } });
const page = (id: string, cookie = A) => app.inject({ url: `/organizer/events/${id}`, headers: { cookie } });
const dash = (body: string, id: string) => new RegExp(`data-testid="dash-${id}"[^>]*>([^<]*)<`).exec(body)?.[1]?.trim();

/** Passos 12–14 do Fluxo do avaliador, com o gateway em escala de teste (lento ≈ 300–380 ms). */
describe('F08 — cancelamento integrado com F02–F07', () => {
  let E3: string;
  let T5: string;
  let T6: string;
  let C6: string;

  it('C08-1 / X13: cancela com T6 confirmado e T5 pendente (cartão lento)', async () => {
    E3 = await publishedEvent(app, A, { name: 'E3 Cancelável', capacity: 5, price: '50,00' });
    const r5 = await apiBuy(E3, '4000000000000003');
    const r6 = await apiBuy(E3, '4000000000000001');
    expect(r5.statusCode).toBe(202);
    expect(r6.statusCode).toBe(202);
    T5 = r5.json().ticketId;
    T6 = r6.json().ticketId;
    C6 = r6.json().code;
    await waitFor(async () => (await apiTicket(T6)).status === 'confirmed');
    expect((await apiTicket(T5)).status).toBe('pending');

    const res = await cancel(E3);
    expect(res.statusCode).toBe(302);
    const after = await page(E3);
    expect(after.body).toContain('Evento cancelado');
  });

  it('C08-2: imediatamente, T6 refunded e T5 cancelled', async () => {
    expect((await apiTicket(T6)).status).toBe('refunded');
    expect((await apiTicket(T5)).status).toBe('cancelled');
  });

  it('C08-6: depois da resposta tardia do gateway, T5 continua cancelled', async () => {
    await waitFor(async () => {
      const { rows } = await pool.query('SELECT delivered_at FROM gateway_charges WHERE ticket_id = $1', [T5]);
      return rows[0]?.delivered_at != null;
    }, 5000);
    expect((await apiTicket(T5)).status).toBe('cancelled');
    expect((await apiTicket(T6)).status).toBe('refunded');
  });

  it('C08-3 / X14 / X15: sai da vitrine, da página do evento e da listagem da API', async () => {
    expect((await app.inject({ url: '/' })).body).not.toContain('E3 Cancelável');
    expect((await app.inject({ url: `/events/${E3}`, headers: { cookie: P } })).statusCode).toBe(404);
    expect((await apiEvents()).map((e) => e.id)).not.toContain(E3);
  });

  it('C08-4 / X15: compra pela API responde 404 event_not_available; vitrine não vende', async () => {
    const res = await apiBuy(E3, '4000000000000001');
    expect(res.statusCode).toBe(404);
    expect(res.json()).toEqual({ error: 'event_not_available' });
    const web = await app.inject({ method: 'POST', url: `/events/${E3}/purchase`, headers: { cookie: P }, payload: { cardNumber: '4000000000000001' } });
    expect(web.statusCode).toBe(404);
    const { rows } = await pool.query('SELECT count(*)::int AS n FROM tickets WHERE event_id = $1', [E3]);
    expect(rows[0].n).toBe(2);
  });

  it('C08-5 / X12: não edita, não republica, não cancela de novo; sem formulário de edição', async () => {
    const edit = await app.inject({ method: 'POST', url: `/organizer/events/${E3}/edit`, headers: { cookie: A }, payload: eventForm({ name: 'Ressuscitado', capacity: 10 }) });
    expect(edit.statusCode).toBe(422);
    expect(edit.body).toContain('Evento cancelado não pode ser editado.');
    expect((await app.inject({ method: 'POST', url: `/organizer/events/${E3}/publish`, headers: { cookie: A } })).statusCode).toBe(422);
    expect((await cancel(E3)).statusCode).toBe(422);
    const p = await page(E3);
    expect(p.body).not.toContain(`action="/organizer/events/${E3}/edit"`);
    expect(p.body).not.toContain(`action="/organizer/events/${E3}/publish"`);
    const { rows } = await pool.query('SELECT name, status, capacity FROM events WHERE id = $1', [E3]);
    expect(rows[0]).toEqual({ name: 'E3 Cancelável', status: 'cancelled', capacity: 5 });
  });

  it('C08-7 / X16: check-in de C6 resulta em "Evento cancelado"', async () => {
    const res = await app.inject({ method: 'POST', url: `/organizer/events/${E3}/checkin`, headers: { cookie: A }, payload: { code: C6 } });
    expect(res.body).toMatch(/data-testid="checkin-result"[^>]*>Evento cancelado</);
  });

  it('C08-8 / X17: painel de E3 zerado com Estornados 1', async () => {
    const body = (await page(E3)).body;
    expect({
      confirmed: dash(body, 'confirmed'),
      pending: dash(body, 'pending'),
      checkins: dash(body, 'checkins'),
      available: dash(body, 'available'),
      revenue: dash(body, 'revenue'),
      refunded: dash(body, 'refunded'),
    }).toEqual({ confirmed: '0', pending: '0', checkins: '0', available: '0', revenue: 'R$ 0,00', refunded: '1' });
  });

  it('C08-9: organizador B não cancela evento de A', async () => {
    const E1 = await publishedEvent(app, A, { name: 'E1 da A' });
    const res = await cancel(E1, B);
    expect(res.statusCode).toBe(404);
    expect(res.body).not.toContain('E1 da A');
    const { rows } = await pool.query('SELECT status FROM events WHERE id = $1', [E1]);
    expect(rows[0].status).toBe('published');
  });

  it('C08-10: rascunho não é cancelado', async () => {
    const draft = await createEventVia(app, A, { name: 'Rascunho' });
    const res = await cancel(draft);
    expect(res.statusCode).toBe(422);
    expect(res.body).toContain('Só eventos publicados podem ser cancelados.');
  });

  it('participante e visitante não cancelam', async () => {
    const id = await publishedEvent(app, A);
    expect((await cancel(id, P)).statusCode).toBe(403);
    expect((await app.inject({ method: 'POST', url: `/organizer/events/${id}/cancel` })).statusCode).toBe(302);
  });
});

describe('C08-11 — cancelamento concorrente com compras (R07 + R11)', () => {
  it('nenhum ingresso fica ativo depois do cancelamento; compras depois dele dão 404', async () => {
    for (let round = 0; round < 5; round++) {
      const id = await publishedEvent(app, A, { name: `Corrida ${round}`, capacity: 50 });
      const buys = Array.from({ length: 20 }, (_, i) => apiBuy(id, '4000000000000001', `corrida${round}-${i}@example.com`));
      const { rows: owner } = await pool.query('SELECT organizer_id FROM events WHERE id = $1', [id]);
      const cancelling = sleep(round * 2).then(() => cancelEvent(id, owner[0].organizer_id));
      const [results, c] = await Promise.all([Promise.all(buys), cancelling]);
      expect(c.ok).toBe(true);
      for (const r of results) expect([202, 404]).toContain(r.statusCode);
      const accepted = results.filter((r) => r.statusCode === 202).length;
      const { rows } = await pool.query(
        `SELECT status, count(*)::int AS n FROM tickets WHERE event_id = $1 GROUP BY status`,
        [id],
      );
      const active = rows.filter((r) => r.status === 'pending' || r.status === 'confirmed');
      expect(active).toEqual([]);
      expect(rows.reduce((s, r) => s + r.n, 0)).toBe(accepted);
    }
    await sleep(100); // deixa o despachante entregar respostas tardias
    const { rows } = await pool.query(
      `SELECT count(*)::int AS n FROM tickets t JOIN events e ON e.id = t.event_id
       WHERE e.status = 'cancelled' AND t.status IN ('pending', 'confirmed')`,
    );
    expect(rows[0].n).toBe(0);
  });
});
