# F05 — API de parceiros · Spec

**PRD:** [F05](../../prd.md#f05--api-de-parceiros) · **Wave:** W4 (paralela) · **Consome:** F02 (`listOnSale`, `toIsoWithOffset`), F03 (`purchaseTicket`, `isValidCardNumber`, `availableSeatsMap`, `getTicket`) · **Regras:** R02, R05, R06, R07

Contrato fixo: [brief › API de parceiros](../../brief.md#api-de-parceiros-contrato-fixo).

## Decisões técnicas

- Plugin encapsulado `src/partner/routes.ts` com `prefix: '/api/partner'`, registrado em `src/app.ts`.
- **Autenticação:** hook `onRequest` do plugin compara `X-Api-Key` com `PARTNER_API_KEY` (`crypto.timingSafeEqual`); ausente ou diferente → `401 {"error":"unauthorized"}` antes de qualquer outra verificação. Chave padrão documentada no README: `catraca-partner-key-2026`.
- **Parser:** `setErrorHandler` do plugin converte erro de parse de JSON (corpo malformado/ content-type inválido) em `422 {"error":"invalid_request"}`; outros erros → 500 `{"error":"internal_error"}`.
- `GET /events`: `listOnSale()` + `availableSeatsMap()` → `[{ id, name, startsAt, priceCents, availableSeats }]`, `startsAt` em ISO com `-03:00`.
- `POST /events/:eventId/purchases`, ordem: (1) chave → 401; (2) `buyerEmail` string com formato de e-mail **e** `cardNumber` string de 16 dígitos, senão `422 invalid_request`; (3) `purchaseTicket({ channel: 'partner', userId: null })` → `event_not_available` → `404`, `sold_out` → `409`; sucesso → `202 { ticketId, code, status: "pending" }`.
- `GET /tickets/:ticketId`: qualquer canal → `200 { ticketId, code, eventId, status, checkedIn }`; inexistente → `404 {"error":"ticket_not_found"}`.
- Respostas sempre `application/json`. Concorrência (R07) herdada do lock de F03; aqui é provada por HTTP real.

## Interfaces providas

As três rotas do contrato fixo.
