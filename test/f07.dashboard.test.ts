import type { FastifyInstance } from 'fastify';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { getDashboard } from '../src/dashboard/service.js';
import { pool } from '../src/db/pool.js';
import { getEvent } from '../src/events/repo.js';
import { purchaseTicket } from '../src/tickets/purchase.js';
import { getTicket } from '../src/tickets/repo.js';
import type { Channel, TicketStatus } from '../src/tickets/repo.js';
import { eventForm, login, ORG_A, ORG_B, publishedEvent, setupApp, waitFor } from './helpers.js';

const CARD = { approveFast: '4000000000000001', declineFast: '4000000000000002', approveSlow: '4000000000000003' };

let app: FastifyInstance;
let A: string;
let B: string;

beforeAll(async () => {
  app = await setupApp();
  A = await login(app, ORG_A);
  B = await login(app, ORG_B);
});
afterAll(async () => {
  await app.close();
});

// ---- helpers locais (F07) ----

async function buy(eventId: string, cardNumber: string, channel: Channel = 'web'): Promise<string> {
  const r = await purchaseTicket({ eventId, channel, buyerEmail: 'painel@example.com', cardNumber });
  if (!r.ok) throw new Error(`compra falhou: ${r.error}`);
  return r.ticket.id;
}

async function settle(ticketId: string, status: TicketStatus): Promise<void> {
  await waitFor(async () => (await getTicket(pool, ticketId))!.status === status);
}

/** Lê os números do painel na página de gestão (data-testid="dash-*"). */
async function readPanel(eventId: string, cookie = A): Promise<Record<string, string>> {
  const res = await app.inject({ method: 'GET', url: `/organizer/events/${eventId}`, headers: { cookie } });
  expect(res.statusCode).toBe(200);
  const out: Record<string, string> = {};
  for (const m of res.body.matchAll(/data-testid="dash-([a-z]+)">([^<]*)</g)) out[m[1]!] = m[2]!;
  return out;
}

const panel = (v: { confirmed: number; pending: number; checkins: number; available: number; revenue: string; refunded: number }) => ({
  confirmed: String(v.confirmed),
  pending: String(v.pending),
  checkins: String(v.checkins),
  available: String(v.available),
  revenue: v.revenue,
  refunded: String(v.refunded),
});

describe('C07-1 / C07-2 — passo 9 do brief: receita com preço vigente em cada compra (R03, R12, X10, X11)', () => {
  let e1: string;

  it('2 × R$ 100 (vitrine e API), preço → R$ 150 e lotação → 3, 3ª compra → Receita R$ 350,00 e Vagas 0', async () => {
    e1 = await publishedEvent(app, A, { name: 'E1 painel', capacity: 2, price: '100,00' });
    const t1 = await buy(e1, CARD.approveFast, 'web');
    const t2 = await buy(e1, CARD.approveFast, 'partner');
    await settle(t1, 'confirmed');
    await settle(t2, 'confirmed');
    expect(await readPanel(e1)).toEqual(panel({ confirmed: 2, pending: 0, checkins: 0, available: 0, revenue: 'R$ 200,00', refunded: 0 }));

    const edit = await app.inject({
      method: 'POST',
      url: `/organizer/events/${e1}/edit`,
      headers: { cookie: A },
      payload: eventForm({ name: 'E1 painel', capacity: 3, price: '150,00' }),
    });
    expect(edit.statusCode).toBe(302);
    expect((await readPanel(e1)).available).toBe('1');

    const t3 = await buy(e1, CARD.approveFast, 'web');
    await settle(t3, 'confirmed');
    expect(await readPanel(e1)).toEqual(panel({ confirmed: 3, pending: 0, checkins: 0, available: 0, revenue: 'R$ 350,00', refunded: 0 }));
  });

  it('check-in (via SQL; F06 é paralela) entra em Check-ins e continua em Confirmados', async () => {
    await pool.query(
      `UPDATE tickets SET checked_in = true, checked_in_at = now()
        WHERE id = (SELECT id FROM tickets WHERE event_id = $1 AND status = 'confirmed' ORDER BY created_at LIMIT 1)`,
      [e1],
    );
    expect(await readPanel(e1)).toEqual(panel({ confirmed: 3, pending: 0, checkins: 1, available: 0, revenue: 'R$ 350,00', refunded: 0 }));
  });

  it('a página mostra os rótulos exatos do painel', async () => {
    const res = await app.inject({ method: 'GET', url: `/organizer/events/${e1}`, headers: { cookie: A } });
    for (const label of ['Confirmados', 'Pendentes', 'Check-ins', 'Vagas disponíveis', 'Receita', 'Estornados']) {
      expect(res.body).toContain(`<th>${label}</th>`);
    }
  });
});

