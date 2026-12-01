# PRD — Catraca MVP

> Fonte: [brief da fundadora](brief.md) (regras R01–R13, gateway simulado e contrato fixo da API de parceiros).
> Este PRD divide o produto em features, declara o que cada uma **provê** e **consome**, organiza as waves e define critérios de aceite por feature e **cross-feature**.

## 1. Visão

A Catraca vende ingressos de eventos pequenos. Organizadores (vindos da seed) criam e operam eventos; participantes se cadastram e compram pela vitrine; parceiros compram pela API com chave. Um gateway de pagamento simulado aprova ou recusa de forma assíncrona. A lição da primeira tentativa: **as regras só valem se valerem quando as features se encontram** — por isso cada dependência do grafo tem critério cross-feature.

## 2. Glossário e modelo comum

| Termo | Definição (fonte única) |
|---|---|
| Status do evento | `draft` → `published` → `cancelled` (irreversível). Só `published` está "à venda". |
| Status do ingresso | `pending`, `confirmed`, `declined`, `cancelled`, `refunded` (rótulos: pendente, confirmado, recusado, cancelado, estornado). |
| `checkedIn` | booleano à parte do status. |
| Vagas ocupadas | ingressos `pending` + `confirmed` do evento (R05). |
| Vagas disponíveis | `capacity − ocupadas`; `0` se o evento estiver `cancelled` (R05). |
| Preço pago | `price_cents` copiado do evento **no momento da compra** e gravado no ingresso (R03). |
| Canal | `web` (vitrine) ou `partner` (API). Os dois são o mesmo ingresso para todas as regras. |

## 3. Features

| ID | Feature | Wave |
|---|---|---|
| F01 | Fundação, harness e contas | W1 |
| F02 | Eventos do organizador e vitrine | W2 |
| F03 | Núcleo de compra e gateway simulado | W3 |
| F04 | Compra na vitrine e "Meus ingressos" | W4 |
| F05 | API de parceiros | W4 |
| F06 | Check-in | W4 |
| F07 | Painel do evento | W4 |
| F08 | Cancelamento de evento | W5 |

### F01 — Fundação, harness e contas

- **Provê:** banco PostgreSQL com migrações; `docker compose` com comandos `up`/`down`/`gates`; seed idempotente (organizador A, organizador B, participante); cadastro/login/logout de participante; login de organizador; sessão por cookie; guardas `requireOrganizer` e `requireParticipant` (P-F01-AUTH); layout HTML base.
- **Consome:** nada.
- **Regras:** R13 (papéis).

### F02 — Eventos do organizador e vitrine

- **Provê:** entidade evento e repositório (P-F02-EVENT); área do organizador (lista própria, criar, editar, publicar); página de gestão `/organizer/events/:id` com slots para check-in, painel e cancelamento (P-F02-MGMT); guarda de posse `loadOwnEvent` (R13); consulta `listOnSale()` usada pela vitrine e pela API (P-F02-ONSALE); vitrine `/`.
- **Consome:** F01 (sessão, `requireOrganizer`, layout).
- **Regras:** R01, R02, R03 (lotação × ocupadas; preço), R04, R13.

### F03 — Núcleo de compra e gateway simulado

- **Provê:** `purchaseTicket(eventId, buyer, cardNumber)` atômico com lock de evento (P-F03-PURCHASE); `availableSeats(event)` e `occupiedSeats(eventId)` (P-F03-SEATS); gateway simulado assíncrono + despachante de respostas `applyGatewayResponse(ticketId, outcome)` que só altera ingresso `pending` (P-F03-GATEWAY); código único de 8 caracteres.
- **Consome:** F02 (evento, status `published`, lotação, preço).
- **Regras:** R03 (preço vigente), R05, R06, R07, R08, R09 (código).

### F04 — Compra na vitrine e "Meus ingressos"

- **Provê:** página do evento `/events/:id` com compra ou **Ingressos esgotados**; `/my-tickets` com evento, status (rótulo) e código.
- **Consome:** F01 (participante logado), F02 (`listOnSale`, evento), F03 (`purchaseTicket`, `availableSeats`).
- **Regras:** R06, R07, R09.

### F05 — API de parceiros

- **Provê:** `GET /api/partner/events`, `POST /api/partner/events/{id}/purchases`, `GET /api/partner/tickets/{id}` com o contrato fixo e `X-Api-Key`.
- **Consome:** F02 (`listOnSale`, evento), F03 (`purchaseTicket`, `availableSeats`, consulta de ingresso).
- **Regras:** R02, R05, R06, R07.

