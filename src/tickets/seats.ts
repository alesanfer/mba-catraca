import type { Db } from '../db/pool.js';
import { registerOccupancyProvider } from '../events/occupancy.js';
import type { EventRow } from '../events/repo.js';

/** R05: vagas ocupadas = ingressos pendentes + confirmados. */
export async function countOccupied(db: Db, eventId: string): Promise<number> {
  const { rows } = await db.query<{ n: number }>(
    `SELECT count(*)::int AS n FROM tickets WHERE event_id = $1 AND status IN ('pending', 'confirmed')`,
    [eventId],
  );
  return rows[0]!.n;
}

/** R05: lotação − ocupadas; zero em evento cancelado. */
export async function availableSeats(db: Db, event: Pick<EventRow, 'id' | 'capacity' | 'status'>): Promise<number> {
  if (event.status === 'cancelled') return 0;
  return Math.max(0, event.capacity - (await countOccupied(db, event.id)));
}

export async function availableSeatsMap(
  db: Db,
  events: Array<Pick<EventRow, 'id' | 'capacity' | 'status'>>,
): Promise<Map<string, number>> {
  const result = new Map<string, number>();
  if (!events.length) return result;
  const { rows } = await db.query<{ eventId: string; n: number }>(
    `SELECT event_id AS "eventId", count(*)::int AS n FROM tickets
     WHERE event_id = ANY($1) AND status IN ('pending', 'confirmed') GROUP BY event_id`,
    [events.map((e) => e.id)],
  );
  const occupied = new Map(rows.map((r) => [r.eventId, r.n]));
  for (const e of events) {
    result.set(e.id, e.status === 'cancelled' ? 0 : Math.max(0, e.capacity - (occupied.get(e.id) ?? 0)));
  }
  return result;
}

// F03 provê a ocupação real para a edição de lotação de F02 (R03).
registerOccupancyProvider(countOccupied);
