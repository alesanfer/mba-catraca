import { createHash, timingSafeEqual } from 'node:crypto';
import type { FastifyError, FastifyInstance, FastifyReply } from 'fastify';
import { config } from '../config.js';
import { pool } from '../db/pool.js';
import { toIsoWithOffset } from '../events/format.js';
import { listOnSale } from '../events/repo.js';
import { isValidCardNumber } from '../tickets/gateway.js';
import { purchaseTicket } from '../tickets/purchase.js';
import { getTicket } from '../tickets/repo.js';
import { availableSeatsMap } from '../tickets/seats.js';

/** Corpos de erro exatos do contrato fixo (brief › API de parceiros). */
const ERR = {
  unauthorized: { error: 'unauthorized' },
  invalidRequest: { error: 'invalid_request' },
  eventNotAvailable: { error: 'event_not_available' },
  soldOut: { error: 'sold_out' },
  ticketNotFound: { error: 'ticket_not_found' },
  internal: { error: 'internal_error' },
} as const;

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

const digest = (s: string) => createHash('sha256').update(s).digest();

/** Comparação em tempo constante (hash para igualar os tamanhos). */
export function isValidApiKey(given: unknown, expected = config.partnerApiKey): boolean {
  if (typeof given !== 'string' || !given || !expected) return false;
  return timingSafeEqual(digest(given), digest(expected));
}

export interface PurchaseBody {
  buyerEmail: string;
  cardNumber: string;
}

/** 422 invalid_request: campo faltando, e-mail mal formado ou cartão sem 16 dígitos. */
export function parsePurchaseBody(body: unknown): PurchaseBody | null {
  if (!body || typeof body !== 'object' || Array.isArray(body)) return null;
  const { buyerEmail, cardNumber } = body as Record<string, unknown>;
  if (typeof buyerEmail !== 'string' || !EMAIL_RE.test(buyerEmail)) return null;
  if (!isValidCardNumber(cardNumber)) return null;
  return { buyerEmail, cardNumber };
}

const send = (reply: FastifyReply, status: number, body: unknown) =>
  reply.code(status).type('application/json; charset=utf-8').send(body);

/** F05 — API de parceiros (contrato fixo do brief). Registrado com prefix '/api/partner'. */
export default async function partnerRoutes(app: FastifyInstance): Promise<void> {
  // 1º: chave do parceiro, antes de qualquer outra verificação (inclusive do corpo).
  app.addHook('onRequest', async (req, reply) => {
    if (!isValidApiKey(req.headers['x-api-key'])) return send(reply, 401, ERR.unauthorized);
  });

  // JSON malformado / content-type não suportado / corpo vazio → 422; o resto → 500.
  app.setErrorHandler((err: FastifyError, req, reply) => {
    const status = err.statusCode ?? 500;
    if (status >= 400 && status < 500) return send(reply, 422, ERR.invalidRequest);
    req.log.error(err);
    return send(reply, 500, ERR.internal);
  });

  app.get('/events', async (_req, reply) => {
    const events = await listOnSale(pool);
    const seats = await availableSeatsMap(pool, events);
    return send(
      reply,
      200,
      events.map((e) => ({
        id: e.id,
        name: e.name,
        startsAt: toIsoWithOffset(e.startsAt),
        priceCents: e.priceCents,
        availableSeats: seats.get(e.id) ?? 0,
      })),
    );
  });

  app.post<{ Params: { eventId: string } }>('/events/:eventId/purchases', async (req, reply) => {
    const input = parsePurchaseBody(req.body);
    if (!input) return send(reply, 422, ERR.invalidRequest);

    const r = await purchaseTicket({
      eventId: req.params.eventId,
      channel: 'partner',
      userId: null,
      buyerEmail: input.buyerEmail,
      cardNumber: input.cardNumber,
    });
    if (!r.ok) {
      if (r.error === 'event_not_available') return send(reply, 404, ERR.eventNotAvailable);
      if (r.error === 'sold_out') return send(reply, 409, ERR.soldOut);
      return send(reply, 422, ERR.invalidRequest); // invalid_card (já barrado acima)
    }
    return send(reply, 202, { ticketId: r.ticket.id, code: r.ticket.code, status: 'pending' });
  });

  app.get<{ Params: { ticketId: string } }>('/tickets/:ticketId', async (req, reply) => {
    const t = await getTicket(pool, req.params.ticketId);
    if (!t) return send(reply, 404, ERR.ticketNotFound);
    return send(reply, 200, { ticketId: t.id, code: t.code, eventId: t.eventId, status: t.status, checkedIn: t.checkedIn });
  });
}
