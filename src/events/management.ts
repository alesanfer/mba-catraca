import type { FastifyReply, FastifyRequest } from 'fastify';
import { pool } from '../db/pool.js';
import { html, type Raw } from '../web/html.js';
import { sendPage } from '../web/layout.js';
import { formatBRL, formatDateTime } from './format.js';
import { getOwnEvent, STATUS_LABEL, type EventRow } from './repo.js';

/** Mensagem exibida numa seção específica da página de gestão (ex.: resultado do check-in). */
export interface Flash {
  section: string;
  html: Raw;
}

export interface SectionContext {
  req: FastifyRequest;
  event: EventRow;
  flash?: Flash;
}

export interface ManagementSection {
  id: string;
  /** Ordem de exibição (menor primeiro). F02: 10 (resumo), 50 (edição), 60 (publicação). */
  order: number;
  render(ctx: SectionContext): Promise<Raw> | Raw;
}

const sections: ManagementSection[] = [];

/** Ponto de extensão da página de gestão (R04): F06, F07 e F08 registram suas seções aqui. */
export function registerManagementSection(section: ManagementSection): void {
  const i = sections.findIndex((s) => s.id === section.id);
  if (i >= 0) sections.splice(i, 1);
  sections.push(section);
  sections.sort((a, b) => a.order - b.order);
}

/**
 * R13: carrega o evento só se pertencer ao organizador logado.
 * Inexistente ou alheio → 404 genérico, sem nenhum dado do evento. Retorna null quando já respondeu.
 */
export async function loadOwnEvent(req: FastifyRequest, reply: FastifyReply): Promise<EventRow | null> {
  const { id } = req.params as { id: string };
  const event = req.user ? await getOwnEvent(pool, id, req.user.id) : null;
  if (!event) {
    sendPage(reply, req, 'Evento não encontrado', html`<h1>Evento não encontrado</h1><p><a href="/organizer">Voltar para meus eventos</a></p>`, 404);
    return null;
  }
  return event;
}

export function flashFor(ctx: SectionContext, section: string): Raw | '' {
  return ctx.flash?.section === section ? ctx.flash.html : '';
}

export async function renderManagementPage(
  req: FastifyRequest,
  reply: FastifyReply,
  event: EventRow,
  flash?: Flash,
  status = 200,
): Promise<FastifyReply> {
  const parts: Raw[] = [];
  for (const s of sections) parts.push(await s.render({ req, event, flash }));
  return sendPage(reply, req, `Gestão · ${event.name}`, html`${parts}`, status);
}

// Seção de resumo (F02).
registerManagementSection({
  id: 'summary',
  order: 10,
  render: ({ event, flash }) => html`<p><a href="/organizer">← Meus eventos</a></p>
<h1>${event.name}</h1>
${flash?.section === 'summary' ? flash.html : ''}
<p>Status: <strong data-testid="event-status">${STATUS_LABEL[event.status]}</strong></p>
<table>
  <tr><th>Início</th><td>${formatDateTime(event.startsAt)}</td></tr>
  <tr><th>Local</th><td>${event.venue}</td></tr>
  <tr><th>Lotação</th><td data-testid="event-capacity">${event.capacity}</td></tr>
  <tr><th>Preço</th><td data-testid="event-price">${formatBRL(event.priceCents)}</td></tr>
</table>`,
});
