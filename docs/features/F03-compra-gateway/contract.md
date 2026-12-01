# F03 — Contrato de avaliação

F03 não tem interface própria (vitrine é F04, API é F05). Os itens são verificados pelos testes automatizados nomeados, pelo código e por SQL no ambiente rodando. A rajada HTTP real e os tempos do gateway no modo padrão são reexercitados nos contratos de F04 e F05.

## Pré-requisitos de ambiente

- `npm run gates` (testes rodam com `GATEWAY_DELAY_SCALE=0.01`).
- Para C03-8/C03-9: `npm run down && npm run up` (modo padrão, escala 1) e `docker compose exec -T app node -e "<script>"` usando `dist/tickets/*.js`.

## Itens verificáveis

| Item | Como verificar | Esperado |
|---|---|---|
| C03-1 | `npm run gates`; teste "compra nasce pending e ocupa vaga" | passa; compra retorna `pending` antes da resposta do gateway e `countOccupied` sobe |
| C03-2 | teste "tabela do gateway" (decisão por final de cartão e faixas de atraso) + leitura de `decideSimulated` em `src/tickets/gateway.ts` | 0001/0003 aprovam, 0002/0004/outros recusam; rápidos 2000–4500 ms, lentos 30000–38000 ms com escala 1 |
| C03-3 | teste "cartão sem 16 dígitos" | `invalid_card` e nenhum ingresso criado |
| C03-4 | teste "aprovação confirma, recusa libera" | `confirmed`; `declined` com vaga liberada |
| C03-5 | teste "rajada" | 10 rodadas × 30 compras simultâneas em lotação 5 → 5 sucessos e 25 `sold_out` por rodada; `count(*)` = 5 |
| C03-6 | teste "código único e preço vigente" + `\d tickets` no psql | `code` com constraint UNIQUE; ingresso grava `price_cents` do momento |
| C03-7 | teste "resposta tardia" | `applyGatewayResponse` em ingresso não pendente retorna `false` e não altera status |
| C03-8 | Ambiente rodando: criar um evento publicado via SQL ou F02 e chamar `purchaseTicket` com cartão `…0001` via `docker compose exec -T app node --input-type=module -e …`; consultar status após 0 s e após 5 s | `pending` imediatamente; `confirmed` em ≤ 5 s |
| C03-9 | teste "X02: lotação × ocupadas reais" | com 2 ingressos ocupando, editar lotação para 1 → 422; para 3 → aceito |
| C03-10 | Leitura de `src/tickets/purchase.ts` | `SELECT … FOR UPDATE` do evento antes de contar e inserir, tudo na mesma transação |

## Mapeamento critério → itens

| Critério PRD | Itens |
|---|---|
| F03-AC01 (R05, R06) | C03-1, C03-8 |
| F03-AC02 | C03-2, C03-3 |
| F03-AC03 (R08) | C03-4, C03-8 |
| F03-AC04 (R07) | C03-5, C03-10 |
| F03-AC05 (R03, R09) | C03-6 |
| F03-AC06 | C03-7 |
| X02 (F02→F03, R02/R03/R05) | C03-9, C03-1 (só `published` vende: teste "evento em rascunho não vende") |
