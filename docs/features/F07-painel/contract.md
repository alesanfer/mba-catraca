# F07 — Contrato de avaliação

## Pré-requisitos de ambiente

- `npm run down && npm run up`; `$WEB=http://localhost:3333`; jars de A e B.
- Compras no container: `docker compose exec -T app node --input-type=module -e "import {purchaseTicket} from '/app/dist/tickets/purchase.js'; console.log(JSON.stringify(await purchaseTicket({eventId:'<id>',channel:'<web|partner>',buyerEmail:'t@example.com',cardNumber:'<cartão>'}))); process.exit(0)"`.
- Check-in e estorno, enquanto F06/F08 não estão na main: `psql` (`update tickets set checked_in = true …`, `update tickets set status='refunded' …`).
- Valores lidos da página de gestão: `curl -b A.txt $WEB/organizer/events/<id>` e os `data-testid="dash-*"`.

## Itens verificáveis

| Item | Como verificar | Esperado |
|---|---|---|
| C07-1 | E1 (lotação 2, R$ 100) com 2 compras `…0001` (uma `web`, uma `partner`) confirmadas; editar preço para 150,00 e lotação para 3; 3ª compra `…0001` confirmada | painel: Confirmados 3, Pendentes 0, Check-ins 0, Vagas disponíveis 0, **Receita R$ 350,00**, Estornados 0 |
| C07-2 | Marcar 1 check-in via psql | Check-ins 1, Confirmados 3 |
| C07-3 | Evento E3 (lotação 5) com 1 compra `…0003` (pendente) | Pendentes 1, Vagas disponíveis 4, Receita R$ 0,00 |
| C07-4 | Evento com 1 compra `…0002` recusada | Confirmados 0, Pendentes 0, Vagas = lotação |
| C07-5 | Num evento com 1 confirmado: psql `status='refunded'` no ingresso e `status='cancelled'` no evento | Confirmados 0, Vagas 0, Receita R$ 0,00, Estornados 1 |
| C07-6 | B abre `/organizer/events/<E1>` | 404 sem números de E1 |
| C07-7 | `npm run gates` | verde, incluindo `test/f07.dashboard.test.ts` |

## Mapeamento critério → itens

| Critério PRD | Itens |
|---|---|
| F07-AC01 (R05, R12) | C07-1, C07-2, C07-3, C07-4, C07-5 |
| F07-AC02 (R03, R12) | C07-1 |
| F07-AC03 (R13) | C07-6 |
| X10 (F02→F07) | C07-1 (edição de preço/lotação refletida), C07-6 |
| X11 (F03→F07) | C07-1, C07-2, C07-7 |
