# Catraca — MVP construído em modo agente

Venda de ingressos para eventos pequenos (shows em bar, workshops, meetups), construída a partir do [brief](docs/brief.md) com SDD: PRD → spec, plano e contrato por feature → implementação por agentes (uma wave em paralelo) → avaliação por um agente independente.

## Como rodar

**Pré-requisitos:** Linux ou macOS, Docker (Compose v2), Git e Node.js LTS. Mais nada: banco, app e testes rodam em containers.

| Ação | Comando |
|---|---|
| Subir tudo (migrações e seed incluídas) | `npm run up` |
| Derrubar tudo que a subida iniciou | `npm run down` |
| Gates: typecheck e testes automatizados | `npm run gates` |
| Rodar a seed de novo (idempotente) | `npm run seed` |
| Fluxo do avaliador automatizado, passos 2–16 (~2 min) | `npm run flow` (com o produto no ar) |

O modo padrão usa o **gateway simulado** (`GATEWAY_MODE=simulated`, tempos reais da tabela do brief). Nenhuma chave de pagamento é necessária.

`npm run down` remove containers e rede. Os dados ficam no volume `catraca_dbdata`; para apagá-los, use `docker compose down -v`.

## Endereços

| | URL |
|---|---|
| Produto (`$WEB`) | <http://localhost:3333> |
| API de parceiros (`$API`) | <http://localhost:3333>, com rotas em `/api/partner/...` |

Para usar outra porta: `CATRACA_PORT=4000 npm run up`.

## Credenciais (seed)

| Papel | E-mail | Senha |
|---|---|---|
| Organizador A | `org.a@catraca.dev` | `catraca123` |
| Organizador B | `org.b@catraca.dev` | `catraca123` |
| Participante | `participante@catraca.dev` | `catraca123` |

**Chave de parceiro** (`$KEY`, cabeçalho `X-Api-Key`): `catraca-partner-key-2026`

```bash
curl -s -H "X-Api-Key: catraca-partner-key-2026" http://localhost:3333/api/partner/events
```

## Mapa dos artefatos

| Artefato | Caminho |
|---|---|
| Porta de entrada dos agentes | [AGENTS.md](AGENTS.md) (o [CLAUDE.md](CLAUDE.md) aponta para ele) |
| Brief da fundadora (enunciado) | [docs/brief.md](docs/brief.md) |
| PRD: features, provê/consome, grafo, waves, critérios, fora de escopo | [docs/prd.md](docs/prd.md) |
| Protocolo de avaliação independente | [docs/evaluation-protocol.md](docs/evaluation-protocol.md) |
| Estado do projeto (status e relatório mais recente por feature) | [docs/state.json](docs/state.json) |
| Fluxo do avaliador automatizado | [scripts/fluxo-avaliador.mjs](scripts/fluxo-avaliador.mjs) |

Cada pasta de feature tem `spec.md`, `plan.md`, `contract.md` e `evaluations/`, com os relatórios imutáveis do avaliador:

| Feature | Wave | Pasta |
|---|---|---|
| F01 — Fundação, harness e contas | W1 | [docs/features/F01-fundacao-contas/](docs/features/F01-fundacao-contas/) |
| F02 — Eventos do organizador e vitrine | W2 | [docs/features/F02-eventos/](docs/features/F02-eventos/) |
| F03 — Núcleo de compra e gateway simulado | W3 | [docs/features/F03-compra-gateway/](docs/features/F03-compra-gateway/) |
| F04 — Compra na vitrine e Meus ingressos | W4 | [docs/features/F04-vitrine-meus-ingressos/](docs/features/F04-vitrine-meus-ingressos/) |
| F05 — API de parceiros | W4 | [docs/features/F05-api-parceiros/](docs/features/F05-api-parceiros/) |
| F06 — Check-in | W4 | [docs/features/F06-checkin/](docs/features/F06-checkin/) |
| F07 — Painel do evento | W4 | [docs/features/F07-painel/](docs/features/F07-painel/) |
| F08 — Cancelamento de evento | W5 | [docs/features/F08-cancelamento/](docs/features/F08-cancelamento/) |

### PRs da wave paralela (W4)

F04, F05, F06 e F07 foram implementadas ao mesmo tempo por quatro agentes, cada uma na sua branch e worktree. Todas foram integradas à `main` por PR com merge commit, o que preserva os commits:

