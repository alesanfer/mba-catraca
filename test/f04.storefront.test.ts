import type { FastifyInstance } from 'fastify';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { pool } from '../src/db/pool.js';
import { purchaseTicket } from '../src/tickets/purchase.js';
import {
  createEventVia,
  login,
  ORG_A,
  PARTICIPANT,
  publishedEvent,
  setupApp,
  signup,
  waitFor,
} from './helpers.js';

// Com GATEWAY_DELAY_SCALE=0.01 nos gates: rápido ≈ 20–45 ms, lento ≈ 300–380 ms.
const CARD = {
  approveFast: '4000000000000001',
  approveSlow: '4000000000000003',
  declineSlow: '4000000000000004',
};

let app: FastifyInstance;
let A: string;
let N: string;
let seq = 0;

beforeAll(async () => {
  app = await setupApp();
  A = await login(app, ORG_A);
  N = await signup(app, 'Nova Participante', 'nova.f04@example.com');
});
afterAll(async () => {
  await app.close();
});

// ---- helpers locais ----
const get = (url: string, cookie?: string) => app.inject({ method: 'GET', url, headers: cookie ? { cookie } : {} });

const buyWeb = (eventId: string, cookie: string | undefined, cardNumber = CARD.approveFast) =>
  app.inject({
    method: 'POST',
    url: `/events/${eventId}/purchase`,
    headers: cookie ? { cookie } : {},
    payload: { cardNumber },
  });

const buyPartner = (eventId: string, cardNumber: string) =>
  purchaseTicket({ eventId, channel: 'partner', buyerEmail: 'parceiro@example.com', cardNumber });

const countTickets = async (eventId: string) =>
  (await pool.query<{ n: number }>('SELECT count(*)::int AS n FROM tickets WHERE event_id = $1', [eventId])).rows[0]!.n;

/** Linhas de "Meus ingressos" como { status, code } (na ordem da página). */
function ticketRows(body: string): Array<{ status: string; code: string }> {
  const statuses = [...body.matchAll(/data-testid="ticket-status"[^>]*>([^<]+)</g)].map((m) => m[1]!.trim());
  const codes = [...body.matchAll(/data-testid="ticket-code"><code>([^<]+)</g)].map((m) => m[1]!.trim());
  return statuses.map((status, i) => ({ status, code: codes[i]! }));
}

async function myTicket(cookie: string, code: string) {
  const res = await get('/my-tickets', cookie);
  expect(res.statusCode).toBe(200);
  return ticketRows(res.body).find((t) => t.code === code);
}

const newEvent = (overrides: { capacity?: number; price?: string } = {}) =>
  publishedEvent(app, A, { name: `Show F04 ${++seq}`, capacity: overrides.capacity ?? 2, price: overrides.price ?? '100,00' });

describe('C04-1 / X04 — página do evento publicado', () => {
  it('participante vê dados, vagas e formulário de compra', async () => {
    const id = await newEvent({ capacity: 2 });
    const res = await get(`/events/${id}`, N);
    expect(res.statusCode).toBe(200);
    expect(res.body).toContain(`Show F04 ${seq}`);
    expect(res.body).toContain('Bar do Teste');
    expect(res.body).toContain('R$ 100,00');
    expect(res.body).toContain('Vagas disponíveis: 2');
    expect(res.body).toContain(`action="/events/${id}/purchase"`);
    expect(res.body).toContain('name="cardNumber"');
    expect(res.body).not.toContain('Ingressos esgotados');
  });

  it('a vitrine lista o evento publicado e linka a página dele', async () => {
    const id = await newEvent();
    const res = await get('/');
    expect(res.body).toContain(`href="/events/${id}"`);
  });
});

