import type { FastifyInstance } from 'fastify';
import { requireOrganizer } from '../auth/guards.js';
import { pool } from '../db/pool.js';
import { html, type Raw } from '../web/html.js';
import { message, sendPage } from '../web/layout.js';
import { formatBRL, formatDateTime, toDatetimeLocal } from './format.js';
import { flashFor, loadOwnEvent, registerManagementSection, renderManagementPage } from './management.js';
import {
  createEvent,
  listByOrganizer,
  listOnSale,
  publishEvent,
  STATUS_LABEL,
  updateEvent,
  validateEventInput,
  type EventRow,
} from './repo.js';

type Form = Record<string, string | undefined>;

function eventFields(v: Form): Raw {
  return html`<label>Nome <input name="name" required value="${v.name ?? ''}"></label>
<label>Data e hora de início <input name="startsAt" type="datetime-local" required value="${v.startsAt ?? ''}"></label>
<label>Local <input name="venue" required value="${v.venue ?? ''}"></label>
<label>Lotação <input name="capacity" type="number" min="1" step="1" required value="${v.capacity ?? ''}"></label>
<label>Preço (R$) <input name="price" inputmode="decimal" required placeholder="100,00" value="${v.price ?? ''}"></label>`;
}

function formValues(e: EventRow): Form {
  return {
    name: e.name,
    venue: e.venue,
    startsAt: toDatetimeLocal(e.startsAt),
    capacity: String(e.capacity),
    price: (e.priceCents / 100).toFixed(2).replace('.', ','),
  };
}

function errorList(errors: string[]): Raw {
  return html`${errors.map((e) => message('err', e))}`;
}

const SUCCESS: Record<string, string> = {
  created: 'Evento criado como rascunho.',
  updated: 'Evento atualizado.',
  published: 'Evento publicado.',
  cancelled: 'Evento cancelado. Ingressos confirmados foram estornados e pendentes cancelados.',
};

// Seção de edição (F02, R01/R03).
registerManagementSection({
  id: 'edit',
  order: 50,
  render: (ctx) => {
    const { event } = ctx;
    if (event.status === 'cancelled') {
      return html`<section><h2>Editar evento</h2><p class="muted">Evento cancelado não pode ser editado.</p></section>`;
    }
    return html`<section><h2>Editar evento</h2>${flashFor(ctx, 'edit')}
<form method="post" action="/organizer/events/${event.id}/edit">${eventFields(formValues(event))}
<button type="submit">Salvar alterações</button></form></section>`;
  },
});

// Seção de publicação (F02, R02).
registerManagementSection({
  id: 'publish',
  order: 60,
  render: (ctx) => {
    const { event } = ctx;
    if (event.status !== 'draft') return html``;
    return html`<section><h2>Publicação</h2>${flashFor(ctx, 'publish')}
<p>Rascunhos não aparecem na vitrine nem na API de parceiros.</p>
<form method="post" action="/organizer/events/${event.id}/publish"><button type="submit">Publicar</button></form></section>`;
  },
});

export async function eventRoutes(app: FastifyInstance): Promise<void> {
  // ---- Vitrine (R02) ----
  app.get('/', async (req, reply) => {
    const events = await listOnSale(pool);
    const body = events.length
      ? html`${events.map(
          (e) => html`<div class="card"><h2><a href="/events/${e.id}">${e.name}</a></h2>
<p>${formatDateTime(e.startsAt)} · ${e.venue}</p><p><strong>${formatBRL(e.priceCents)}</strong></p></div>`,
        )}`
      : html`<p class="muted">Nenhum evento à venda no momento.</p>`;
    return sendPage(reply, req, 'Vitrine', html`<h1>Eventos à venda</h1>${body}`);
  });

  // ---- Área do organizador (R13: só os próprios eventos) ----
  app.register(async (org) => {
    org.addHook('preHandler', requireOrganizer);

    org.get('/organizer', async (req, reply) => {
      const events = await listByOrganizer(pool, req.user!.id);
      const rows = events.map(
        (e) => html`<tr><td><a href="/organizer/events/${e.id}">${e.name}</a></td><td>${formatDateTime(e.startsAt)}</td>
<td>${STATUS_LABEL[e.status]}</td></tr>`,
      );
      return sendPage(
        reply,
        req,
        'Meus eventos',
        html`<h1>Meus eventos</h1><p><a href="/organizer/events/new">+ Novo evento</a></p>
${events.length ? html`<table><tr><th>Evento</th><th>Início</th><th>Status</th></tr>${rows}</table>` : html`<p class="muted">Você ainda não criou eventos.</p>`}`,
      );
    });

    const newForm = (v: Form = {}, errors: string[] = []) =>
      html`<h1>Novo evento</h1>${errorList(errors)}
<form method="post" action="/organizer/events">${eventFields(v)}<button type="submit">Criar rascunho</button></form>`;

    org.get('/organizer/events/new', async (req, reply) => sendPage(reply, req, 'Novo evento', newForm()));

    org.post('/organizer/events', async (req, reply) => {
      const body = (req.body ?? {}) as Form;
      const v = validateEventInput(body);
      if (!v.ok) return sendPage(reply, req, 'Novo evento', newForm(body, v.errors), 422);
      const event = await createEvent(req.user!.id, v.value);
      return reply.redirect(`/organizer/events/${event.id}?msg=created`);
    });

    org.get('/organizer/events/:id', async (req, reply) => {
      const event = await loadOwnEvent(req, reply);
      if (!event) return reply;
      const msg = SUCCESS[(req.query as Form).msg ?? ''];
      return renderManagementPage(req, reply, event, msg ? { section: 'summary', html: message('ok', msg) } : undefined);
    });

    org.post('/organizer/events/:id/edit', async (req, reply) => {
      const event = await loadOwnEvent(req, reply);
      if (!event) return reply;
      const v = validateEventInput((req.body ?? {}) as Form);
      const result = v.ok ? await updateEvent(event.id, req.user!.id, v.value) : v;
      if (!result.ok) {
        return renderManagementPage(req, reply, event, { section: 'edit', html: errorList(result.errors) }, 422);
      }
      return reply.redirect(`/organizer/events/${event.id}?msg=updated`);
    });

    org.post('/organizer/events/:id/publish', async (req, reply) => {
      const event = await loadOwnEvent(req, reply);
      if (!event) return reply;
      const result = await publishEvent(event.id, req.user!.id);
      if (!result.ok) {
        return renderManagementPage(req, reply, event, { section: 'summary', html: message('err', result.error) }, 422);
      }
      return reply.redirect(`/organizer/events/${event.id}?msg=published`);
    });
  });
}
