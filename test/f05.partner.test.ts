import type { FastifyInstance, LightMyRequestResponse } from 'fastify';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { config } from '../src/config.js';
import { pool } from '../src/db/pool.js';
import { purchaseTicket } from '../src/tickets/purchase.js';
import { createEventVia, localDateTime, login, ORG_A, publishedEvent, publishVia, setupApp, waitFor } from './helpers.js';

const KEY = config.partnerApiKey;
const CARD = {
  approveFast: '4000000000000001',
  declineFast: '4000000000000002',
  approveSlow: '4000000000000003',
  declineSlow: '4000000000000004',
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

// ---- helpers locais ----
type Headers = Record<string, string>;
const auth = (extra: Headers = {}): Headers => ({ 'x-api-key': KEY, ...extra });

const api = (method: 'GET' | 'POST', url: string, opts: { headers?: Headers; payload?: unknown } = {}) =>
  app.inject({ method, url: `/api/partner${url}`, headers: opts.headers ?? auth(), payload: opts.payload as string | object | undefined });

const listEvents = async () => (await api('GET', '/events')).json() as Array<Record<string, unknown>>;
const findEvent = async (id: string) => (await listEvents()).find((e) => e.id === id);

const purchase = (eventId: string, body: unknown, headers: Headers = auth()) =>
  api('POST', `/events/${eventId}/purchases`, { headers, payload: body as object });

const validBody = (cardNumber = CARD.approveFast, buyerEmail = 'parceiro@example.com') => ({ buyerEmail, cardNumber });

const ticket = async (id: string) => (await api('GET', `/tickets/${id}`)).json() as Record<string, unknown>;

function expectJson(res: LightMyRequestResponse, status: number, body: unknown) {
  expect(res.statusCode).toBe(status);
  expect(res.headers['content-type']).toMatch(/^application\/json/);
  expect(res.json()).toEqual(body);
}

describe('C05-1 — F05-AC01: autenticação por X-Api-Key', () => {
  it('as três rotas sem chave e com chave errada → 401 {"error":"unauthorized"}', async () => {
    const id = await publishedEvent(app, A, { name: 'Auth' });
    const routes: Array<['GET' | 'POST', string]> = [
      ['GET', '/events'],
      ['POST', `/events/${id}/purchases`],
      ['GET', '/tickets/tkt_qualquer'],
    ];
    for (const headers of [{} as Headers, { 'x-api-key': 'errada' }, { 'x-api-key': '' }, { 'x-api-key': `${KEY}x` }]) {
      for (const [method, url] of routes) {
        const res = await api(method, url, { headers, payload: method === 'POST' ? validBody() : undefined });
        expect(res.statusCode).toBe(401);
        expect(res.body).toBe('{"error":"unauthorized"}');
      }
    }
    const { rows } = await pool.query('SELECT count(*)::int AS n FROM tickets WHERE event_id = $1', [id]);
    expect(rows[0].n).toBe(0);
  });

  it('401 vem antes de corpo malformado e de evento inexistente', async () => {
    const res = await app.inject({
      method: 'POST',
      url: '/api/partner/events/evt_naoexiste/purchases',
      headers: { 'content-type': 'application/json', 'x-api-key': 'errada' },
      payload: '{malformado',
    });
    expectJson(res, 401, { error: 'unauthorized' });
  });
});

describe('C05-2/C05-3 — F05-AC02 / X06: listagem de eventos à venda (R02, R05)', () => {
  it('rascunho fora; publicado com id, name, startsAt -03:00, priceCents e availableSeats', async () => {
    const startsAt = localDateTime(20, 21);
    const id = await createEventVia(app, A, { name: 'Jazz no Porão', capacity: 2, price: '100,00', startsAt });
    expect(await findEvent(id)).toBeUndefined();

    await publishVia(app, A, id);
    const res = await api('GET', '/events');
    expect(res.statusCode).toBe(200);
    expect(res.headers['content-type']).toMatch(/^application\/json/);
    const ev = (res.json() as Array<Record<string, unknown>>).find((e) => e.id === id);
    expect(ev).toEqual({ id, name: 'Jazz no Porão', startsAt: `${startsAt}:00-03:00`, priceCents: 10000, availableSeats: 2 });
    expect(new Date(ev!.startsAt as string).toISOString()).toBe(new Date(`${startsAt}:00-03:00`).toISOString());
  });

  it('priceCents acompanha o preço de F02 e evento cancelado não aparece', async () => {
    const id = await publishedEvent(app, A, { name: 'Preço', capacity: 3, price: '150,50' });
    expect((await findEvent(id))!.priceCents).toBe(15050);
    await pool.query(`UPDATE events SET status = 'cancelled' WHERE id = $1`, [id]);
    expect(await findEvent(id)).toBeUndefined();
  });
});

describe('C05-4..C05-7 — F05-AC03 / X06 / X07: compra (R06, R07)', () => {
  it('202 {ticketId, code, status:"pending"} e availableSeats cai', async () => {
    const id = await publishedEvent(app, A, { name: 'Compra', capacity: 2 });
    const res = await purchase(id, validBody(CARD.declineSlow, 't2@example.com'));
    expect(res.statusCode).toBe(202);
    expect(res.headers['content-type']).toMatch(/^application\/json/);
    const body = res.json();
    expect(Object.keys(body).sort()).toEqual(['code', 'status', 'ticketId']);
    expect(body.status).toBe('pending');
    expect(typeof body.ticketId).toBe('string');
    expect(body.code).toMatch(/^[A-Z2-9]{8}$/);
    expect((await findEvent(id))!.availableSeats).toBe(1);
    const { rows } = await pool.query('SELECT channel, user_id, buyer_email FROM tickets WHERE id = $1', [body.ticketId]);
    expect(rows[0]).toEqual({ channel: 'partner', user_id: null, buyer_email: 't2@example.com' });
  });

  it('sem vaga → 409 {"error":"sold_out"}', async () => {
    const id = await publishedEvent(app, A, { name: 'Esgota', capacity: 1 });
    expect((await purchase(id, validBody(CARD.approveSlow))).statusCode).toBe(202);
    expectJson(await purchase(id, validBody(CARD.approveFast)), 409, { error: 'sold_out' });
    expect((await findEvent(id))!.availableSeats).toBe(0);
  });

  const invalidBodies: Array<[string, unknown]> = [
    ['cartão "123"', { buyerEmail: 'a@example.com', cardNumber: '123' }],
    ['cartão com 17 dígitos', { buyerEmail: 'a@example.com', cardNumber: '40000000000000011' }],
    ['cartão numérico', { buyerEmail: 'a@example.com', cardNumber: 4000000000000001 }],
    ['sem buyerEmail', { cardNumber: CARD.approveFast }],
    ['sem cardNumber', { buyerEmail: 'a@example.com' }],
    ['e-mail "nao-email"', { buyerEmail: 'nao-email', cardNumber: CARD.approveFast }],
    ['e-mail não string', { buyerEmail: 123, cardNumber: CARD.approveFast }],
    ['corpo vazio {}', {}],
    ['corpo array', []],
  ];

  it.each(invalidBodies)('%s → 422 invalid_request (inclusive em evento inexistente e esgotado)', async (_label, body) => {
    const id = await publishedEvent(app, A, { name: '422', capacity: 1 });
    expectJson(await purchase(id, body), 422, { error: 'invalid_request' });
    expectJson(await purchase('evt_naoexiste', body), 422, { error: 'invalid_request' });
    await purchase(id, validBody(CARD.approveSlow));
    expectJson(await purchase(id, body), 422, { error: 'invalid_request' });
  });

  it('JSON malformado, corpo ausente e content-type não JSON → 422 (antes do 404)', async () => {
    const id = await publishedEvent(app, A, { name: 'Malformado' });
    for (const eventId of [id, 'evt_naoexiste']) {
      const url = `/api/partner/events/${eventId}/purchases`;
      const cases = [
        { headers: auth({ 'content-type': 'application/json' }), payload: '{"buyerEmail": "a@example.com",' },
        { headers: auth({ 'content-type': 'application/json' }), payload: '' },
        { headers: auth({ 'content-type': 'text/plain' }), payload: 'oi' },
        { headers: auth() },
      ];
      for (const c of cases) expectJson(await app.inject({ method: 'POST', url, ...c }), 422, { error: 'invalid_request' });
    }
    const { rows } = await pool.query('SELECT count(*)::int AS n FROM tickets WHERE event_id = $1', [id]);
    expect(rows[0].n).toBe(0);
  });

  it('evento inexistente, rascunho ou cancelado com corpo válido → 404 event_not_available', async () => {
    const draft = await createEventVia(app, A, { name: 'Rascunho' });
    const cancelled = await publishedEvent(app, A, { name: 'Cancelado' });
    await pool.query(`UPDATE events SET status = 'cancelled' WHERE id = $1`, [cancelled]);
    for (const id of ['evt_naoexiste', draft, cancelled]) {
      expectJson(await purchase(id, validBody()), 404, { error: 'event_not_available' });
    }
  });
});

describe('C05-8..C05-10, C05-12 — F05-AC04 / X07: consulta de ingresso', () => {
  it('pending → declined com checkedIn false; recusa libera a vaga', async () => {
    const id = await publishedEvent(app, A, { name: 'Recusa', capacity: 1 });
    const { ticketId, code } = (await purchase(id, validBody(CARD.declineSlow))).json();
    const res = await api('GET', `/tickets/${ticketId}`);
    expectJson(res, 200, { ticketId, code, eventId: id, status: 'pending', checkedIn: false });
    expect((await findEvent(id))!.availableSeats).toBe(0);
    await waitFor(async () => (await ticket(ticketId)).status === 'declined', 5000);
    expect(await ticket(ticketId)).toEqual({ ticketId, code, eventId: id, status: 'declined', checkedIn: false });
    expect((await findEvent(id))!.availableSeats).toBe(1);
    expect((await purchase(id, validBody(CARD.approveFast))).statusCode).toBe(202);
  });

  it('cartão 0001 → confirmed', async () => {
    const id = await publishedEvent(app, A, { name: 'Aprova' });
    const { ticketId } = (await purchase(id, validBody(CARD.approveFast))).json();
    await waitFor(async () => (await ticket(ticketId)).status === 'confirmed', 5000);
  });

  it('ingresso inexistente → 404 ticket_not_found', async () => {
    expectJson(await api('GET', '/tickets/tkt_naoexiste'), 404, { error: 'ticket_not_found' });
  });

  it('ingresso da vitrine (canal web) tem o mesmo formato; checkedIn reflete o banco', async () => {
    const id = await publishedEvent(app, A, { name: 'Vitrine' });
    const r = await purchaseTicket({ eventId: id, channel: 'web', buyerEmail: 'web@example.com', userId: null, cardNumber: CARD.approveFast });
    if (!r.ok) throw new Error('compra web falhou');
    await waitFor(async () => (await ticket(r.ticket.id)).status === 'confirmed', 5000);
    await pool.query('UPDATE tickets SET checked_in = true, checked_in_at = now() WHERE id = $1', [r.ticket.id]);
    expectJson(await api('GET', `/tickets/${r.ticket.id}`), 200, {
      ticketId: r.ticket.id,
      code: r.ticket.code,
      eventId: id,
      status: 'confirmed',
      checkedIn: true,
    });
  });
});

describe('C05-11 — X07: rajada HTTP real (R07)', () => {
  it('servidor em porta efêmera, 30 fetch simultâneos × 5 eventos de lotação 5 → 5×202 e 25×409 por rodada', async () => {
    const address = await app.listen({ port: 0, host: '127.0.0.1' });
    for (let round = 0; round < 5; round++) {
      const id = await publishedEvent(app, A, { name: `Rajada HTTP ${round}`, capacity: 5 });
      const responses = await Promise.all(
        Array.from({ length: 30 }, (_, i) =>
          fetch(`${address}/api/partner/events/${id}/purchases`, {
            method: 'POST',
            headers: { 'content-type': 'application/json', 'x-api-key': KEY },
            body: JSON.stringify({ buyerEmail: `rajada${round}.${i}@example.com`, cardNumber: CARD.approveFast }),
          }).then(async (res) => ({ status: res.status, body: (await res.json()) as Record<string, unknown> })),
        ),
      );
      const count = (s: number) => responses.filter((r) => r.status === s).length;
      expect({ round, accepted: count(202), soldOut: count(409) }).toEqual({ round, accepted: 5, soldOut: 25 });
      for (const r of responses) {
        if (r.status === 202) expect(r.body.status).toBe('pending');
        else expect(r.body).toEqual({ error: 'sold_out' });
      }
      const { rows } = await pool.query('SELECT count(*)::int AS n FROM tickets WHERE event_id = $1', [id]);
      expect(rows[0].n).toBe(5);
      const listed = (await (await fetch(`${address}/api/partner/events`, { headers: { 'x-api-key': KEY } })).json()) as Array<
        Record<string, unknown>
      >;
      expect(listed.find((e) => e.id === id)!.availableSeats).toBe(0);
    }
  });
});