describe('C04-2 / C04-3 / X05 — compra pendente → confirmada (R06, R08, R09)', () => {
  it('compra responde sem esperar o gateway e aparece pendente com código', async () => {
    const id = await newEvent();
    const res = await buyWeb(id, N, CARD.approveSlow);
    expect(res.statusCode).toBe(302);
    const location = res.headers.location as string;
    expect(location).toMatch(/^\/my-tickets\?bought=[A-Z2-9]{8}$/);
    const code = location.split('=')[1]!;

    const page = await get(location, N);
    expect(page.body).toContain('Compra registrada. Status: pendente.');
    expect(page.body).toContain(`Show F04 ${seq}`);
    expect(ticketRows(page.body).find((t) => t.code === code)?.status).toBe('pendente');

    const { rows } = await pool.query('SELECT channel, user_id, buyer_email FROM tickets WHERE code = $1', [code]);
    expect(rows[0]).toMatchObject({ channel: 'web', buyer_email: 'nova.f04@example.com' });
    expect(rows[0].user_id).toBeTruthy();

    await waitFor(async () => (await myTicket(N, code))?.status === 'confirmado', 5000);
  });

  it('com 0001 fica confirmado em até 5 s', async () => {
    const id = await newEvent();
    const res = await buyWeb(id, N, CARD.approveFast);
    expect(res.statusCode).toBe(302);
    const code = (res.headers.location as string).split('=')[1]!;
    const started = Date.now();
    await waitFor(async () => (await myTicket(N, code))?.status === 'confirmado', 5000);
    expect(Date.now() - started).toBeLessThanOrEqual(5000);
  });

  it('recusa aparece como recusado', async () => {
    const id = await newEvent();
    const res = await buyWeb(id, N, CARD.declineSlow);
    const code = (res.headers.location as string).split('=')[1]!;
    expect((await myTicket(N, code))?.status).toBe('pendente');
    await waitFor(async () => (await myTicket(N, code))?.status === 'recusado', 5000);
  });
});

describe('C04-4 / X03 — "Meus ingressos" só do dono (R09)', () => {
  it('outro participante não vê o ingresso; mostra evento, status e código', async () => {
    const id = await newEvent();
    const res = await buyWeb(id, N);
    const code = (res.headers.location as string).split('=')[1]!;

    const mine = await get('/my-tickets', N);
    expect(mine.body).toContain(code);
    expect(mine.body).toContain(`Show F04 ${seq}`);

    const P = await login(app, PARTICIPANT);
    const other = await get('/my-tickets', P);
    expect(other.statusCode).toBe(200);
    expect(other.body).not.toContain(code);

    const N2 = await signup(app, 'Outra', 'outra.f04@example.com');
    const otherNew = await get('/my-tickets', N2);
    expect(ticketRows(otherNew.body)).toHaveLength(0);
    expect(otherNew.body).not.toContain(code);
  });

  it('flash de compra só aparece para ingresso do próprio participante', async () => {
    const id = await newEvent();
    const res = await buyWeb(id, N);
    const P = await login(app, PARTICIPANT);
    const page = await get(res.headers.location as string, P);
    expect(page.body).not.toContain('Compra registrada');
  });

  it('visitante e organizador não entram em "Meus ingressos"', async () => {
    const visitor = await get('/my-tickets');
    expect(visitor.statusCode).toBe(302);
    expect(visitor.headers.location).toMatch(/^\/login\?next=/);
    const org = await get('/my-tickets', A);
    expect(org.statusCode).toBe(403);
  });
});

describe('C04-5 / C04-6 / X05 — esgotado na página e na tentativa (R05, R07)', () => {
  it('compra pendente do canal parceiro na última vaga esgota a vitrine', async () => {
    const id = await newEvent({ capacity: 1 });
    const partner = await buyPartner(id, CARD.declineSlow);
    expect(partner.ok).toBe(true);

    const page = await get(`/events/${id}`, N);
    expect(page.statusCode).toBe(200);
    expect(page.body).toContain('<div class="msg err">Ingressos esgotados</div>');
    expect(page.body).toContain('Vagas disponíveis: 0');
    expect(page.body).not.toContain('name="cardNumber"');

    const before = await countTickets(id);
    const attempt = await buyWeb(id, N);
    expect(attempt.statusCode).toBe(409);
    expect(attempt.body).toContain('Ingressos esgotados');
    expect(attempt.body).not.toContain('name="cardNumber"');
    expect(await countTickets(id)).toBe(before);
  });

  it('esgotado também para visitante (no lugar do link de login)', async () => {
    const id = await newEvent({ capacity: 1 });
    await buyPartner(id, CARD.approveSlow);
    const page = await get(`/events/${id}`);
    expect(page.body).toContain('Ingressos esgotados');
    expect(page.body).not.toContain('Entre para comprar');
  });

  it('a recusa do gateway libera a vaga e o formulário volta', async () => {
    const id = await newEvent({ capacity: 1 });
    const partner = await buyPartner(id, CARD.declineSlow);
    if (!partner.ok) throw new Error('compra falhou');
    await waitFor(async () => !(await get(`/events/${id}`, N)).body.includes('Ingressos esgotados'), 5000);
    const page = await get(`/events/${id}`, N);
    expect(page.body).toContain('Vagas disponíveis: 1');
    expect(page.body).toContain('name="cardNumber"');
  });

  it('compras simultâneas pela vitrine não passam da lotação', async () => {
    const id = await newEvent({ capacity: 2 });
    const results = await Promise.all(Array.from({ length: 8 }, () => buyWeb(id, N, CARD.approveSlow)));
    expect(results.filter((r) => r.statusCode === 302)).toHaveLength(2);
    expect(results.filter((r) => r.statusCode === 409)).toHaveLength(6);
    expect(await countTickets(id)).toBe(2);
  });
});