### F06 — Check-in

- **Provê:** formulário de check-in na página de gestão e `checkIn(eventId, code)` com as 5 mensagens de R10 na ordem.
- **Consome:** F02 (página de gestão, posse, status do evento), F03 (ingressos e códigos).
- **Regras:** R10, R13.

### F07 — Painel do evento

- **Provê:** painel na página de gestão: Confirmados, Pendentes, Check-ins, Vagas disponíveis, Receita, Estornados.
- **Consome:** F02 (página de gestão, posse), F03 (ingressos, preço pago, `availableSeats`).
- **Regras:** R03, R05, R12, R13.

### F08 — Cancelamento de evento

- **Provê:** ação "Cancelar evento" (só `published`, irreversível) que em uma transação marca o evento `cancelled`, `confirmed → refunded`, `pending → cancelled`; bloqueio de edição/republicação.
- **Consome:** F02 (evento, gestão), F03 (gateway: resposta tardia não altera), F04 (vitrine), F05 (API), F06 (check-in), F07 (painel).
- **Regras:** R05, R11, R12.

## 4. Grafo de dependências

```mermaid
graph LR
  F01 --> F02
  F02 --> F03
  F01 --> F04
  F02 --> F04
  F03 --> F04
  F02 --> F05
  F03 --> F05
  F02 --> F06
  F03 --> F06
  F02 --> F07
  F03 --> F07
  F02 --> F08
  F03 --> F08
  F04 --> F08
  F05 --> F08
  F06 --> F08
  F07 --> F08
```

Seta `A --> B`: B consome o que A provê.

| Aresta | Critério cross-feature |
|---|---|
| F01 → F02 | X01 |
| F02 → F03 | X02 |
| F01 → F04 | X03 |
| F02 → F04 | X04 |
| F03 → F04 | X05 |
| F02 → F05 | X06 |
| F03 → F05 | X07 |
| F02 → F06 | X08 |
| F03 → F06 | X09 |
| F02 → F07 | X10 |
| F03 → F07 | X11 |
| F02 → F08 | X12 |
| F03 → F08 | X13 |
| F04 → F08 | X14 |
| F05 → F08 | X15 |
| F06 → F08 | X16 |
| F07 → F08 | X17 |

## 5. Waves

| Wave | Features | Execução |
|---|---|---|
| W1 | F01 | sequencial |
| W2 | F02 | sequencial |
| W3 | F03 | sequencial |
| **W4** | **F04, F05, F06, F07** | **paralela** — uma branch/worktree por feature, integradas à `main` por PR |
| W5 | F08 | sequencial (integra tudo) |

Regra de ouro do handoff: uma feature só consome o que a anterior **provê no PRD** (assinaturas nas specs); nada de ler detalhes internos de outra feature em andamento na mesma wave.

## 6. Critérios de aceite por feature

### F01

- **F01-AC01** Em clone limpo, `npm run up` sobe banco e app, aplica migrações e seed; `$WEB` responde 200 sem nenhum outro passo.
- **F01-AC02** `npm run down` encerra tudo que a subida iniciou (nenhum container do projeto, porta do produto (3333) fechada); subir de novo funciona e a seed roda de novo sem erro.
- **F01-AC03** `npm run gates` roda typecheck e testes automatizados e termina com código 0.
- **F01-AC04** A seed cria organizador A, organizador B e participante com as credenciais do README; rodar a seed duas vezes não gera erro nem duplica usuários.
- **F01-AC05** Participante cria conta (nome, e-mail, senha), entra e sai; e-mail duplicado é rejeitado.
- **F01-AC06** Visitante e participante não acessam `/organizer` (R13): visitante é levado ao login, participante recebe 403.
- **F01-AC07** O modo padrão usa o gateway simulado e nenhuma chave de pagamento é exigida.

### F02

- **F02-AC01** Criar evento exige nome, data/hora, local, lotação inteira ≥ 1 e preço > 0; data no passado é rejeitada ao criar e ao editar (R01).
- **F02-AC02** Evento nasce `draft` e fica fora da vitrine; após publicar, aparece na vitrine (R02).
- **F02-AC03** Cada evento tem página de gestão em `/organizer/events/:id` com edição e publicação (R04).
- **F02-AC04** Organizador vê na lista só os próprios eventos; acessar a página de gestão de evento alheio responde 404 sem nenhum dado do evento (R13).
- **F02-AC05** Reduzir a lotação abaixo das vagas ocupadas é rejeitado; aumentar é aceito (R03). *(Ocupadas = 0 até F03 existir; o caso com ocupação é X02.)*

