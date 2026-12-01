import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import { requireParticipant } from '../auth/guards.js';
import { pool } from '../db/pool.js';
import { formatBRL, formatDateTime } from '../events/format.js';
import { getEvent, type EventRow } from '../events/repo.js';
import { purchaseTicket } from '../tickets/purchase.js';
import { listTicketsByUser, TICKET_STATUS_LABEL } from '../tickets/repo.js';
import { availableSeats } from '../tickets/seats.js';
import { html, type Raw } from '../web/html.js';
import { message, sendPage } from '../web/layout.js';

export const SOLD_OUT_MESSAGE = 'Ingressos esgotados';
export const NOT_AVAILABLE_MESSAGE = 'Evento não disponível';
export const INVALID_CARD_MESSAGE = 'O número do cartão deve ter 16 dígitos.';
export const PURCHASE_REGISTERED_MESSAGE = 'Compra registrada. Status: pendente.';

type Params = { id: string };

/** R02: só evento publicado abre na vitrine (rascunho, cancelado ou inexistente → null). */
async function loadOnSaleEvent(id: string): Promise<EventRow | null> {
  const event = await getEvent(pool, id);
  return event && event.status === 'published' ? event : null;
}

function notAvailable(req: FastifyRequest, reply: FastifyReply): FastifyReply {
  return sendPage(reply, req, NOT_AVAILABLE_MESSAGE, html`<h1>${NOT_AVAILABLE_MESSAGE}</h1><p><a href="/">Voltar à vitrine</a></p>`, 404);
}

interface PageOptions {
  /** Força a exibição de "Ingressos esgotados" (resposta a uma tentativa recusada por falta de vaga). */
  soldOut?: boolean;
  /** Mensagem de erro exibida acima do formulário. */
  error?: string;
}

function purchaseArea(req: FastifyRequest, event: EventRow, seats: number, opts: PageOptions): Raw {
  // R07: sem vaga, a mensagem fica no lugar da compra, para qualquer visitante.
  if (opts.soldOut || seats <= 0) return html`<div class="msg err">${SOLD_OUT_MESSAGE}</div>`;
  const user = req.user;
  if (!user) {
    const next = encodeURIComponent(`/events/${event.id}`);
    return html`<p><a href="/login?next=${next}">Entre para comprar</a></p>`;
  }
  if (user.role !== 'participant') {
    return html`<p class="muted">Compras são feitas por contas de participante.</p>`;
  }
  return html`<section><h2>Comprar ingresso</h2>${opts.error ? message('err', opts.error) : ''}
<form method="post" action="/events/${event.id}/purchase">
<label>Número do cartão <input name="cardNumber" inputmode="numeric" autocomplete="cc-number" required placeholder="4000000000000001"></label>
<button type="submit">Comprar</button></form></section>`;
}

async function renderEventPage(
  req: FastifyRequest,
  reply: FastifyReply,
  event: EventRow,
  opts: PageOptions = {},
  status = 200,
): Promise<FastifyReply> {
  const seats = opts.soldOut ? 0 : await availableSeats(pool, event);
  const body = html`<h1>${event.name}</h1>
<p>${formatDateTime(event.startsAt)} · ${event.venue}</p>
<p><strong>${formatBRL(event.priceCents)}</strong></p>
<p data-testid="available-seats">Vagas disponíveis: ${seats}</p>
${purchaseArea(req, event, seats, opts)}`;
  return sendPage(reply, req, event.name, body, status);
}

export async function storefrontRoutes(app: FastifyInstance): Promise<void> {
  // ---- Página do evento (R02, R05, R07) ----
  app.get<{ Params: Params }>('/events/:id', async (req, reply) => {
    const event = await loadOnSaleEvent(req.params.id);
    if (!event) return notAvailable(req, reply);
    return renderEventPage(req, reply, event);
  });

  // ---- Área do participante ----
  app.register(async (p) => {
    p.addHook('preHandler', requireParticipant);

    // Depois do login vindo de um POST de compra, o navegador volta aqui por GET: leva de volta ao evento.
    p.get<{ Params: Params }>('/events/:id/purchase', async (req, reply) =>
      reply.redirect(`/events/${encodeURIComponent(req.params.id)}`),
    );

    // Compra na vitrine (R06): responde sem esperar o gateway.
    p.post<{ Params: Params }>('/events/:id/purchase', async (req, reply) => {
      const user = req.user!;
      const body = (req.body ?? {}) as Record<string, unknown>;
      const raw = body.cardNumber;
      const cardNumber = typeof raw === 'string' ? raw.trim() : raw;
      const result = await purchaseTicket({
        eventId: req.params.id,
        channel: 'web',
        userId: user.id,
        buyerEmail: user.email,
        cardNumber,
      });
      if (result.ok) return reply.redirect(`/my-tickets?bought=${encodeURIComponent(result.ticket.code)}`);

      if (result.error === 'event_not_available') return notAvailable(req, reply);
      const event = await loadOnSaleEvent(req.params.id);
      if (!event) return notAvailable(req, reply);
      if (result.error === 'sold_out') return renderEventPage(req, reply, event, { soldOut: true }, 409);
      return renderEventPage(req, reply, event, { error: INVALID_CARD_MESSAGE }, 422);
    });

    // "Meus ingressos" (R09): só os ingressos do próprio participante, mais recentes primeiro.
    p.get('/my-tickets', async (req, reply) => {
      const tickets = await listTicketsByUser(pool, req.user!.id);
      const bought = (req.query as Record<string, unknown>).bought;
      const flash =
        typeof bought === 'string' && tickets.some((t) => t.code === bought) ? message('ok', PURCHASE_REGISTERED_MESSAGE) : '';
      const rows = tickets.map(
        (t) => html`<tr><td><a href="/events/${t.eventId}">${t.eventName}</a></td>
<td data-testid="ticket-status" data-status="${t.status}">${TICKET_STATUS_LABEL[t.status]}</td>
<td data-testid="ticket-code"><code>${t.code}</code></td></tr>`,
      );
      const body = html`<h1>Meus ingressos</h1>${flash}
${
  tickets.length
    ? html`<table><tr><th>Evento</th><th>Status</th><th>Código</th></tr>${rows}</table>
<p class="muted">Recarregue a página para ver o status atualizado.</p>`
    : html`<p class="muted">Você ainda não comprou ingressos. <a href="/">Ver a vitrine</a></p>`
}`;
      return sendPage(reply, req, 'Meus ingressos', body);
    });
  });
}
