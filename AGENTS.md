# AGENTS.md — porta de entrada dos agentes

Catraca: venda de ingressos para eventos pequenos. Leia este arquivo inteiro antes de mexer no código.

## Comandos (harness)

| Para | Comando | Observações |
|---|---|---|
| Subir tudo (banco + app + migrações + seed) | `npm run up` | `docker compose up -d --build --wait`. Produto em `http://localhost:3333` (`CATRACA_PORT` muda a porta). |
| Derrubar tudo que a subida iniciou | `npm run down` | Containers e rede. Dados ficam no volume (`docker compose down -v` apaga). |
| Gates (typecheck + testes automatizados) | `npm run gates` | Roda em container com Postgres efêmero (`compose.gates.yaml`). Precisa passar antes de qualquer PR/merge. |
| Rodar a seed de novo | `npm run seed` | Idempotente. |
| Logs do app | `npm run logs` | |
| Fluxo do avaliador (passos 2–16 do brief) | `npm run flow` | Com o produto no ar; ~2 min (cartões lentos). Rodar na `main` depois de cada merge. |

Ambientes paralelos (ex.: avaliadores simultâneos): exporte `COMPOSE_PROJECT_NAME=<nome>` e `CATRACA_PORT=<porta>` antes de `npm run up`/`docker compose …`; para derrubar e apagar o volume, `docker compose down -v` com as mesmas variáveis.

Pré-requisitos: Docker (Compose v2), Git e Node.js LTS. Nada roda fora de container além do `npm run`.

## Regras do projeto

1. **Spec antes de código.** Toda mudança pertence a uma feature `Fxx` do [PRD](docs/prd.md) e segue `spec.md` → `plan.md` → `contract.md` da pasta da feature.
2. **Regra de ouro do handoff:** uma feature só consome o que outra **provê** no PRD (interfaces listadas nas specs). Não dependa de detalhes internos de feature em andamento na mesma wave.
3. **Regras R01–R13** estão em [docs/brief.md](docs/brief.md). Mensagens da interface e o contrato da API de parceiros são **exatos** (texto, status HTTP, JSON) — não traduza nem reformule.
4. **Concorrência (R07):** toda escrita que depende de vagas (compra, mudança de lotação, cancelamento) trava a linha do evento com `SELECT … FOR UPDATE` dentro de `withTx`. Nunca conte vagas fora dessa transação para decidir uma escrita.
5. **Gateway:** resposta do gateway só altera ingresso `pending` (`UPDATE … WHERE status = 'pending'`). O modo padrão é `GATEWAY_MODE=simulated`; `GATEWAY_DELAY_SCALE` só é diferente de 1 nos testes.
6. **Banco:** cada feature acrescenta sua migração `src/db/migrations/NNN_*.sql`; nunca edite migração já commitada na `main`.
7. **Testes:** cada feature tem `test/fNN.*.test.ts` cobrindo seus critérios; `npm run gates` verde é obrigatório.
8. **Quem implementa não avalia.** A avaliação é feita por outro agente, com contexto vazio, seguindo [docs/evaluation-protocol.md](docs/evaluation-protocol.md). Relatórios em `evaluations/` são imutáveis depois de commitados: correção gera relatório **novo**.
9. **Estado:** ao concluir ou reavaliar uma feature, atualize [docs/state.json](docs/state.json) (status + caminho do relatório mais recente).
10. Commits em Conventional Commits com o ID da feature, ex.: `feat(F03): reserva atômica de vaga`.

## Mapa do código

| Caminho | Conteúdo |
|---|---|
| `src/main.ts` | boot: migra, semeia, inicia jobs e o servidor |
| `src/app.ts` | `buildApp()` — registra as rotas de cada feature |
| `src/jobs.ts` | jobs de fundo (despachante do gateway) |
| `src/db/` | pool, `withTx`, migrações, seed |
| `src/auth/` | F01: senhas, sessões, guardas, login/cadastro |
| `src/web/` | HTML seguro (`html`), layout |
| `src/events/` | F02: eventos, área do organizador, página de gestão, vitrine |
| `src/tickets/` | F03: compra atômica, vagas, gateway simulado |
| `src/storefront/` | F04: compra na vitrine e "Meus ingressos" |
| `src/partner/` | F05: API de parceiros |
| `src/checkin/` | F06: check-in |
| `src/dashboard/` | F07: painel |
| `src/cancellation/` | F08: cancelamento |
| `test/` | testes Vitest por feature (`helpers.ts` comum) |

## Mapa dos artefatos

| Artefato | Caminho |
|---|---|
| Brief da fundadora (enunciado) | [docs/brief.md](docs/brief.md) |
| PRD (features, provê/consome, grafo, waves, critérios) | [docs/prd.md](docs/prd.md) |
| Features (spec, plano, contrato, relatórios) | `docs/features/Fxx-*/` |
| Protocolo de avaliação | [docs/evaluation-protocol.md](docs/evaluation-protocol.md) |
| Estado do projeto | [docs/state.json](docs/state.json) |
| README (como rodar, credenciais, decisões) | [README.md](README.md) |
