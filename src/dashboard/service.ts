import type { Db } from '../db/pool.js';
import type { EventRow } from '../events/repo.js';
import { availableSeats } from '../tickets/seats.js';

export interface Dashboard {
  confirmed: number;
  pending: number;
  checkins: number;
  available: number;
  revenueCents: number;
  refunded: number;
}

/**
 * R12: números do painel, contando vitrine e API (todos os canais), numa única consulta agregada.
 * Receita = soma do preço gravado em cada ingresso confirmado no momento da compra (R03).
 * Vagas disponíveis conforme R05, via `availableSeats` de F03 (zero em evento cancelado).
 */
export async function getDashboard(db: Db, event: Pick<EventRow, 'id' | 'capacity' | 'status'>): Promise<Dashboard> {
  const { rows } = await db.query<Omit<Dashboard, 'available'>>(
    `SELECT count(*) FILTER (WHERE status = 'confirmed')::int                     AS confirmed,
            count(*) FILTER (WHERE status = 'pending')::int                       AS pending,
            count(*) FILTER (WHERE status = 'confirmed' AND checked_in)::int      AS checkins,
            coalesce(sum(price_cents) FILTER (WHERE status = 'confirmed'), 0)::bigint AS "revenueCents",
            count(*) FILTER (WHERE status = 'refunded')::int                      AS refunded
       FROM tickets
      WHERE event_id = $1`,
    [event.id],
  );
  const agg = rows[0]!;
  return { ...agg, available: await availableSeats(db, event) };
}
