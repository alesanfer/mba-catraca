import type { FastifyInstance } from 'fastify';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { pool } from '../src/db/pool.js';
import { seed, SEED_USERS } from '../src/db/seed.js';
import { cookieFrom, login, ORG_A, ORG_B, PARTICIPANT, setupApp, signup } from './helpers.js';

let app: FastifyInstance;
beforeAll(async () => {
  app = await setupApp();
});
afterAll(async () => {
  await app.close();
});

describe('F01 — seed (F01-AC04)', () => {
  it('cria 2 organizadores e 1 participante e pode rodar de novo sem erro nem duplicar', async () => {
    await seed();
    await seed();
    const { rows } = await pool.query('SELECT email, role FROM users ORDER BY email');
    expect(rows).toEqual(
      expect.arrayContaining(SEED_USERS.map((u) => ({ email: u.email, role: u.role }))),
    );
    expect(rows.filter((r) => SEED_USERS.some((u) => u.email === r.email))).toHaveLength(3);
  });

  it('credenciais da seed funcionam: organizador vai para /organizer, participante para /', async () => {
    for (const [cred, home] of [[ORG_A, '/organizer'], [ORG_B, '/organizer'], [PARTICIPANT, '/']] as const) {
      const res = await app.inject({ method: 'POST', url: '/login', payload: cred });
      expect(res.statusCode).toBe(302);
      expect(res.headers.location).toBe(home);
    }
  });
});

describe('F01 — contas de participante (F01-AC05)', () => {
  it('cadastra, fica logado, sai', async () => {
    const cookie = await signup(app, 'Ana Teste', 'ana.f01@example.com');
    const home = await app.inject({ url: '/', headers: { cookie } });
    expect(home.body).toContain('Ana Teste');
    expect(home.body).toContain('Meus ingressos');

    const out = await app.inject({ method: 'POST', url: '/logout', headers: { cookie } });
    expect(out.statusCode).toBe(302);
    const after = await app.inject({ url: '/', headers: { cookie } });
    expect(after.body).not.toContain('Ana Teste');
    expect(after.body).toContain('Entrar');
  });

  it('o novo participante entra de novo com a senha cadastrada', async () => {
    const cookie = await login(app, { email: 'ana.f01@example.com', password: 'senha123' });
    expect(cookie).toContain('sid=');
  });

  it('rejeita e-mail duplicado sem criar usuário', async () => {
    const before = await pool.query('SELECT count(*)::int AS n FROM users');
    const res = await app.inject({
      method: 'POST',
      url: '/signup',
      payload: { name: 'Outra', email: 'participante@catraca.dev', password: 'qualquer1' },
    });
    expect(res.statusCode).toBe(200);
    expect(res.body).toContain('E-mail já cadastrado');
    expect(cookieFrom(res)).toBe('');
    const after = await pool.query('SELECT count(*)::int AS n FROM users');
    expect(after.rows[0].n).toBe(before.rows[0].n);
  });

  it('rejeita cadastro incompleto', async () => {
    const res = await app.inject({ method: 'POST', url: '/signup', payload: { name: '', email: 'x', password: '1' } });
    expect(res.statusCode).toBe(422);
  });

  it('senha errada não entra', async () => {
    const res = await app.inject({ method: 'POST', url: '/login', payload: { ...ORG_A, password: 'errada' } });
    expect(res.statusCode).toBe(401);
    expect(res.body).toContain('E-mail ou senha inválidos');
  });
});

describe('F01 — acesso à área do organizador (F01-AC06, R13)', () => {
  it('visitante é levado ao login', async () => {
    const res = await app.inject({ url: '/organizer' });
    expect(res.statusCode).toBe(302);
    expect(res.headers.location).toBe('/login?next=%2Forganizer');
  });

  it('participante recebe 403', async () => {
    const cookie = await login(app, PARTICIPANT);
    const res = await app.inject({ url: '/organizer', headers: { cookie } });
    expect(res.statusCode).toBe(403);
  });

  it('organizador entra', async () => {
    const cookie = await login(app, ORG_A);
    const res = await app.inject({ url: '/organizer', headers: { cookie } });
    expect(res.statusCode).toBe(200);
    expect(res.body).toContain('Meus eventos');
  });
});

describe('F01 — gateway simulado por padrão (F01-AC07)', () => {
  it('modo padrão é simulated, sem chave de pagamento', async () => {
    const { config } = await import('../src/config.js');
    expect(config.gatewayMode).toBe('simulated');
  });
});
