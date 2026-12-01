# F06 — Contrato de avaliação

## Pré-requisitos de ambiente

- `npm run down && npm run up`; `$WEB=http://localhost:3333`; jars de A e B (`org.a@` / `org.b@catraca.dev`, senha `catraca123`).
- Ingressos criados no container (F04/F05 são da mesma wave): `docker compose exec -T app node --input-type=module -e "import {purchaseTicket} from '/app/dist/tickets/purchase.js'; console.log(JSON.stringify(await purchaseTicket({eventId:'<id>',channel:'partner',buyerEmail:'t@example.com',cardNumber:'<cartão>'}))); process.exit(0)"` — `…0001` confirma em ≤ 5 s, `…0004` fica pendente ~30 s.
- Check-in: `curl -b A.txt -d code=<código> $WEB/organizer/events/<id>/checkin`; a mensagem fica em `data-testid="checkin-result"`.
- Evento cancelado (F08 ainda não existe): `docker compose exec -T db psql -U catraca -c "update events set status='cancelled' where id='<id>'"`.

## Itens verificáveis

| Item | Como verificar | Esperado |
|---|---|---|
| C06-1 | E1 de A publicado; C1 (`…0001`) confirmado; check-in de C1 | **Entrada liberada**; psql `checked_in = t` |
| C06-2 | Check-in de C1 de novo | **Ingresso já utilizado** |
| C06-3 | C2 (`…0004`, pendente) | **Ingresso não confirmado** |
| C06-4 | `ZZZZZZZZ` | **Ingresso inválido para este evento** |
| C06-5 | Evento E2 de B publicado, C3 confirmado; check-in de C3 em E1 (como A) | **Ingresso inválido para este evento** |
| C06-6 | E3 de A com C6 confirmado, depois cancelado via psql; check-in de C6 em E3; e de `ZZZZZZZZ` em E3 | **Evento cancelado**; `ZZZZZZZZ` → **Ingresso inválido para este evento** (regra 1 antes da 2) |
| C06-7 | B faz `POST /organizer/events/<E1>/checkin` com C1 | 404 sem dados de E1; nenhum efeito |
| C06-8 | Página de gestão de E1 como A | seção de check-in com campo de código |
| C06-9 | `npm run gates` | verde, incluindo `test/f06.checkin.test.ts` (ordem das regras e concorrência) |

## Mapeamento critério → itens

| Critério PRD | Itens |
|---|---|
| F06-AC01 (R10) | C06-1, C06-2, C06-3, C06-4, C06-6 |
| F06-AC02 (R10) | C06-1, C06-5 |
| F06-AC03 (R13) | C06-7 |
| X08 (F02→F06) | C06-7, C06-8 |
| X09 (F03→F06) | C06-1, C06-3, C06-5, C06-9 |
