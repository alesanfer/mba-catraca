import type pg from 'pg';
import { pool, withTx, type Db } from '../db/pool.js';
import { newId } from '../lib/ids.js';
import { parseLocalDateTime, parseReais } from './format.js';
import { occupiedSeats } from './occupancy.js';

export type EventStatus = 'draft' | 'published' | 'cancelled';

export interface EventRow {
  id: string;
  organizerId: string;
  name: string;
  venue: string;
  startsAt: Date;
  capacity: number;
  priceCents: number;
  status: EventStatus;
  createdAt: Date;
  updatedAt: Date;
  publishedAt: Date | null;
  cancelledAt: Date | null;
}

export const EVENT_COLUMNS = `id, organizer_id AS "organizerId", name, venue, starts_at AS "startsAt", capacity,
  price_cents AS "priceCents", status, created_at AS "createdAt", updated_at AS "updatedAt",
  published_at AS "publishedAt", cancelled_at AS "cancelledAt"`;

export const STATUS_LABEL: Record<EventStatus, string> = {
  draft: 'Rascunho',
  published: 'Publicado',
  cancelled: 'Cancelado',
};

export interface EventInput {
  name: string;
  venue: string;
  startsAt: Date;
  capacity: number;
  priceCents: number;
}

export type Validation = { ok: true; value: EventInput } | { ok: false; errors: string[] };

/** R01: nome, data futura, local, lotação inteira ≥ 1, preço > 0. */
export function validateEventInput(body: Record<string, string | undefined>, now = new Date()): Validation {
  const errors: string[] = [];
  const name = (body.name ?? '').trim();
  const venue = (body.venue ?? '').trim();
  const startsAt = parseLocalDateTime(body.startsAt);
  const capacityRaw = (body.capacity ?? '').trim();
  const capacity = /^\d+$/.test(capacityRaw) ? Number(capacityRaw) : NaN;
  const priceCents = parseReais(body.price);

  if (!name) errors.push('Informe o nome do evento.');
  if (!venue) errors.push('Informe o local.');
  if (!startsAt) errors.push('Informe data e hora de início válidas.');
  else if (startsAt.getTime() <= now.getTime()) errors.push('A data de início precisa estar no futuro.');
  if (!Number.isInteger(capacity) || capacity < 1 || capacity > 1_000_000) errors.push('A lotação deve ser um número inteiro maior ou igual a 1.');
  if (priceCents === null || priceCents <= 0 || priceCents > 100_000_000) errors.push('O preço deve ser maior que zero.');

  if (errors.length) return { ok: false, errors };
  return { ok: true, value: { name, venue, startsAt: startsAt!, capacity, priceCents: priceCents! } };
}

export async function createEvent(organizerId: string, input: EventInput): Promise<EventRow> {
  const { rows } = await pool.query<EventRow>(
    `INSERT INTO events (id, organizer_id, name, venue, starts_at, capacity, price_cents)
     VALUES ($1, $2, $3, $4, $5, $6, $7) RETURNING ${EVENT_COLUMNS}`,
    [newId('evt'), organizerId, input.name, input.venue, input.startsAt, input.capacity, input.priceCents],
  );
  return rows[0]!;
}

export async function getEvent(db: Db, id: string): Promise<EventRow | null> {
  const { rows } = await db.query<EventRow>(`SELECT ${EVENT_COLUMNS} FROM events WHERE id = $1`, [id]);
  return rows[0] ?? null;
}

/** Trava a linha do evento até o fim da transação. Toda escrita que depende de vagas passa por aqui. */
export async function getEventForUpdate(client: pg.PoolClient, id: string): Promise<EventRow | null> {
  const { rows } = await client.query<EventRow>(`SELECT ${EVENT_COLUMNS} FROM events WHERE id = $1 FOR UPDATE`, [id]);
  return rows[0] ?? null;
}

export async function getOwnEvent(db: Db, id: string, organizerId: string): Promise<EventRow | null> {
  const { rows } = await db.query<EventRow>(`SELECT ${EVENT_COLUMNS} FROM events WHERE id = $1 AND organizer_id = $2`, [
    id,
    organizerId,
  ]);
  return rows[0] ?? null;
}

export async function listByOrganizer(db: Db, organizerId: string): Promise<EventRow[]> {
  const { rows } = await db.query<EventRow>(
    `SELECT ${EVENT_COLUMNS} FROM events WHERE organizer_id = $1 ORDER BY starts_at, created_at`,
    [organizerId],
  );
  return rows;
}

/** R02: só evento publicado e não cancelado está à venda (vitrine e API de parceiros). */
export async function listOnSale(db: Db): Promise<EventRow[]> {
  const { rows } = await db.query<EventRow>(`SELECT ${EVENT_COLUMNS} FROM events WHERE status = 'published' ORDER BY starts_at, created_at`);
  return rows;
}

export type UpdateResult = { ok: true; event: EventRow } | { ok: false; errors: string[] };

/** Edição com o evento travado: R01 (data futura, via validação), R03 (lotação ≥ ocupadas), bloqueio de evento cancelado. */
export async function updateEvent(id: string, organizerId: string, input: EventInput): Promise<UpdateResult> {
  return withTx(async (client) => {
    const ev = await getEventForUpdate(client, id);
    if (!ev || ev.organizerId !== organizerId) return { ok: false, errors: ['Evento não encontrado.'] };
    if (ev.status === 'cancelled') return { ok: false, errors: ['Evento cancelado não pode ser editado.'] };
    const occupied = await occupiedSeats(client, id);
    if (input.capacity < occupied) {
      return { ok: false, errors: [`A lotação não pode ser menor que as vagas ocupadas (${occupied}).`] };
    }
    const { rows } = await client.query<EventRow>(
      `UPDATE events SET name = $2, venue = $3, starts_at = $4, capacity = $5, price_cents = $6, updated_at = now()
       WHERE id = $1 RETURNING ${EVENT_COLUMNS}`,
      [id, input.name, input.venue, input.startsAt, input.capacity, input.priceCents],
    );
    return { ok: true, event: rows[0]! };
  });
}

export type PublishResult = { ok: true } | { ok: false; error: string };

export async function publishEvent(id: string, organizerId: string): Promise<PublishResult> {
  const { rowCount } = await pool.query(
    `UPDATE events SET status = 'published', published_at = now(), updated_at = now()
     WHERE id = $1 AND organizer_id = $2 AND status = 'draft'`,
    [id, organizerId],
  );
  return rowCount ? { ok: true } : { ok: false, error: 'Só eventos em rascunho podem ser publicados.' };
}
