import type pg from 'pg';
import { withTx } from '../db/pool.js';
import { getEventForUpdate } from '../events/repo.js';
import { newId, newTicketCode } from '../lib/ids.js';
import { isValidCardNumber, requestAuthorization } from './gateway.js';
import { TICKET_COLUMNS, type Channel, type TicketRow } from './repo.js';
import { countOccupied } from './seats.js';

export interface PurchaseInput {
  eventId: string;
  channel: Channel;
  buyerEmail: string;
  userId?: string | null;
  cardNumber: unknown;
}

export type PurchaseError = 'invalid_card' | 'event_not_available' | 'sold_out';
export type PurchaseResult = { ok: true; ticket: TicketRow } | { ok: false; error: PurchaseError };

async function uniqueCode(client: pg.PoolClient): Promise<string> {
  for (;;) {
    const code = newTicketCode();
    const { rowCount } = await client.query('SELECT 1 FROM tickets WHERE code = $1', [code]);
    if (!rowCount) return code;
  }
}

/**
 * Compra de um ingresso (R06), vitrine ou API.
 * R07: a linha do evento fica travada (FOR UPDATE) enquanto contamos as ocupadas e inserimos o ingresso,
 * então compras simultâneas do mesmo evento são serializadas e nunca passam da lotação.
 */
export async function purchaseTicket(input: PurchaseInput): Promise<PurchaseResult> {
  if (!isValidCardNumber(input.cardNumber)) return { ok: false, error: 'invalid_card' };
  const card = input.cardNumber;

  return withTx(async (client) => {
    const event = await getEventForUpdate(client, input.eventId);
    if (!event || event.status !== 'published') return { ok: false, error: 'event_not_available' } as const;

    const occupied = await countOccupied(client, event.id);
    if (occupied >= event.capacity) return { ok: false, error: 'sold_out' } as const;

    const { rows } = await client.query<TicketRow>(
      `INSERT INTO tickets (id, code, event_id, user_id, buyer_email, channel, status, price_cents, card_last4)
       VALUES ($1, $2, $3, $4, $5, $6, 'pending', $7, $8) RETURNING ${TICKET_COLUMNS}`,
      [newId('tkt'), await uniqueCode(client), event.id, input.userId ?? null, input.buyerEmail, input.channel, event.priceCents, card.slice(-4)],
    );
    const ticket = rows[0]!;
    await requestAuthorization(client, ticket.id, card);
    return { ok: true, ticket } as const;
  });
}
