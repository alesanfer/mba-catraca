import type { Db } from '../db/pool.js';

export type TicketStatus = 'pending' | 'confirmed' | 'declined' | 'cancelled' | 'refunded';
export type Channel = 'web' | 'partner';

export interface TicketRow {
  id: string;
  code: string;
  eventId: string;
  userId: string | null;
  buyerEmail: string;
  channel: Channel;
  status: TicketStatus;
  priceCents: number;
  checkedIn: boolean;
  checkedInAt: Date | null;
  createdAt: Date;
  resolvedAt: Date | null;
}

/** Colunas do ingresso mapeadas para camelCase; `alias` prefixa a tabela (ex.: "t"). */
export function ticketColumns(alias = ''): string {
  const p = alias ? `${alias}.` : '';
  return `${p}id, ${p}code, ${p}event_id AS "eventId", ${p}user_id AS "userId", ${p}buyer_email AS "buyerEmail",
  ${p}channel, ${p}status, ${p}price_cents AS "priceCents", ${p}checked_in AS "checkedIn",
  ${p}checked_in_at AS "checkedInAt", ${p}created_at AS "createdAt", ${p}resolved_at AS "resolvedAt"`;
}

export const TICKET_COLUMNS = ticketColumns();

/** Rótulos da interface (o valor da API é o próprio status). */
export const TICKET_STATUS_LABEL: Record<TicketStatus, string> = {
  pending: 'pendente',
  confirmed: 'confirmado',
  declined: 'recusado',
  cancelled: 'cancelado',
  refunded: 'estornado',
};

export async function getTicket(db: Db, id: string): Promise<TicketRow | null> {
  const { rows } = await db.query<TicketRow>(`SELECT ${TICKET_COLUMNS} FROM tickets WHERE id = $1`, [id]);
  return rows[0] ?? null;
}

export async function getTicketByCode(db: Db, code: string): Promise<TicketRow | null> {
  const { rows } = await db.query<TicketRow>(`SELECT ${TICKET_COLUMNS} FROM tickets WHERE code = $1`, [code]);
  return rows[0] ?? null;
}

export interface UserTicket extends TicketRow {
  eventName: string;
  eventStartsAt: Date;
}

export async function listTicketsByUser(db: Db, userId: string): Promise<UserTicket[]> {
  const { rows } = await db.query<UserTicket>(
    `SELECT ${ticketColumns('t')}, e.name AS "eventName", e.starts_at AS "eventStartsAt"
     FROM tickets t JOIN events e ON e.id = t.event_id
     WHERE t.user_id = $1 ORDER BY t.created_at DESC`,
    [userId],
  );
  return rows;
}
