# F06 — Check-in · Spec

**PRD:** [F06](../../prd.md#f06--check-in) · **Wave:** W4 (paralela) · **Consome:** F02 (`loadOwnEvent`, `registerManagementSection`, `renderManagementPage`, status do evento), F03 (ingressos, `getTicketByCode`) · **Regras:** R10, R13

## Decisões técnicas

- Serviço `checkIn(eventId, rawCode)` em `src/checkin/service.ts`, numa transação:
  1. normaliza o código (`trim`, maiúsculas);
  2. `SELECT … FROM tickets WHERE code = $1 FOR UPDATE` (trava o ingresso: dois check-ins simultâneos do mesmo código não liberam duas entradas);
  3. lê o status atual do evento;
  4. aplica a **primeira** regra verdadeira de R10, nesta ordem:

| # | Condição | Mensagem (exata) | Resultado |
|---|---|---|---|
| 1 | código não existe **ou** `ticket.event_id ≠ eventId` | `Ingresso inválido para este evento` | `invalid` |
| 2 | evento `cancelled` | `Evento cancelado` | `event_cancelled` |
| 3 | `ticket.status ≠ confirmed` | `Ingresso não confirmado` | `not_confirmed` |
| 4 | `checked_in = true` | `Ingresso já utilizado` | `already_used` |
| 5 | — | `Entrada liberada` | `granted` → `checked_in = true, checked_in_at = now()` |

- O campo de check-in **continua disponível** em evento cancelado; a lista acima vale (regra 2 responde "Evento cancelado").
- UI: seção `checkin` (order 30) na página de gestão com campo `code` e `POST /organizer/events/:id/checkin` (`requireOrganizer` + `loadOwnEvent` → R13). O resultado aparece em `<div data-testid="checkin-result">` na própria seção (verde para liberada, vermelho para as demais).
- Registro: `src/checkin/routes.ts` importa a seção e registra a rota; `src/app.ts` registra `checkinRoutes`.

## Interfaces providas

```ts
checkIn(eventId: string, code: string): Promise<{ result: 'invalid'|'event_cancelled'|'not_confirmed'|'already_used'|'granted'; message: string }>
CHECKIN_MESSAGES: Record<result, string>
```
