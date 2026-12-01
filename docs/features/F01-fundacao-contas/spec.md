# F01 — Fundação, harness e contas · Spec

**PRD:** [F01](../../prd.md#f01--fundação-harness-e-contas) · **Wave:** W1 · **Consome:** — · **Provê:** P-F01-AUTH, DB, harness, layout

## Decisões técnicas

| Tema | Decisão | Por quê |
|---|---|---|
| Runtime | Node 22 LTS em container, TypeScript compilado com `tsc` | Máquina do avaliador só garante Docker + Node. |
| HTTP | Fastify 5 + `@fastify/formbody` + `@fastify/cookie` | Leve, `inject()` permite testes HTTP sem porta. |
| UI | HTML renderizado no servidor por funções TS (`src/web/html.ts` com escape) | Nenhum critério avalia design; zero build de front. |
| Banco | PostgreSQL 17 (container `db`, sem porta exposta ao host) | Locks de linha (`SELECT … FOR UPDATE`) para R07. |
| Migrações | Arquivos `src/db/migrations/NNN_*.sql`, aplicados em ordem no boot e registrados em `schema_migrations` | Cada feature acrescenta seu arquivo sem conflitar. |
| Seed | `src/db/seed.ts`, roda no boot e por `npm run seed`; `INSERT … ON CONFLICT (email) DO UPDATE` | Idempotente. |
| Senhas | `crypto.scrypt` com salt aleatório (`scrypt$salt$hash`) | Sem dependência nativa. |
| Sessão | Tabela `sessions(id, user_id)`; cookie `sid` httpOnly, SameSite=Lax | Simples e revogável no logout. |
| Papéis | `users.role ∈ {organizer, participant}`; organizador só via seed | R13 e brief. |
| Gateway | `GATEWAY_MODE=simulated` é o padrão e o único modo implementado | Nenhuma chave real. |

## Interfaces providas (P-F01-AUTH)

```ts
// src/auth/guards.ts
requireOrganizer: preHandler   // visitante → 302 /login?next=…; participante → 403
requireParticipant: preHandler // visitante → 302 /login?next=…; organizador → 403
request.user?: { id: string; name: string; email: string; role: 'organizer'|'participant' }
// src/web/layout.ts
page(req, title, bodyHtml): string
// src/db/pool.ts
pool, withTx(fn)
```

## Rotas

| Método | Rota | Descrição |
|---|---|---|
| GET/POST | `/signup` | cadastro de participante (nome, e-mail, senha ≥ 6) |
| GET/POST | `/login` | login de qualquer papel; organizador → `/organizer`, participante → `/` |
| POST | `/logout` | apaga a sessão |
| GET | `/organizer` | área do organizador (stub em F01, preenchida por F02) |
| GET | `/health` | `{"ok":true}` para healthcheck |

## Harness

- `npm run up` → `scripts/up.sh`: `docker compose up -d --build --wait` (app só fica healthy após migrar e semear).
- `npm run down` → `docker compose down --remove-orphans` (volume do banco preservado; `down -v` apaga dados).
- `npm run gates` → `scripts/gates.sh`: projeto compose isolado `catraca-gates` com banco efêmero; roda `npm run typecheck && npm test` no container e derruba com `-v`.
- `npm run seed` → `docker compose exec app node dist/db/seed.js`.

## Modelo

```sql
users(id text pk, name text, email text unique, password_hash text, role text, created_at timestamptz)
sessions(id text pk, user_id text fk, created_at timestamptz)
```
