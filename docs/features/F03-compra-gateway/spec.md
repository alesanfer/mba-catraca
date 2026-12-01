# F03 — Núcleo de compra e gateway simulado · Spec

**PRD:** [F03](../../prd.md#f03--núcleo-de-compra-e-gateway-simulado) · **Wave:** W3 · **Consome:** F02 (`getEventForUpdate`, status, lotação, preço, `registerOccupancyProvider`) · **Regras:** R03, R05, R06, R07, R08, R09

## Decisões técnicas

### Compra atômica (R06, R07)

`purchaseTicket()` executa, numa única transação (`withTx`):

1. valida o cartão (16 dígitos) **antes** de abrir a transação → `invalid_card` sem criar nada;
2. `SELECT … FROM events WHERE id = $1 FOR UPDATE` — trava a linha do evento; compras concorrentes do mesmo evento são serializadas aqui;
3. evento inexistente ou `status <> 'published'` → `event_not_available`;
4. conta ocupadas (`pending` + `confirmed`) **dentro do lock**; se `ocupadas >= capacity` → `sold_out`;
5. insere o ingresso `pending` com `price_cents` copiado do evento (R03) e código único;
6. registra a cobrança no gateway (`gateway_charges`) na **mesma** transação; commit.

Por que funciona: o lock de linha é exclusivo; a segunda transação espera o commit da primeira e então conta o ingresso recém-inserido (READ COMMITTED relê a linha travada e a contagem roda depois do lock). Nenhuma janela entre "contar" e "inserir". A mesma trava é usada por edição de lotação (F02) e cancelamento (F08).

**Prova:** teste de rajada (`test/f03.purchase.test.ts`): 10 rodadas, cada uma num evento novo com lotação 5 e 30 compras simultâneas → exatamente 5 sucessos e 25 `sold_out`, e `count(*)` no banco = 5. A rajada HTTP real (30 `curl` paralelos) é exercitada em F05.

### Gateway simulado assíncrono (R06, R08)

- `decideSimulated(card)`: `0001` aprova, `0002` recusa, `0003` aprova lento, `0004` recusa lento, outro final recusa. Atrasos: rápido **2,0–4,5 s**, lento **30–38 s** (dentro das faixas do brief, com folga para o polling), multiplicados por `GATEWAY_DELAY_SCALE` (1 no modo padrão; 0,01 nos testes).
- A compra **não espera**: só grava `gateway_charges(ticket_id, outcome, respond_at)`.
- Despachante (`startGatewayDispatcher`, a cada `GATEWAY_POLL_MS` = 200 ms) entrega respostas vencidas: `SELECT … WHERE delivered_at IS NULL AND respond_at <= now() FOR UPDATE SKIP LOCKED`, chama `applyGatewayResponse` e marca `delivered_at`.
- `applyGatewayResponse(ticketId, outcome)`: `UPDATE tickets SET status = confirmed|declined WHERE id = $1 AND status = 'pending'`. Resposta tardia (ingresso já `cancelled`/`refunded`) não altera nada — base de R11.
- Estado persistido no banco: reiniciar o app não perde respostas pendentes.

### Código do ingresso (R09)

8 caracteres de `ABCDEFGHJKLMNPQRSTUVWXYZ23456789` (sem 0/O/1/I), `UNIQUE` no banco; colisão → novo sorteio.

## Modelo (`003_tickets.sql`)

```sql
tickets(id, code UNIQUE, event_id, user_id NULL, buyer_email, channel web|partner,
        status pending|confirmed|declined|cancelled|refunded, price_cents, card_last4,
        checked_in bool, checked_in_at, created_at, resolved_at)
gateway_charges(ticket_id PK, outcome approved|declined, respond_at, delivered_at NULL)
```

## Interfaces providas

```ts
// src/tickets/purchase.ts  (P-F03-PURCHASE)
purchaseTicket({ eventId, channel: 'web'|'partner', buyerEmail, userId?, cardNumber })
  : Promise<{ ok: true; ticket: TicketRow } | { ok: false; error: 'invalid_card'|'event_not_available'|'sold_out' }>
isValidCardNumber(s): boolean
// src/tickets/seats.ts  (P-F03-SEATS)
countOccupied(db, eventId): Promise<number>           // também registrado como provedor de ocupação de F02
availableSeats(db, event): Promise<number>             // 0 se cancelado (R05)
availableSeatsMap(db, events): Promise<Map<id, number>>
// src/tickets/gateway.ts  (P-F03-GATEWAY)
applyGatewayResponse(db, ticketId, outcome): Promise<boolean>
dispatchDueResponses(): Promise<number>
startGatewayDispatcher(): () => void
// src/tickets/repo.ts
getTicket(db, id), getTicketByCode(db, code), listTicketsByUser(db, userId), TICKET_STATUS_LABEL
```