describe('C04-7 — cartão inválido', () => {
  it.each(['123', '40000000000000011', '400000000000000a', ''])('rejeita "%s" com 422 sem criar ingresso', async (card) => {
    const id = await newEvent();
    const res = await buyWeb(id, N, card);
    expect(res.statusCode).toBe(422);
    expect(res.body).toContain('O número do cartão deve ter 16 dígitos.');
    expect(res.body).toContain('name="cardNumber"');
    expect(await countTickets(id)).toBe(0);
  });
});

describe('C04-8 / C04-9 / X03 / X04 — disponibilidade e acesso (R02)', () => {
  it('rascunho e inexistente dão 404 e o rascunho não aparece na vitrine', async () => {
    const draft = await createEventVia(app, A, { name: 'Rascunho F04' });
    const published = await newEvent();
    for (const url of [`/events/${draft}`, '/events/naoexiste']) {
      const res = await get(url, N);
      expect(res.statusCode).toBe(404);
      expect(res.body).toContain('Evento não disponível');
    }
    const home = await get('/');
    expect(home.body).not.toContain(draft);
    expect(home.body).not.toContain('Rascunho F04');
    expect(home.body).toContain(published);
  });

  it('compra em rascunho ou inexistente → 404 sem ingresso', async () => {
    const draft = await createEventVia(app, A);
    const res = await buyWeb(draft, N);
    expect(res.statusCode).toBe(404);
    expect(res.body).toContain('Evento não disponível');
    expect(await countTickets(draft)).toBe(0);
    expect((await buyWeb('naoexiste', N)).statusCode).toBe(404);
  });

  it('evento cancelado não abre', async () => {
    const id = await newEvent();
    await pool.query(`UPDATE events SET status = 'cancelled', cancelled_at = now() WHERE id = $1`, [id]);
    expect((await get(`/events/${id}`, N)).statusCode).toBe(404);
  });

  it('visitante vê o evento com "Entre para comprar"; POST sem login vai ao login', async () => {
    const id = await newEvent();
    const page = await get(`/events/${id}`);
    expect(page.statusCode).toBe(200);
    expect(page.body).toContain('Vagas disponíveis: 2');
    expect(page.body).toContain('Entre para comprar');
    expect(page.body).toContain(`href="/login?next=${encodeURIComponent(`/events/${id}`)}"`);
    expect(page.body).not.toContain('name="cardNumber"');

    const post = await buyWeb(id, undefined);
    expect(post.statusCode).toBe(302);
    expect(post.headers.location).toMatch(/^\/login/);
    expect(await countTickets(id)).toBe(0);
  });

  it('organizador vê aviso sem formulário e não consegue comprar', async () => {
    const id = await newEvent();
    const page = await get(`/events/${id}`, A);
    expect(page.statusCode).toBe(200);
    expect(page.body).toContain('Compras são feitas por contas de participante.');
    expect(page.body).not.toContain('name="cardNumber"');
    const post = await buyWeb(id, A);
    expect(post.statusCode).toBe(403);
    expect(await countTickets(id)).toBe(0);
  });

  it('GET na URL de compra (retorno do login) volta para o evento', async () => {
    const id = await newEvent();
    const res = await get(`/events/${id}/purchase`, N);
    expect(res.statusCode).toBe(302);
    expect(res.headers.location).toBe(`/events/${id}`);
  });
});
