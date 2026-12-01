import type { FastifyInstance, FastifyReply } from 'fastify';
import { pool } from '../db/pool.js';
import { randomToken } from '../lib/ids.js';

export type Role = 'organizer' | 'participant';
export interface User {
  id: string;
  name: string;
  email: string;
  role: Role;
}

declare module 'fastify' {
  interface FastifyRequest {
    user: User | null;
  }
}

export const SESSION_COOKIE = 'sid';

export async function createSession(reply: FastifyReply, userId: string): Promise<void> {
  const id = randomToken();
  await pool.query('INSERT INTO sessions (id, user_id) VALUES ($1, $2)', [id, userId]);
  reply.setCookie(SESSION_COOKIE, id, { path: '/', httpOnly: true, sameSite: 'lax' });
}

export async function destroySession(sessionId: string | undefined, reply: FastifyReply): Promise<void> {
  if (sessionId) await pool.query('DELETE FROM sessions WHERE id = $1', [sessionId]);
  reply.clearCookie(SESSION_COOKIE, { path: '/' });
}

/** Carrega `request.user` a partir do cookie de sessão em toda requisição. */
export function registerSessionLoader(app: FastifyInstance): void {
  app.decorateRequest('user', null);
  app.addHook('onRequest', async (req) => {
    req.user = null;
    const sid = req.cookies[SESSION_COOKIE];
    if (!sid) return;
    const { rows } = await pool.query<User>(
      `SELECT u.id, u.name, u.email, u.role FROM sessions s JOIN users u ON u.id = s.user_id WHERE s.id = $1`,
      [sid],
    );
    req.user = rows[0] ?? null;
  });
}
