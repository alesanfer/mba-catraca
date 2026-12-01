import { withTx } from '../db/pool.js';
import { TICKET_COLUMNS, type TicketRow } from '../tickets/repo.js';

export type CheckInResult = 'invalid' | 'event_cancelled' | 'not_confirmed' | 'already_used' | 'granted';

/** R10: mensagens exatas, na ordem em que as regras são avaliadas. */
export const CHECKIN_MESSAGES: Record<CheckInResult, string> = {
  invalid: 'Ingresso inválido para este evento',
  event_cancelled: 'Evento cancelado',
  not_confirmed: 'Ingresso não confirmado',
  already_used: 'Ingresso já utilizado',
  granted: 'Entrada liberada',
};

export interface CheckInOutcome {
  result: CheckInResult;
  message: string;
}

const outcome = (result: CheckInResult): CheckInOutcome => ({ result, message: CHECKIN_MESSAGES[result] });

/** Códigos são gravados em maiúsculas; o organizador pode digitar com espaços ou em minúsculas. */
export function normalizeCode(raw: unknown): string {
  return typeof raw === 'string' ? raw.trim().toUpperCase() : '';
}

/**
 * Check-in de um ingresso no evento (R10). A primeira regra verdadeira define o resultado.
 * O ingresso fica travado (FOR UPDATE) até o fim da transação: dois check-ins simultâneos
 * do mesmo código são serializados e só um libera a entrada.
 */
export async function checkIn(eventId: string, rawCode: unknown): Promise<CheckInOutcome> {
  const code = normalizeCode(rawCode);
  if (!code) return outcome('invalid');

  return withTx(async (client) => {
    const { rows } = await client.query<TicketRow>(`SELECT ${TICKET_COLUMNS} FROM tickets WHERE code = $1 FOR UPDATE`, [code]);
    const ticket = rows[0];
    // 1. código inexistente ou de outro evento
    if (!ticket || ticket.eventId !== eventId) return outcome('invalid');

    const ev = await client.query<{ status: string }>('SELECT status FROM events WHERE id = $1', [eventId]);
    const status = ev.rows[0]?.status;
    if (!status) return outcome('invalid');
    // 2. evento cancelado
    if (status === 'cancelled') return outcome('event_cancelled');
    // 3. ingresso não confirmado
    if (ticket.status !== 'confirmed') return outcome('not_confirmed');
    // 4. já passou pelo check-in
    if (ticket.checkedIn) return outcome('already_used');
    // 5. entrada liberada
    await client.query('UPDATE tickets SET checked_in = true, checked_in_at = now() WHERE id = $1', [ticket.id]);
    return outcome('granted');
  });
}
