import cookie from '@fastify/cookie';
import formbody from '@fastify/formbody';
import Fastify, { type FastifyInstance } from 'fastify';
import { requireOrganizer } from './auth/guards.js';
import { authRoutes } from './auth/routes.js';
import { registerSessionLoader } from './auth/session.js';
import { html } from './web/html.js';
import { sendPage } from './web/layout.js';

export async function buildApp(): Promise<FastifyInstance> {
  const app = Fastify({ logger: process.env.NODE_ENV === 'production' ? { level: 'info' } : false });
  await app.register(cookie);
  await app.register(formbody);
  registerSessionLoader(app);

  app.get('/health', async () => ({ ok: true }));

  // ---- Features (cada uma registra suas rotas) ----
  await app.register(authRoutes); // F01

  // Placeholders de F01; F02 assume a vitrine e a área do organizador.
  app.get('/', async (req, reply) => sendPage(reply, req, 'Vitrine', html`<h1>Vitrine</h1><p class="muted">Nenhum evento à venda.</p>`));
  app.get('/organizer', { preHandler: requireOrganizer }, async (req, reply) =>
    sendPage(reply, req, 'Meus eventos', html`<h1>Meus eventos</h1>`),
  );

  return app;
}
