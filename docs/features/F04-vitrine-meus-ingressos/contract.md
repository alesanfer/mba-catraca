# F04 — Contrato de avaliação

## Pré-requisitos de ambiente

- `npm run down && npm run up` (modo padrão, gateway com tempos reais); `$WEB=http://localhost:3333`.
- Cookie jar `A` do organizador A (org.a@catraca.dev / catraca123). Eventos criados por `POST /organizer/events` (campos `name, venue, startsAt=AAAA-MM-DDTHH:MM do mês seguinte, capacity, price`) e publicados por `POST /organizer/events/<id>/publish`.
- Compra pelo canal parceiro sem F05 (wave paralela): `docker compose exec -T app node --input-type=module -e "import {purchaseTicket} from '/app/dist/tickets/purchase.js'; console.log(JSON.stringify(await purchaseTicket({eventId:'<id>',channel:'partner',buyerEmail:'t@example.com',cardNumber:'<cartão>'}))); process.exit(0)"`.

## Itens verificáveis

| Item | Como verificar | Esperado |
|---|---|---|
| C04-1 | Criar participante novo por `POST /signup` (jar `N`); evento E1 publicado (lotação 2, R$ 100); `GET /events/<E1>` com `N` | 200 com formulário de compra e "Vagas disponíveis: 2" |
| C04-2 | `POST /events/<E1>/purchase` com `cardNumber=4000000000000001` (jar `N`); `GET /my-tickets` imediatamente | 302 → `/my-tickets?bought=…`; linha com nome de E1, **pendente** e código de 8 caracteres |
| C04-3 | Recarregar `/my-tickets` até 5 s depois | mesmo ingresso **confirmado** em ≤ 5 s |
| C04-4 | `GET /my-tickets` com o participante da seed (`participante@catraca.dev`) | não mostra o ingresso de `N` |
| C04-5 | Comprar a última vaga de E1 pelo canal parceiro com cartão `…0004` (lento); `GET /events/<E1>` com `N` | **Ingressos esgotados** no lugar do formulário |
| C04-6 | `POST /events/<E1>/purchase` com `N` nessa situação | 409 com **Ingressos esgotados**; nenhum ingresso novo (psql `count(*)`) |
| C04-7 | `POST /events/<E1>/purchase` com `cardNumber=123` em evento com vaga | 422 com mensagem de 16 dígitos; nenhum ingresso criado |
| C04-8 | `GET /events/<rascunho>` e `GET /events/naoexiste`; `GET /` | 404; rascunho fora da vitrine, E1 presente |
| C04-9 | `GET /events/<E1>` sem cookie; `POST /events/<E1>/purchase` sem cookie | link "Entre para comprar"; POST → 302 para `/login` |
| C04-10 | `npm run gates` | verde, incluindo `test/f04.storefront.test.ts` |

## Mapeamento critério → itens

| Critério PRD | Itens |
|---|---|
| F04-AC01 (R06, R08, R09) | C04-2, C04-3 |
| F04-AC02 (R09) | C04-2, C04-4 |
| F04-AC03 (R07) | C04-5, C04-6 |
| F04-AC04 (R02) | C04-8, C04-9 |
| X03 (F01→F04) | C04-1, C04-2, C04-4, C04-9 |
| X04 (F02→F04) | C04-1, C04-8 |
| X05 (F03→F04) | C04-3, C04-5, C04-6, C04-10 |