### F03

- **F03-AC01** A compra nasce `pending`, ocupa vaga e retorna sem esperar o gateway (R05, R06).
- **F03-AC02** Gateway simulado segue a tabela do brief: `0001` aprova 2–5 s, `0002` recusa 2–5 s, `0003` aprova 30–40 s, `0004` recusa 30–40 s, outros recusam 2–5 s; cartão sem 16 dígitos é rejeitado antes de criar ingresso.
- **F03-AC03** Aprovação → `confirmed`; recusa → `declined` e a vaga é liberada (R08).
- **F03-AC04** Sem vaga a compra falha com `sold_out`; 30 compras simultâneas em evento com lotação 5 geram exatamente 5 ingressos, repetido em várias rodadas (R07).
- **F03-AC05** Cada ingresso tem código único de 8 caracteres (R09) e grava o preço vigente na compra (R03).
- **F03-AC06** Resposta do gateway só altera ingresso `pending` (base para R11).

### F04

- **F04-AC01** Participante logado compra na página do evento; o ingresso aparece em "Meus ingressos" como **pendente** e vira **confirmado** em até 5 s com `0001` (R06, R08, R09).
- **F04-AC02** "Meus ingressos" mostra evento, status (rótulo) e código de cada ingresso do participante, e só os dele (R09).
- **F04-AC03** Sem vaga, a página do evento exibe **Ingressos esgotados** no lugar da compra e a tentativa de compra responde **Ingressos esgotados** (R07).
- **F04-AC04** Visitante vê o evento mas precisa entrar para comprar; evento em rascunho ou cancelado não abre na vitrine (R02).

### F05

- **F05-AC01** Sem `X-Api-Key` ou com chave inválida, as três rotas respondem `401 {"error":"unauthorized"}`.
- **F05-AC02** `GET /api/partner/events` lista só eventos `published` com `id`, `name`, `startsAt`, `priceCents`, `availableSeats` (R02, R05).
- **F05-AC03** `POST .../purchases` responde `202 {ticketId, code, status:"pending"}`; erros na ordem `422 invalid_request` → `404 event_not_available` → `409 sold_out` (R06, R07).
- **F05-AC04** `GET /api/partner/tickets/{id}` responde `{ticketId, code, eventId, status, checkedIn}` para ingresso de qualquer canal; inexistente → `404 ticket_not_found`.

### F06

- **F06-AC01** O check-in na página de gestão retorna, na ordem de R10: **Ingresso inválido para este evento**, **Evento cancelado**, **Ingresso não confirmado**, **Ingresso já utilizado**, **Entrada liberada** (R10).
- **F06-AC02** Check-in liberado marca `checkedIn = true`; código de outro evento é inválido (R10).
- **F06-AC03** Só o dono do evento executa o check-in (R13).

### F07

- **F07-AC01** O painel mostra Confirmados (inclui check-in), Pendentes, Check-ins, Vagas disponíveis (R05), Receita (soma do preço pago dos confirmados) e Estornados (R12).
- **F07-AC02** A receita usa o preço vigente em cada compra: duas compras a R$ 100 e uma a R$ 150 somam R$ 350,00 (R03, R12).
- **F07-AC03** Só o dono vê o painel (R13).

### F08

- **F08-AC01** Organizador cancela evento publicado; o cancelamento é irreversível: sem editar, publicar de novo ou cancelar de novo (R11).
- **F08-AC02** Em até 10 s, `confirmed → refunded` e `pending → cancelled`; resposta do gateway que chega depois não muda nenhum deles (R11).
- **F08-AC03** Evento cancelado tem 0 vagas disponíveis e não vende (R05, R11).

## 7. Critérios cross-feature

