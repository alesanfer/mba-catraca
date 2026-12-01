import type { FastifyInstance } from 'fastify';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { checkIn, CHECKIN_MESSAGES } from '../src/checkin/service.js';
import { pool } from '../src/db/pool.js';
import { applyGatewayResponse } from '../src/tickets/gateway.js';
import { purchaseTicket } from '../src/tickets/purchase.js';
import { getTicket, type TicketRow } from '../src/tickets/repo.js';
import { login, ORG_A, ORG_B, PARTICIPANT, publishedEvent, setupApp, waitFor } from './helpers.js';

const CARD = { approveFast: '4000000000000001', approveSlow: '4000000000000003', declineFast: '4000000000000002' };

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

// ---- helpers locais ----

async function buy(eventId: string, cardNumber = CARD.approveFast): Promise<TicketRow> {
  const r = await purchaseTicket({ eventId, channel: 'partner', buyerEmail: 'checkin@example.com', cardNumber });
  if (!r.ok) throw new Error(`compra falhou: ${r.error}`);
  return r.ticket;
}

/** Ingresso confirmado sem esperar o gateway (a resposta agendada depois não muda nada: só altera pending). */
async function confirmed(eventId: string): Promise<TicketRow> {
  const t = await buy(eventId);
  expect(await applyGatewayResponse(pool, t.id, 'approved')).toBe(true);
  return t;
}

/** Ingresso que fica pendente: a resposta agendada do gateway é removida. */
async function pending(eventId: string): Promise<TicketRow> {
  const t = await buy(eventId, CARD.approveSlow);
  await pool.query('DELETE FROM gateway_charges WHERE ticket_id = $1', [t.id]);
  return t;
}

const cancelEvent = (eventId: string) => pool.query(`UPDATE events SET status = 'cancelled', cancelled_at = now() WHERE id = $1`, [eventId]);

const postCheckin = (cookie: string, eventId: string, code: string) =>
  app.inject({ method: 'POST', url: `/organizer/events/${eventId}/checkin`, headers: { cookie }, payload: { code } });

function resultText(body: string): string | null {
  const m = /data-testid="checkin-result"[^>]*>([^<]*)</.exec(body);
  return m ? m[1]! : null;
}

async function checkinVia(cookie: string, eventId: string, code: string): Promise<string | null> {
  const res = await postCheckin(cookie, eventId, code);
  expect(res.statusCode).toBe(200);
  return resultText(res.body);
}

const checkedIn = async (id: string) => (await getTicket(pool, id))!.checkedIn;

// ---- testes ----

describe('mensagens exatas de R10', () => {
  it('as 5 mensagens são as do brief', () => {
    expect(CHECKIN_MESSAGES).toEqual({
      invalid: 'Ingresso inválido para este evento',
      event_cancelled: 'Evento cancelado',
      not_confirmed: 'Ingresso não confirmado',
      already_used: 'Ingresso já utilizado',
      granted: 'Entrada liberada',
    });
  });
});

describe('C06-1..C06-4 — fluxo pela página de gestão (F06-AC01, F06-AC02)', () => {
  it('confirmado libera e marca checkedIn; repetir → já utilizado', async () => {
    const e1 = await publishedEvent(app, A, { name: 'E1', capacity: 10 });
    const c1 = await confirmed(e1);
    expect(await checkinVia(A, e1, c1.code)).toBe('Entrada liberada');
    const t = (await getTicket(pool, c1.id))!;
    expect(t.checkedIn).toBe(true);
    expect(t.checkedInAt).toBeInstanceOf(Date);
    expect(await checkinVia(A, e1, c1.code)).toBe('Ingresso já utilizado');
  });

  it('pendente → não confirmado (sem marcar check-in)', async () => {
    const e1 = await publishedEvent(app, A, { capacity: 10 });
    const c2 = await pending(e1);
    expect(await checkinVia(A, e1, c2.code)).toBe('Ingresso não confirmado');
    expect(await checkedIn(c2.id)).toBe(false);
  });

  it('recusado → não confirmado', async () => {
    const e1 = await publishedEvent(app, A, { capacity: 10 });
    const t = await buy(e1, CARD.declineFast);
    await applyGatewayResponse(pool, t.id, 'declined');
    expect(await checkinVia(A, e1, t.code)).toBe('Ingresso não confirmado');
  });

  it('código inexistente e vazio → inválido', async () => {
    const e1 = await publishedEvent(app, A);
    expect(await checkinVia(A, e1, 'ZZZZZZZZ')).toBe('Ingresso inválido para este evento');
    expect(await checkinVia(A, e1, '   ')).toBe('Ingresso inválido para este evento');
  });

  it('código em minúsculas e com espaços é normalizado', async () => {
    const e1 = await publishedEvent(app, A);
    const c = await confirmed(e1);
    expect(await checkinVia(A, e1, `  ${c.code.toLowerCase()} `)).toBe('Entrada liberada');
    expect(await checkedIn(c.id)).toBe(true);
  });

  it('resultado verde para liberada e vermelho para as demais', async () => {
    const e1 = await publishedEvent(app, A);
    const c = await confirmed(e1);
    const ok = await postCheckin(A, e1, c.code);
    expect(ok.body).toMatch(/class="msg ok"[^>]*data-testid="checkin-result"/);
    const err = await postCheckin(A, e1, c.code);
    expect(err.body).toMatch(/class="msg err"[^>]*data-testid="checkin-result"/);
  });
});

