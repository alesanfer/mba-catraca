import type { FastifyInstance, LightMyRequestResponse } from 'fastify';
import { buildApp } from '../src/app.js';
import { migrate } from '../src/db/migrate.js';
import { pool } from '../src/db/pool.js';
import { seed } from '../src/db/seed.js';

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

export async function setupApp(): Promise<FastifyInstance> {
  await resetDb();
  return buildApp();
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

export const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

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