| Feature | PR | Branch |
|---|---|---|
| F07 — Painel | [#1](https://github.com/alesanfer/mba-catraca/pull/1) | `feat/F07-painel` |
| F06 — Check-in | [#2](https://github.com/alesanfer/mba-catraca/pull/2) | `feat/F06-checkin` |
| F04 — Vitrine e Meus ingressos | [#3](https://github.com/alesanfer/mba-catraca/pull/3) | `feat/F04-vitrine` |
| F05 — API de parceiros | [#4](https://github.com/alesanfer/mba-catraca/pull/4) | `feat/F05-api` |

- **Primeiro commit de cada PR:** 20:35:31 (F04 e F07), 20:35:33 (F06), 20:35:41 (F05).
- **Último commit de implementação:** 20:36:30 (F07), 20:36:56 (F06), 20:37:22 (F04), 20:37:47 (F05).

Todo primeiro commit é anterior ao último commit dos outros PRs. Os conflitos em `src/app.ts`, onde cada feature registra suas rotas, foram resolvidos integrando a `main` em cada branch antes do merge.

A W5 (F08, que integra todas as anteriores) entrou pelo PR [#5](https://github.com/alesanfer/mba-catraca/pull/5).

## Decisões

### Stack, e por quê

- **Node.js 22 + TypeScript + Fastify:** a máquina do avaliador só garante Node e Docker. Fastify é leve e o `inject()` testa as rotas HTTP sem abrir porta.
- **HTML renderizado no servidor**, com template strings escapadas e sem SPA nem build de front. Nenhum critério avalia design, e "recarregar a página" basta.
- **PostgreSQL 17:** o lock de linha (`SELECT … FOR UPDATE`) resolve a concorrência de R07 de forma simples e verificável.
- **Vitest:** testes de integração contra um Postgres real e efêmero (`compose.gates.yaml`).
- **Docker Compose:** `npm run up` sobe tudo num clone limpo, e o app aplica migrações e seed no boot (`--wait` só retorna quando ele está saudável). O banco não expõe porta no host.

### Como R07 é garantida sob concorrência

A compra (`src/tickets/purchase.ts`) roda numa única transação:

1. trava a linha do evento com `SELECT … FROM events WHERE id = $1 FOR UPDATE`;
2. conta as vagas ocupadas (`pending` + `confirmed`) dentro do lock;
3. insere o ingresso `pending` e registra a cobrança no gateway;
4. faz o commit.

Compras simultâneas do mesmo evento ficam enfileiradas no lock. Cada uma enxerga os ingressos commitados pelas anteriores, então não existe janela entre "contar" e "inserir". A mesma trava protege a mudança de lotação (R03) e o cancelamento (R11). Assim, nenhuma compra entra depois de um cancelamento, e a lotação nunca fica abaixo das vagas ocupadas.

**Como foi provado:**

- testes com 10 rodadas de 30 compras simultâneas em eventos novos de lotação 5 (`test/f03.purchase.test.ts`);
- rajada **HTTP real** com 30 `fetch` simultâneos em 5 eventos novos (`test/f05.partner.test.ts`);
- corrida entre cancelamento e compras (`test/f08.cancellation.test.ts`);
- o passo 15 do brief (`xargs -P 30`), repetido pelos avaliadores em vários eventos novos, e pelo `npm run flow` em E4 e E5. Todas as rodadas deram exatamente 5×`202` e 25×`409`.

### Como a resposta assíncrona do gateway foi implementada

- A compra **não espera** o gateway. Na mesma transação, grava `gateway_charges(ticket_id, outcome, respond_at)` com a decisão do gateway simulado e o instante em que a resposta "chega":
  - final `0001` aprova e `0002` recusa, em 2–4,5 s;
  - final `0003` aprova e `0004` recusa, em 30–38 s;
  - qualquer outro final recusa, em 2–4,5 s.
- Um **despachante** (`startGatewayDispatcher`, a cada 200 ms) entrega as respostas vencidas com `FOR UPDATE SKIP LOCKED`. Cada entrega chama `applyGatewayResponse`, que faz `UPDATE tickets … WHERE id = $1 AND status = 'pending'`.
- Por isso, uma resposta que chegue depois do cancelamento não muda nada (R11): o cancelamento já trocou `pending` por `cancelled` e `confirmed` por `refunded` na mesma transação, de forma síncrona, bem abaixo dos 10 s.
- O estado fica no banco, então reiniciar o app não perde respostas pendentes.
- `GATEWAY_DELAY_SCALE` acelera os atrasos **só nos testes** (0,01). O modo padrão, que é o do avaliador, usa escala 1.

### Como a avaliação foi isolada do implementador

- Cada feature foi avaliada por um **subagente novo do Claude Code, de contexto vazio**, diferente do agente que a implementou. Ele recebia só o caminho de uma worktree dedicada, o ID da feature e o [protocolo](docs/evaluation-protocol.md), sem nenhuma nota ou conversa do implementador.
- O avaliador exercitava cada item do contrato no ambiente real (curl, psql, gates), escrevia um relatório **novo** e commitava apenas esse relatório. Os relatórios nunca são editados depois do commit; uma correção geraria um relatório novo.
- As avaliações da W4 rodaram em paralelo, com projeto Compose e porta próprios (`COMPOSE_PROJECT_NAME`, `CATRACA_PORT`).
- O implementador (sessão principal) nunca escreveu relatório.
- Depois do último merge, o **Fluxo do avaliador** completo foi executado contra a `main`, a partir de um clone limpo (`npm run up`, `npm run flow`, `npm run gates`, `npm run down`, `npm run up`).

## Regras de entrega

- Um projeto por repositório: este repositório contém apenas a Catraca.
- Tudo está na branch `main`. Os PRs da wave paralela continuam visíveis no GitHub ([#1](https://github.com/alesanfer/mba-catraca/pull/1)–[#4](https://github.com/alesanfer/mba-catraca/pull/4)), mesmo que as branches sejam apagadas depois do merge.