describe('C06-5 — código de outro evento (F06-AC02, X09)', () => {
  it('ingresso confirmado de evento de B é inválido em E1 de A e não é marcado', async () => {
    const e1 = await publishedEvent(app, A, { name: 'E1 de A' });
    const e2 = await publishedEvent(app, B, { name: 'E2 de B' });
    const c3 = await confirmed(e2);
    expect(await checkinVia(A, e1, c3.code)).toBe('Ingresso inválido para este evento');
    expect(await checkedIn(c3.id)).toBe(false);
  });

  it('código de outro evento do mesmo organizador também é inválido', async () => {
    const e1 = await publishedEvent(app, A);
    const other = await publishedEvent(app, A);
    const c = await confirmed(other);
    expect(await checkinVia(A, e1, c.code)).toBe('Ingresso inválido para este evento');
  });
});

describe('C06-6 — evento cancelado e ordem das regras (F06-AC01)', () => {
  it('confirmado em evento cancelado → Evento cancelado; inexistente continua inválido (regra 1 antes da 2)', async () => {
    const e3 = await publishedEvent(app, A, { name: 'E3' });
    const c6 = await confirmed(e3);
    await cancelEvent(e3);
    expect(await checkinVia(A, e3, c6.code)).toBe('Evento cancelado');
    expect(await checkedIn(c6.id)).toBe(false);
    expect(await checkinVia(A, e3, 'ZZZZZZZZ')).toBe('Ingresso inválido para este evento');
  });

  it('código de outro evento em evento cancelado → inválido (regra 1 antes da 2)', async () => {
    const e3 = await publishedEvent(app, A);
    const other = await publishedEvent(app, A);
    const c = await confirmed(other);
    await cancelEvent(e3);
    expect(await checkinVia(A, e3, c.code)).toBe('Ingresso inválido para este evento');
  });

  it('pendente, estornado ou já utilizado em evento cancelado → Evento cancelado (regra 2 antes da 3 e da 4)', async () => {
    const e3 = await publishedEvent(app, A, { capacity: 10 });
    const p = await pending(e3);
    const used = await confirmed(e3);
    expect((await checkIn(e3, used.code)).result).toBe('granted');
    const refunded = await confirmed(e3);
    await cancelEvent(e3);
    await pool.query(`UPDATE tickets SET status = 'refunded' WHERE id = $1`, [refunded.id]);
    for (const t of [p, used, refunded]) {
      expect(await checkinVia(A, e3, t.code)).toBe('Evento cancelado');
    }
  });

  it('não confirmado vem antes de já utilizado (regra 3 antes da 4)', async () => {
    const e1 = await publishedEvent(app, A);
    const c = await confirmed(e1);
    expect((await checkIn(e1, c.code)).result).toBe('granted');
    await pool.query(`UPDATE tickets SET status = 'refunded' WHERE id = $1`, [c.id]);
    expect(await checkIn(e1, c.code)).toEqual({ result: 'not_confirmed', message: 'Ingresso não confirmado' });
  });

  it('seção de check-in continua disponível em evento cancelado', async () => {
    const e3 = await publishedEvent(app, A);
    await cancelEvent(e3);
    const res = await app.inject({ method: 'GET', url: `/organizer/events/${e3}`, headers: { cookie: A } });
    expect(res.statusCode).toBe(200);
    expect(res.body).toContain(`action="/organizer/events/${e3}/checkin"`);
  });
});

