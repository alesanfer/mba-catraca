# F05 — Contrato de avaliação

## Pré-requisitos de ambiente

- `npm run down && npm run up`; `API=http://localhost:3333`, `KEY=catraca-partner-key-2026`.
- Eventos criados e publicados como organizador A pela interface (`POST /organizer/events`, `POST /organizer/events/<id>/publish`, jar de `org.a@catraca.dev / catraca123`).

## Itens verificáveis

| Item | Como verificar | Esperado |
|---|---|---|
| C05-1 | As três rotas sem `X-Api-Key` e com `X-Api-Key: errada` (`curl -i`) | `401` e corpo exatamente `{"error":"unauthorized"}` (6 chamadas) |
| C05-2 | E1 em rascunho: `GET $API/api/partner/events` | E1 ausente |
| C05-3 | Publicar E1 (lotação 2, R$ 100,00): listar | E1 com `id`, `name`, `startsAt` ISO com offset, `priceCents: 10000`, `availableSeats: 2`, nenhum campo extra exigido |
| C05-4 | `POST …/events/<E1>/purchases` `{"buyerEmail":"t2@example.com","cardNumber":"4000000000000004"}` | `202 {"ticketId":…,"code":…,"status":"pending"}`; listagem com `availableSeats: 1` |
| C05-5 | Ocupando a última vaga e comprando de novo com `…0001` | `409 {"error":"sold_out"}` |
| C05-6 | `cardNumber":"123"`, sem `buyerEmail`, e-mail `nao-email`, JSON malformado — inclusive em evento inexistente | `422 {"error":"invalid_request"}` (validação antes do 404) |
| C05-7 | Compra em evento inexistente e em rascunho com corpo válido | `404 {"error":"event_not_available"}`; em evento esgotado inexistente não se aplica |
| C05-8 | `GET …/tickets/<T2>` imediatamente e após 45 s | `pending`, depois `declined` com `checkedIn: false`; listagem volta a `availableSeats` maior |
| C05-9 | Compra com `…0001`: consultar em até 5 s | `confirmed` |
| C05-10 | `GET …/tickets/tkt_naoexiste` | `404 {"error":"ticket_not_found"}` |
| C05-11 | Rajada do passo 15 do brief em dois eventos novos com lotação 5 (`seq 30 \| xargs -P 30 … \| sort \| uniq -c`) | exatamente `5 202` e `25 409` nas duas rodadas |
| C05-12 | Ingresso comprado na vitrine (participante logado, `POST /events/<id>/purchase` se F04 já estiver na main; senão inserir via `purchaseTicket` com `channel:'web'` no container) consultado pela API | `200` com o mesmo formato |
| C05-13 | `npm run gates` | verde, incluindo `test/f05.partner.test.ts` com rajada HTTP |

## Mapeamento critério → itens

| Critério PRD | Itens |
|---|---|
| F05-AC01 | C05-1 |
| F05-AC02 (R02, R05) | C05-2, C05-3, C05-4 |
| F05-AC03 (R06, R07) | C05-4, C05-5, C05-6, C05-7, C05-11 |
| F05-AC04 | C05-8, C05-10, C05-12 |
| X06 (F02→F05) | C05-2, C05-3, C05-7 |
| X07 (F03→F05) | C05-4, C05-8, C05-9, C05-11, C05-13 |
