import type { FastifyInstance } from 'fastify';
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import { pool } from '../src/db/pool.js';
import { formatBRL, parseLocalDateTime, parseReais, toIsoWithOffset } from '../src/events/format.js';
import { registerOccupancyProvider } from '../src/events/occupancy.js';
import {
  createEventVia,
  eventForm,
  localDateTime,
  login,
  ORG_A,
  ORG_B,
  PARTICIPANT,
  publishVia,
  setupApp,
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

const get = (url: string, cookie?: string) => app.inject({ url, headers: cookie ? { cookie } : {} });
const post = (url: string, cookie: string, payload: Record<string, string> = {}) =>
  app.inject({ method: 'POST', url, headers: { cookie }, payload });

describe('formatação', () => {
  it('dinheiro e datas', () => {
    expect(parseReais('100,00')).toBe(10000);
    expect(parseReais('150')).toBe(15000);
    expect(parseReais('1.234,56')).toBe(123456);
    expect(parseReais('12.5')).toBe(1250);
    expect(parseReais('abc')).toBeNull();
    expect(formatBRL(35000)).toBe('R$ 350,00');
    expect(formatBRL(123456)).toBe('R$ 1.234,56');
    expect(toIsoWithOffset(parseLocalDateTime('2026-12-05T21:00')!)).toBe('2026-12-05T21:00:00-03:00');
  });
});

describe('F02-AC01 — validação (R01)', () => {
  it('data no passado é rejeitada ao criar', async () => {
    const res = await post('/organizer/events', A, eventForm({ name: 'Ontem', startsAt: localDateTime(-1) }));
    expect(res.statusCode).toBe(422);
    expect(res.body).toContain('A data de início precisa estar no futuro.');
    const { rows } = await pool.query(`SELECT 1 FROM events WHERE name = 'Ontem'`);
    expect(rows).toHaveLength(0);
  });

  it.each([
    ['lotação 0', { capacity: '0' }],
    ['lotação fracionária', { capacity: '1.5' }],
    ['preço zero', { price: '0' }],
    ['sem nome', { name: '' }],
    ['sem local', { venue: '' }],
  ])('rejeita %s', async (_label, o) => {
    const res = await post('/organizer/events', A, { ...eventForm(), ...o });
    expect(res.statusCode).toBe(422);
  });

  it('data no passado é rejeitada ao editar', async () => {
    const id = await createEventVia(app, A, { name: 'Editável' });
    const res = await post(`/organizer/events/${id}/edit`, A, eventForm({ name: 'Editável', startsAt: localDateTime(-1) }));
    expect(res.statusCode).toBe(422);
    expect(res.body).toContain('A data de início precisa estar no futuro.');
  });
});

describe('F02-AC02/AC03 — rascunho, publicação e página de gestão (R02, R04)', () => {
  it('nasce rascunho fora da vitrine; publicado aparece', async () => {
    const id = await createEventVia(app, A, { name: 'Jazz no Porão', capacity: 2, price: '100,00' });
    const page = await get(`/organizer/events/${id}`, A);
    expect(page.statusCode).toBe(200);
    expect(page.body).toContain('Rascunho');
    expect((await get('/')).body).not.toContain('Jazz no Porão');

    await publishVia(app, A, id);
    const vitrine = await get('/');
    expect(vitrine.body).toContain('Jazz no Porão');
    expect(vitrine.body).toContain('R$ 100,00');
    expect(vitrine.body).toContain(`/events/${id}`);

    const again = await post(`/organizer/events/${id}/publish`, A);
    expect(again.statusCode).toBe(422);
  });

  it('edita preço e lotação', async () => {
    const id = await createEventVia(app, A, { name: 'Edição', capacity: 2 });
    const res = await post(`/organizer/events/${id}/edit`, A, eventForm({ name: 'Edição', capacity: 3, price: '150,00' }));
    expect(res.statusCode).toBe(302);
    const page = await get(res.headers.location as string, A);
    expect(page.body).toContain('Evento atualizado.');
    expect(page.body).toContain('R$ 150,00');
    expect(page.body).toMatch(/data-testid="event-capacity">3</);
  });
});

describe('F02-AC04 / X01 — isolamento entre organizadores (R13)', () => {
  it('B não vê E1 de A na lista nem pelo endereço direto, nem opera', async () => {
    const id = await createEventVia(app, A, { name: 'Segredo da A' });
    expect((await get('/organizer', A)).body).toContain('Segredo da A');
    expect((await get('/organizer', B)).body).not.toContain('Segredo da A');

    const direct = await get(`/organizer/events/${id}`, B);
    expect(direct.statusCode).toBe(404);
    expect(direct.body).not.toContain('Segredo da A');

    expect((await post(`/organizer/events/${id}/publish`, B)).statusCode).toBe(404);
    expect((await post(`/organizer/events/${id}/edit`, B, eventForm({ name: 'Hackeado' }))).statusCode).toBe(404);
    const { rows } = await pool.query('SELECT name, status FROM events WHERE id = $1', [id]);
    expect(rows[0]).toEqual({ name: 'Segredo da A', status: 'draft' });
  });

  it('participante e visitante não acessam a página de gestão', async () => {
    const id = await createEventVia(app, A, { name: 'Privado' });
    const asP = await get(`/organizer/events/${id}`, P);
    expect(asP.statusCode).toBe(403);
    expect(asP.body).not.toContain('Privado');
    const anon = await get(`/organizer/events/${id}`);
    expect(anon.statusCode).toBe(302);
    expect(anon.headers.location).toMatch(/^\/login/);
  });
});

describe('F02-AC05 — lotação × vagas ocupadas (R03)', () => {
  afterEach(() => registerOccupancyProvider(async () => 0));

  it('reduzir abaixo das ocupadas é rejeitado; aumentar é aceito', async () => {
    const id = await createEventVia(app, A, { name: 'Lotado', capacity: 2 });
    registerOccupancyProvider(async (_db, eventId) => (eventId === id ? 2 : 0));
    const down = await post(`/organizer/events/${id}/edit`, A, eventForm({ name: 'Lotado', capacity: 1 }));
    expect(down.statusCode).toBe(422);
    expect(down.body).toContain('A lotação não pode ser menor que as vagas ocupadas (2).');
    const up = await post(`/organizer/events/${id}/edit`, A, eventForm({ name: 'Lotado', capacity: 3 }));
    expect(up.statusCode).toBe(302);
  });
});
