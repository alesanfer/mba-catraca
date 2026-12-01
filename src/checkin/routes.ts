import type { FastifyInstance } from 'fastify';
import { requireOrganizer } from '../auth/guards.js';
import { flashFor, loadOwnEvent, registerManagementSection, renderManagementPage } from '../events/management.js';
import { html } from '../web/html.js';
import { checkIn } from './service.js';

// Seção de check-in na página de gestão (F06, R10). Continua disponível em evento cancelado: vale a lista de R10.
registerManagementSection({
  id: 'checkin',
  order: 30,
  render: (ctx) => html`<section><h2>Check-in</h2>${flashFor(ctx, 'checkin')}
<form method="post" action="/organizer/events/${ctx.event.id}/checkin">
<label>Código do ingresso <input name="code" required autocomplete="off" autocapitalize="characters" data-testid="checkin-code"></label>
<button type="submit">Fazer check-in</button></form></section>`,
});

/** F06: check-in na página de gestão. Só o dono do evento executa (R13). */
export async function checkinRoutes(app: FastifyInstance): Promise<void> {
  app.register(async (org) => {
    org.addHook('preHandler', requireOrganizer);

    org.post('/organizer/events/:id/checkin', async (req, reply) => {
      const event = await loadOwnEvent(req, reply);
      if (!event) return reply;
      const { code } = (req.body ?? {}) as { code?: unknown };
      const r = await checkIn(event.id, code);
      const kind = r.result === 'granted' ? 'ok' : 'err';
      const result = html`<div class="msg ${kind}" role="status" data-testid="checkin-result" data-result="${r.result}">${r.message}</div>`;
      return renderManagementPage(req, reply, event, { section: 'checkin', html: result });
    });
  });
}
