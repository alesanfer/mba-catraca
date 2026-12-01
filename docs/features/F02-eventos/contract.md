# F02 — Contrato de avaliação

## Pré-requisitos de ambiente

- Harness de F01 funcionando: `npm run down && npm run up`; `$WEB=http://localhost:3333`.
- Cookie jars: `A` (org.a@catraca.dev / catraca123), `B` (org.b@catraca.dev / catraca123), `P` (participante@catraca.dev / catraca123), obtidos com `curl -c A.txt -d 'email=…&password=…' $WEB/login`.
- Datas: use uma data do mês seguinte no formato `AAAA-MM-DDTHH:MM` (campo `startsAt`). Preço no campo `price` em reais, lotação em `capacity`, além de `name` e `venue`.

## Itens verificáveis

| Item | Como verificar | Esperado |
|---|---|---|
| C02-1 | Como A: `POST /organizer/events` com E1 (`capacity=2`, `price=100,00`, data do mês seguinte) | 302 para `/organizer/events/<id>`; a página mostra status **Rascunho** |
| C02-2 | Sem cookie: `GET /` | E1 **não** aparece |
| C02-3 | Como A: `POST /organizer/events` com `startsAt` de ontem | 422 com "A data de início precisa estar no futuro." e nenhum evento novo na lista de A |
| C02-4 | Como A: criar com `capacity=0`, `capacity=1.5` e `price=0` | 422 em todos |
| C02-5 | Como A: `POST /organizer/events/<E1>/publish`; depois `GET /` sem cookie | 302; vitrine mostra E1 com preço R$ 100,00 |
| C02-6 | Como A: `POST /organizer/events/<E1>/edit` com data de ontem | 422 com a mensagem de data no futuro; evento inalterado |
| C02-7 | Como A: editar E1 aumentando a lotação para 3 e preço para 150,00 | 302/200 com "Evento atualizado."; página mostra lotação 3 e R$ 150,00 |
| C02-8 | Como A: `GET /organizer/events/<E1>` | 200, endereço próprio com edição, publicação/status (R04) |
| C02-9 | Como B: `GET /organizer` e `GET /organizer/events/<E1>`; `POST …/<E1>/edit` e `…/publish` | lista sem E1; 404 sem o nome de E1 no corpo; POSTs → 404 e E1 inalterado |
| C02-10 | Como P e sem cookie: `GET /organizer/events/<E1>` | P → 403 sem dados de E1; visitante → 302 para login |
| C02-11 | `npm run gates` | verde, incluindo `test/f02.events.test.ts` (redução de lotação abaixo das ocupadas rejeitada via provedor de ocupação) |

## Mapeamento critério → itens

| Critério PRD | Itens |
|---|---|
| F02-AC01 (R01) | C02-3, C02-4, C02-6 |
| F02-AC02 (R02) | C02-1, C02-2, C02-5 |
| F02-AC03 (R04) | C02-7, C02-8 |
| F02-AC04 (R13) | C02-9, C02-10 |
| F02-AC05 (R03) | C02-7, C02-11 |
| X01 (F01→F02, R13) | C02-9, C02-10 |
