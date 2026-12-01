import type { FastifyInstance, LightMyRequestResponse } from 'fastify';
import { buildApp } from '../src/app.js';
import { migrate } from '../src/db/migrate.js';
import { pool } from '../src/db/pool.js';
import { seed } from '../src/db/seed.js';
import { startBackgroundJobs } from '../src/jobs.js';

export const ORG_A = { email: 'org.a@catraca.dev', password: 'catraca123' };
export const ORG_B = { email: 'org.b@catraca.dev', password: 'catraca123' };
export const PARTICIPANT = { email: 'participante@catraca.dev', password: 'catraca123' };

/** Migra, zera todas as tabelas de domínio e roda a seed. */
export async function resetDb(): Promise<void> {
  await migrate();
  const { rows } = await pool.query<{ tablename: string }>(
    `SELECT tablename FROM pg_tables WHERE schemaname = 'public' AND tablename <> 'schema_migrations'`,
  );
  if (rows.length) {
    await pool.query(`TRUNCATE ${rows.map((r) => `"${r.tablename}"`).join(', ')} CASCADE`);
  }
  await seed();
}

/** Banco zerado + app com os jobs de fundo (despachante do gateway) ligados até o app fechar. */
export async function setupApp(): Promise<FastifyInstance> {
  await resetDb();
  const app = await buildApp();
  const stopJobs = startBackgroundJobs();
  app.addHook('onClose', async () => stopJobs());
  return app;
}

export function cookieFrom(res: LightMyRequestResponse): string {
  const set = res.headers['set-cookie'];
  const list = Array.isArray(set) ? set : set ? [set] : [];
  return list.map((c) => c.split(';')[0]).join('; ');
}

export async function login(app: FastifyInstance, cred: { email: string; password: string }): Promise<string> {
  const res = await app.inject({ method: 'POST', url: '/login', payload: cred });
  if (res.statusCode !== 302) throw new Error(`login falhou para ${cred.email}: ${res.statusCode}`);
  return cookieFrom(res);
}

export async function signup(app: FastifyInstance, name: string, email: string, password = 'senha123'): Promise<string> {
  const res = await app.inject({ method: 'POST', url: '/signup', payload: { name, email, password } });
  if (res.statusCode !== 302) throw new Error(`signup falhou: ${res.statusCode} ${res.body}`);
  return cookieFrom(res);
}

/** "AAAA-MM-DDTHH:MM" em -03:00, `days` dias a partir de agora (negativo = passado). */
export function localDateTime(days: number, hour = 21): string {
  const d = new Date(Date.now() + days * 86_400_000 - 3 * 3_600_000);
  return `${d.toISOString().slice(0, 10)}T${String(hour).padStart(2, '0')}:00`;
}

export interface EventForm {
  name?: string;
  venue?: string;
  startsAt?: string;
  capacity?: string | number;
  price?: string;
}

export function eventForm(overrides: EventForm = {}): Record<string, string> {
  return {
    name: overrides.name ?? 'Evento de teste',
    venue: overrides.venue ?? 'Bar do Teste',
    startsAt: overrides.startsAt ?? localDateTime(30),
    capacity: String(overrides.capacity ?? 2),
    price: overrides.price ?? '100,00',
  };
}

/** Cria um evento (rascunho) pela interface do organizador e devolve o id. */
export async function createEventVia(app: FastifyInstance, cookie: string, overrides: EventForm = {}): Promise<string> {
  const res = await app.inject({ method: 'POST', url: '/organizer/events', headers: { cookie }, payload: eventForm(overrides) });
  if (res.statusCode !== 302) throw new Error(`criação de evento falhou: ${res.statusCode} ${res.body}`);
  return /\/organizer\/events\/([^?]+)/.exec(res.headers.location as string)![1]!;
}

export async function publishVia(app: FastifyInstance, cookie: string, eventId: string): Promise<void> {
  const res = await app.inject({ method: 'POST', url: `/organizer/events/${eventId}/publish`, headers: { cookie } });
  if (res.statusCode !== 302) throw new Error(`publicação falhou: ${res.statusCode}`);
}

/** Cria e publica; devolve o id. */
export async function publishedEvent(app: FastifyInstance, cookie: string, overrides: EventForm = {}): Promise<string> {
  const id = await createEventVia(app, cookie, overrides);
  await publishVia(app, cookie, id);
  return id;
}

export const sleep =(ms: number) => new Promise((r) => setTimeout(r, ms));

/** Espera até `fn` retornar truthy ou estourar o tempo. */
export async function waitFor<T>(fn: () => Promise<T>, timeoutMs = 5000, stepMs = 25): Promise<T> {
  const start = Date.now();
  for (;;) {
    const v = await fn();
    if (v) return v;
    if (Date.now() - start > timeoutMs) throw new Error('waitFor: tempo esgotado');
    await sleep(stepMs);
  }
}
