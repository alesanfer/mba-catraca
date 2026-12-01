import type { FastifyReply, FastifyRequest } from 'fastify';
import { html } from '../web/html.js';
import { sendPage } from '../web/layout.js';
import type { Role } from './session.js';

function requireRole(role: Role) {
  return async (req: FastifyRequest, reply: FastifyReply) => {
    if (!req.user) {
      return reply.redirect(`/login?next=${encodeURIComponent(req.url)}`);
    }
    if (req.user.role !== role) {
      return sendPage(reply, req, 'Acesso negado', html`<h1>Acesso negado</h1><p>Esta área não está disponível para a sua conta.</p>`, 403);
    }
  };
}

/** R13: só organizador entra na área de organizador. Visitante → login; participante → 403. */
export const requireOrganizer = requireRole('organizer');
/** Compra e "Meus ingressos" são do participante. */
export const requireParticipant = requireRole('participant');

/** Aceita só caminhos locais em `next` (evita open redirect). */
export function safeNext(next: unknown, fallback: string): string {
  return typeof next === 'string' && next.startsWith('/') && !next.startsWith('//') ? next : fallback;
}
