import type { FastifyInstance } from 'fastify';
import { requireOrganizer } from '../auth/guards.js';
import { formatDateTime } from '../events/format.js';
import { flashFor, loadOwnEvent, registerManagementSection, renderManagementPage } from '../events/management.js';
import { html } from '../web/html.js';
import { message } from '../web/layout.js';
import { cancelEvent } from './service.js';

const CANCELLED_MSG = 'Evento cancelado. Ingressos confirmados foram estornados e pendentes cancelados.';

// Seção de cancelamento (F08, R11) na página de gestão.
registerManagementSection({
  id: 'cancel',
  order: 70,
  render: (ctx) => {
    const { event } = ctx;
    if (event.status === 'cancelled') {
      return html`<section><h2>Cancelamento</h2>${flashFor(ctx, 'cancel')}
<div class="msg err" data-testid="event-cancelled">Evento cancelado${event.cancelledAt ? ` em ${formatDateTime(event.cancelledAt)}` : ''}</div>
<p class="muted">O cancelamento é irreversível: o evento não pode ser editado nem publicado de novo.</p></section>`;
    }
    if (event.status !== 'published') {
      return html`<section><h2>Cancelamento</h2>${flashFor(ctx, 'cancel')}<p class="muted">Só eventos publicados podem ser cancelados.</p></section>`;
    }
    return html`<section><h2>Cancelamento</h2>${flashFor(ctx, 'cancel')}
<p>Cancelar é irreversível: o evento sai da vitrine e da API, confirmados são estornados e pendentes cancelados.</p>
<form method="post" action="/organizer/events/${event.id}/cancel" onsubmit="return confirm('Cancelar este evento? Esta ação não pode ser desfeita.')">
<button type="submit">Cancelar evento</button></form></section>`;
  },
});

export async function cancellationRoutes(app: FastifyInstance): Promise<void> {
  app.post('/organizer/events/:id/cancel', { preHandler: requireOrganizer }, async (req, reply) => {
    const event = await loadOwnEvent(req, reply);
    if (!event) return reply;
    const result = await cancelEvent(event.id, req.user!.id);
    if (!result.ok) {
      const text = event.status === 'cancelled' ? 'Evento já cancelado.' : 'Só eventos publicados podem ser cancelados.';
      return renderManagementPage(req, reply, event, { section: 'cancel', html: message('err', text) }, 422);
    }
    return reply.redirect(`/organizer/events/${event.id}?msg=cancelled`);
  });
}

export { CANCELLED_MSG };
