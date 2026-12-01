# F07 — Painel do evento · Spec

**PRD:** [F07](../../prd.md#f07--painel-do-evento) · **Wave:** W4 (paralela) · **Consome:** F02 (`registerManagementSection`, `loadOwnEvent` via página de gestão), F03 (tabela `tickets` com `price_cents` gravado na compra, `availableSeats`) · **Regras:** R03, R05, R12, R13

## Decisões técnicas

- `getDashboard(db, event)` em `src/dashboard/service.ts`, uma única consulta agregada sobre `tickets` do evento (todos os canais):

| Campo | SQL |
|---|---|
| Confirmados | `count(*) FILTER (WHERE status = 'confirmed')` (inclui os com check-in) |
| Pendentes | `count(*) FILTER (WHERE status = 'pending')` |
| Check-ins | `count(*) FILTER (WHERE status = 'confirmed' AND checked_in)` |
| Vagas disponíveis | `availableSeats(event)` de F03 (R05; 0 se cancelado) |
| Receita | `sum(price_cents) FILTER (WHERE status = 'confirmed')` — preço gravado no ingresso (R03) |
| Estornados | `count(*) FILTER (WHERE status = 'refunded')` |

- UI: seção `dashboard` (order 20) da página de gestão — só existe dentro de `/organizer/events/:id`, que já aplica `requireOrganizer` + posse (R13). Tabela com rótulos exatos e `data-testid` por campo: `dash-confirmed`, `dash-pending`, `dash-checkins`, `dash-available`, `dash-revenue`, `dash-refunded`. Receita formatada `R$ 350,00` (`formatBRL`).
- Registro: `src/dashboard/section.ts` registra a seção; `src/app.ts` importa o módulo.

## Interfaces providas

```ts
getDashboard(db, event): Promise<{ confirmed; pending; checkins; available; revenueCents; refunded }>
```
