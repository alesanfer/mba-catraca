import type { FastifyInstance } from 'fastify';
import { pool } from '../db/pool.js';
import { newId } from '../lib/ids.js';
import { html, type Raw } from '../web/html.js';
import { message, sendPage } from '../web/layout.js';
import { safeNext } from './guards.js';
import { hashPassword, verifyPassword } from './password.js';
import { createSession, destroySession, SESSION_COOKIE } from './session.js';

type Form = Record<string, string | undefined>;
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function signupForm(values: Form = {}, error?: string): Raw {
  return html`<h1>Criar conta</h1>
${error ? message('err', error) : ''}
<form method="post" action="/signup">
  <label>Nome <input name="name" required value="${values.name ?? ''}"></label>
  <label>E-mail <input name="email" type="email" required value="${values.email ?? ''}"></label>
  <label>Senha <input name="password" type="password" required minlength="6"></label>
  <button type="submit">Criar conta</button>
</form>
<p>Já tem conta? <a href="/login">Entrar</a></p>`;
}

function loginForm(next: string, values: Form = {}, error?: string): Raw {
  return html`<h1>Entrar</h1>
${error ? message('err', error) : ''}
<form method="post" action="/login">
  <input type="hidden" name="next" value="${next}">
  <label>E-mail <input name="email" type="email" required value="${values.email ?? ''}"></label>
  <label>Senha <input name="password" type="password" required></label>
  <button type="submit">Entrar</button>
</form>
<p>Ainda não tem conta? <a href="/signup">Criar conta</a></p>`;
}

export async function authRoutes(app: FastifyInstance): Promise<void> {
  app.get('/signup', async (req, reply) => sendPage(reply, req, 'Criar conta', signupForm()));

  app.post('/signup', async (req, reply) => {
    const body = (req.body ?? {}) as Form;
    const name = (body.name ?? '').trim();
    const email = (body.email ?? '').trim().toLowerCase();
    const password = body.password ?? '';
    if (!name || !EMAIL_RE.test(email) || password.length < 6) {
      return sendPage(reply, req, 'Criar conta', signupForm(body, 'Informe nome, e-mail válido e senha com pelo menos 6 caracteres.'), 422);
    }
    const id = newId('usr');
    const { rowCount } = await pool.query(
      `INSERT INTO users (id, name, email, password_hash, role) VALUES ($1, $2, $3, $4, 'participant')
       ON CONFLICT (email) DO NOTHING`,
      [id, name, email, await hashPassword(password)],
    );
    if (!rowCount) {
      return sendPage(reply, req, 'Criar conta', signupForm(body, 'E-mail já cadastrado.'), 200);
    }
    await createSession(reply, id);
    return reply.redirect('/');
  });

  app.get('/login', async (req, reply) => {
    const next = safeNext((req.query as Form).next, '');
    return sendPage(reply, req, 'Entrar', loginForm(next));
  });

  app.post('/login', async (req, reply) => {
    const body = (req.body ?? {}) as Form;
    const email = (body.email ?? '').trim().toLowerCase();
    const { rows } = await pool.query<{ id: string; role: string; password_hash: string }>(
      'SELECT id, role, password_hash FROM users WHERE email = $1',
      [email],
    );
    const user = rows[0];
    if (!user || !(await verifyPassword(body.password ?? '', user.password_hash))) {
      return sendPage(reply, req, 'Entrar', loginForm(safeNext(body.next, ''), body, 'E-mail ou senha inválidos.'), 401);
    }
    await createSession(reply, user.id);
    const home = user.role === 'organizer' ? '/organizer' : '/';
    return reply.redirect(safeNext(body.next, home));
  });

  app.post('/logout', async (req, reply) => {
    await destroySession(req.cookies[SESSION_COOKIE], reply);
    return reply.redirect('/');
  });
}
