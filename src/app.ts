import cookie from '@fastify/cookie';
import formbody from '@fastify/formbody';
import Fastify, { type FastifyInstance } from 'fastify';
import { authRoutes } from './auth/routes.js';
import { registerSessionLoader } from './auth/session.js';
import { eventRoutes } from './events/routes.js';
import './dashboard/section.js'; // F07: painel do evento na página de gestão (R12)
import { storefrontRoutes } from './storefront/routes.js';
import './tickets/seats.js'; // F03: registra a ocupação real (R05) usada pela edição de lotação (R03)

export async function buildApp(): Promise<FastifyInstance> {
  const app = Fastify({ logger: process.env.NODE_ENV === 'production' ? { level: 'info' } : false });
  await app.register(cookie);
  await app.register(formbody);
  registerSessionLoader(app);

  app.get('/health', async () => ({ ok: true }));

  // ---- Features (cada uma registra suas rotas) ----
  await app.register(authRoutes); // F01
  await app.register(eventRoutes); // F02
  await app.register(storefrontRoutes); // F04
  await app.register(import('./partner/routes.js'), { prefix: '/api/partner' }); // F05
  await app.register((await import('./checkin/routes.js')).checkinRoutes); // F06
  await app.register((await import('./cancellation/routes.js')).cancellationRoutes); // F08

  return app;
}