describe('C07-3 / C07-4 — pendentes ocupam vaga e não somam receita; recusados ficam fora (R05, R12)', () => {
  it('pendente: Pendentes 1, Vagas 4, Receita R$ 0,00', async () => {
    const e3 = await publishedEvent(app, A, { name: 'E3 pendente', capacity: 5 });
    await buy(e3, CARD.approveSlow, 'partner');
    expect(await readPanel(e3)).toEqual(panel({ confirmed: 0, pending: 1, checkins: 0, available: 4, revenue: 'R$ 0,00', refunded: 0 }));
  });

  it('recusado: Confirmados 0, Pendentes 0, Vagas = lotação', async () => {
    const e4 = await publishedEvent(app, A, { name: 'E4 recusa', capacity: 4 });
    const t = await buy(e4, CARD.declineFast, 'web');
    await settle(t, 'declined');
    expect(await readPanel(e4)).toEqual(panel({ confirmed: 0, pending: 0, checkins: 0, available: 4, revenue: 'R$ 0,00', refunded: 0 }));
  });
});

describe('C07-5 — estornado e evento cancelado (via SQL; F08 é posterior) (R05, R12)', () => {
  it('Confirmados 0, Vagas 0, Receita R$ 0,00, Estornados 1', async () => {
    const e5 = await publishedEvent(app, A, { name: 'E5 cancelado', capacity: 3 });
    const t = await buy(e5, CARD.approveFast, 'partner');
    await settle(t, 'confirmed');
    await pool.query(`UPDATE tickets SET status = 'refunded' WHERE id = $1`, [t]);
    await pool.query(`UPDATE events SET status = 'cancelled' WHERE id = $1`, [e5]);
    expect(await readPanel(e5)).toEqual(panel({ confirmed: 0, pending: 0, checkins: 0, available: 0, revenue: 'R$ 0,00', refunded: 1 }));
  });
});

describe('getDashboard — interface provida', () => {
  it('evento sem ingressos: tudo zero e vagas = lotação', async () => {
    const id = await publishedEvent(app, A, { name: 'Vazio', capacity: 7 });
    const ev = (await getEvent(pool, id))!;
    expect(await getDashboard(pool, ev)).toEqual({ confirmed: 0, pending: 0, checkins: 0, available: 7, revenueCents: 0, refunded: 0 });
  });
});

describe('C07-6 — só o dono vê o painel (R13)', () => {
  it('outro organizador recebe 404 sem números do painel', async () => {
    const id = await publishedEvent(app, A, { name: 'Secreto do A', capacity: 2, price: '123,45' });
    const t = await buy(id, CARD.approveFast);
    await settle(t, 'confirmed');
    const res = await app.inject({ method: 'GET', url: `/organizer/events/${id}`, headers: { cookie: B } });
    expect(res.statusCode).toBe(404);
    expect(res.body).not.toContain('dash-');
    expect(res.body).not.toContain('R$ 123,45');
    expect(res.body).not.toContain('Secreto do A');
  });
});