- **X01 (F01→F02)** Login de organizador A dá acesso à área do organizador; B logado não vê E1 de A na lista nem pelo endereço direto; participante da seed e visitante não abrem a página de gestão de E1 (R13).
- **X02 (F02→F03)** Compras ocupam vagas do evento de F02: com 2 ingressos pendentes/confirmados, reduzir a lotação para 1 é rejeitado e aumentar para 3 é aceito; só evento `published` aceita compra (R02, R03, R05).
- **X03 (F01→F04)** Participante criado pela interface compra na vitrine e o ingresso aparece só em "Meus ingressos" dele; visitante é mandado ao login para comprar (R06, R09).
- **X04 (F02→F04)** Evento publicado por organizador em F02 aparece na vitrine e pode ser comprado; rascunho não aparece nem abre (R02).
- **X05 (F03→F04)** Compra da vitrine passa pelo gateway: `pending` → `confirmed` em ≤ 5 s com `0001`; com compra pendente pela API ocupando a última vaga, a vitrine exibe **Ingressos esgotados** (R05, R07, R08).
- **X06 (F02→F05)** Evento recém-publicado aparece em `GET /api/partner/events` com `priceCents` igual ao preço de F02; rascunho não aparece e compra nele dá `404 event_not_available` (R02).
- **X07 (F03→F05)** Compra pela API com cartão lento ocupa vaga (`availableSeats` cai), recusa libera a vaga, e 30 compras simultâneas em lotação 5 dão exatamente 5×`202` e 25×`409`, em duas rodadas (R05, R07, R08).
- **X08 (F02→F06)** O check-in vive na página de gestão de F02 e respeita a posse: organizador B não executa check-in em E1 (R10, R13).
- **X09 (F03→F06)** Ingresso comprado pela API ou vitrine e confirmado pelo gateway resulta em **Entrada liberada**; pendente resulta em **Ingresso não confirmado**; código de evento de outro organizador resulta em **Ingresso inválido para este evento** (R10).
- **X10 (F02→F07)** Painel aparece na página de gestão de F02 e muda de preço/lotação editados em F02 refletem em Receita e Vagas disponíveis (R03, R12).
- **X11 (F03→F07)** Painel conta ingressos de vitrine e API: após 3 compras confirmadas (2 a R$ 100, 1 a R$ 150) e 1 check-in mostra Confirmados 3, Pendentes 0, Check-ins 1, Vagas 0, Receita R$ 350,00, Estornados 0 (R05, R12).
- **X12 (F02→F08)** Evento cancelado não pode ser editado nem republicado pela página de gestão de F02 (R11).
- **X13 (F03→F08)** Com T5 pendente (cartão `0003`) e T6 confirmado, cancelar torna T6 `refunded` e T5 `cancelled` em ≤ 10 s; após 45 s T5 continua `cancelled` (R11).
- **X14 (F04→F08)** Evento cancelado sai da vitrine e a página do evento não vende (R02, R11).
- **X15 (F05→F08)** Evento cancelado sai de `GET /api/partner/events`, compra nele responde `404 event_not_available` e a consulta de ingressos mostra `refunded`/`cancelled` (R02, R11).
- **X16 (F06→F08)** Check-in de código confirmado/estornado de evento cancelado resulta em **Evento cancelado** (R10, R11).
- **X17 (F07→F08)** Painel de evento cancelado mostra Confirmados 0, Pendentes 0, Check-ins 0, Vagas 0, Receita R$ 0,00, Estornados = nº de confirmados antes do cancelamento (R05, R12).

## 8. Rastreabilidade das regras

| Regra | Critérios |
|---|---|
| R01 | F02-AC01 |
| R02 | F02-AC02, F04-AC04, F05-AC02, X02, X04, X06, X14, X15 |
| R03 | F02-AC05, F03-AC05, F07-AC02, X02, X10 |
| R04 | F02-AC03 |
| R05 | F03-AC01, F05-AC02, F07-AC01, F08-AC03, X02, X05, X07, X11, X17 |
| R06 | F03-AC01, F04-AC01, F05-AC03, X03 |
| R07 | F03-AC04, F04-AC03, F05-AC03, X05, X07 |
| R08 | F03-AC03, F04-AC01, X05, X07 |
| R09 | F03-AC05, F04-AC01, F04-AC02, X03 |
| R10 | F06-AC01, F06-AC02, X08, X09, X16 |
| R11 | F08-AC01, F08-AC02, F08-AC03, X12–X16 |
| R12 | F07-AC01, F07-AC02, X10, X11, X17 |
| R13 | F01-AC06, F02-AC04, F06-AC03, F07-AC03, X01, X08 |

## 9. Fora de escopo

- Deploy e qualquer ambiente além do local.
- Gateway de pagamento real, e-mail e notificações.
- App mobile e qualidade visual.
- Cadastro de organizador pelo produto (só seed).
- Mais de um ingresso por compra, mapa de assentos, cancelamento/transferência de ingresso pelo participante.
- Atualização em tempo real (recarregar a página basta).
- Fuso horário configurável: o produto usa America/São_Paulo (`-03:00`).
- Excluir evento em rascunho, despublicar, recuperar senha, paginação.
