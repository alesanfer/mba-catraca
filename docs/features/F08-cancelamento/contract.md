# F08 — Contrato de avaliação

## Pré-requisitos de ambiente

- `main` com F01–F07 integradas; `npm run down && npm run up` (modo padrão); `WEB=API=http://localhost:3333`; `KEY=catraca-partner-key-2026`; jars de A e B.

## Itens verificáveis

| Item | Como verificar | Esperado |
|---|---|---|
| C08-1 | Como A, E3 publicado (lotação 5, R$ 50). Comprar pela API com `…0003` (T5) e logo depois `…0001` (T6, código C6); esperar T6 `confirmed`; antes de 30 s de T5, `POST /organizer/events/<E3>/cancel` | 302; página mostra "Evento cancelado" |
| C08-2 | Logo após (≤ 10 s): `GET /api/partner/tickets/<T6>` e `<T5>` | T6 `refunded`, T5 `cancelled` |
| C08-3 | `GET /` e `GET /events/<E3>`; `GET /api/partner/events` | E3 fora da vitrine (página 404) e fora da listagem |
| C08-4 | `POST /api/partner/events/<E3>/purchases` com corpo válido | `404 {"error":"event_not_available"}` |
| C08-5 | `POST /organizer/events/<E3>/edit` com dados válidos; `…/publish`; `…/cancel` de novo; página de gestão | 422 nos três; sem formulário de edição; evento continua `cancelled` |
| C08-6 | Passados 45 s da compra de T5: consultar T5 | continua `cancelled` |
| C08-7 | Check-in de C6 em E3 | **Evento cancelado** |
| C08-8 | Painel de E3 | Confirmados 0, Pendentes 0, Check-ins 0, Vagas disponíveis 0, Receita R$ 0,00, Estornados 1 |
| C08-9 | Como B, `POST /organizer/events/<E1 de A>/cancel` | 404 e E1 inalterado |
| C08-10 | Cancelar rascunho | 422 "Só eventos publicados podem ser cancelados." |
| C08-11 | `npm run gates` | verde, incluindo `test/f08.cancellation.test.ts` (compras concorrentes ao cancelamento) |

## Mapeamento critério → itens

| Critério PRD | Itens |
|---|---|
| F08-AC01 (R11) | C08-1, C08-5, C08-10 |
| F08-AC02 (R11) | C08-2, C08-6 |
| F08-AC03 (R05, R11) | C08-3, C08-4, C08-8, C08-11 |
| X12 (F02→F08) | C08-5, C08-9 |
| X13 (F03→F08) | C08-2, C08-6 |
| X14 (F04→F08) | C08-3 |
| X15 (F05→F08) | C08-2, C08-3, C08-4 |
| X16 (F06→F08) | C08-7 |
| X17 (F07→F08) | C08-8 |