describe('C06-7 — posse e acesso (F06-AC03, R13, X08)', () => {
  it('B não faz check-in em E1 de A: 404 sem dados de E1 e nenhum efeito', async () => {
    const e1 = await publishedEvent(app, A, { name: 'Segredo de A' });
    const c1 = await confirmed(e1);
    const res = await postCheckin(B, e1, c1.code);
    expect(res.statusCode).toBe(404);
    expect(res.body).not.toContain('Segredo de A');
    expect(resultText(res.body)).toBeNull();
    expect(await checkedIn(c1.id)).toBe(false);
    expect(await checkinVia(A, e1, c1.code)).toBe('Entrada liberada');
  });

  it('evento inexistente → 404', async () => {
    const res = await postCheckin(A, 'evt_naoexiste', 'ZZZZZZZZ');
    expect(res.statusCode).toBe(404);
  });

  it('visitante vai para o login; participante recebe 403; nada é marcado', async () => {
    const e1 = await publishedEvent(app, A);
    const c1 = await confirmed(e1);
    const anon = await app.inject({ method: 'POST', url: `/organizer/events/${e1}/checkin`, payload: { code: c1.code } });
    expect(anon.statusCode).toBe(302);
    expect(anon.headers.location).toMatch(/^\/login/);
    const P = await login(app, PARTICIPANT);
    const part = await postCheckin(P, e1, c1.code);
    expect(part.statusCode).toBe(403);
    expect(await checkedIn(c1.id)).toBe(false);
  });
});

describe('C06-8 — seção na página de gestão (X08)', () => {
  it('página de gestão mostra o formulário de check-in com o campo code', async () => {
    const e1 = await publishedEvent(app, A);
    const res = await app.inject({ method: 'GET', url: `/organizer/events/${e1}`, headers: { cookie: A } });
    expect(res.statusCode).toBe(200);
    expect(res.body).toContain('<h2>Check-in</h2>');
    expect(res.body).toContain(`action="/organizer/events/${e1}/checkin"`);
    expect(res.body).toMatch(/<input name="code"/);
    expect(resultText(res.body)).toBeNull();
  });

  it('seção de check-in (order 30) aparece depois do resumo e antes da edição', async () => {
    const e1 = await publishedEvent(app, A);
    const res = await app.inject({ method: 'GET', url: `/organizer/events/${e1}`, headers: { cookie: A } });
    const summary = res.body.indexOf('data-testid="event-status"');
    const checkin = res.body.indexOf('<h2>Check-in</h2>');
    const edit = res.body.indexOf('<h2>Editar evento</h2>');
    expect(summary).toBeGreaterThan(-1);
    expect(checkin).toBeGreaterThan(summary);
    expect(edit).toBeGreaterThan(checkin);
  });
});

describe('X09 — ingresso confirmado pelo gateway (F03 → F06)', () => {
  it('compra pela API confirmada pelo despachante → Entrada liberada', async () => {
    const e1 = await publishedEvent(app, A);
    const t = await buy(e1, CARD.approveFast);
    await waitFor(async () => (await getTicket(pool, t.id))!.status === 'confirmed');
    expect(await checkinVia(A, e1, t.code)).toBe('Entrada liberada');
  });
});

describe('C06-9 — concorrência: o mesmo código libera uma vez só', () => {
  it('10 rodadas × 20 check-ins simultâneos do mesmo código → 1 liberada, 19 já utilizado', async () => {
    const e1 = await publishedEvent(app, A, { capacity: 20 });
    for (let round = 0; round < 10; round++) {
      const t = await confirmed(e1);
      const results = await Promise.all(Array.from({ length: 20 }, () => checkIn(e1, t.code)));
      const granted = results.filter((r) => r.result === 'granted').length;
      const used = results.filter((r) => r.result === 'already_used').length;
      expect({ round, granted, used }).toEqual({ round, granted: 1, used: 19 });
    }
  });

  it('check-ins simultâneos pela rota também liberam uma vez', async () => {
    const e1 = await publishedEvent(app, A);
    const t = await confirmed(e1);
    const texts = await Promise.all(Array.from({ length: 10 }, () => checkinVia(A, e1, t.code)));
    expect(texts.filter((x) => x === 'Entrada liberada')).toHaveLength(1);
    expect(texts.filter((x) => x === 'Ingresso já utilizado')).toHaveLength(9);
  });
});
