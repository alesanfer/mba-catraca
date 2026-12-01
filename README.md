# Catraca — MVP construído em modo agente

Venda de ingressos para eventos pequenos (shows em bar, workshops, meetups), construída a partir do [brief](docs/brief.md) com SDD: PRD → spec/plano/contrato por feature → implementação por agentes → avaliação independente.

## Como rodar

Pré-requisitos: Linux ou macOS, Docker (Compose v2), Git e Node.js LTS. Nada mais.

| Ação | Comando |
|---|---|
| Subir tudo (com seed) | `npm run up` |
| Derrubar tudo | `npm run down` |
| Gates (typecheck + testes) | `npm run gates` |
| Rodar a seed de novo (idempotente) | `npm run seed` |

O modo padrão usa o **gateway simulado** (`GATEWAY_MODE=simulated`); nenhuma chave de pagamento é necessária.

## Endereços

| | URL |
|---|---|
| Produto (`$WEB`) | http://localhost:3333 |
| API de parceiros (`$API`) | http://localhost:3333 (rotas em `/api/partner/...`) |

A porta pode ser trocada com `CATRACA_PORT=4000 npm run up`.

## Credenciais (seed)

| Papel | E-mail | Senha |
|---|---|---|
| Organizador A | `org.a@catraca.dev` | `catraca123` |
| Organizador B | `org.b@catraca.dev` | `catraca123` |
| Participante | `participante@catraca.dev` | `catraca123` |
| Chave de parceiro (`$KEY`, cabeçalho `X-Api-Key`) | `catraca-partner-key-2026` | |

## Mapa dos artefatos

| Artefato | Caminho |
|---|---|
| Porta de entrada dos agentes | [AGENTS.md](AGENTS.md) (o [CLAUDE.md](CLAUDE.md) aponta para ele) |
| PRD | [docs/prd.md](docs/prd.md) |
| Protocolo de avaliação | [docs/evaluation-protocol.md](docs/evaluation-protocol.md) |
| Estado do projeto | [docs/state.json](docs/state.json) |
| F01 — Fundação, harness e contas | [docs/features/F01-fundacao-contas/](docs/features/F01-fundacao-contas/) |

*(seções de decisões e PRs da wave paralela serão completadas ao longo da entrega)*
