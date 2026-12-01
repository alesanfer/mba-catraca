# F02 — Eventos do organizador e vitrine · Spec

**PRD:** [F02](../../prd.md#f02--eventos-do-organizador-e-vitrine) · **Wave:** W2 · **Consome:** F01 (sessão, `requireOrganizer`, layout) · **Regras:** R01, R02, R03, R04, R13

## Decisões técnicas

| Tema | Decisão |
|---|---|
| Modelo | Tabela `events` (migração `002_events.sql`); `status ∈ {draft, published, cancelled}` com `CHECK`; `capacity ≥ 1`, `price_cents > 0` também no banco. |
| Preço | Guardado em centavos (`price_cents`). Formulário aceita `100`, `100,00` ou `100.00`. Exibição `R$ 1.234,56` com espaço normal. |
| Data/hora | Formulário `datetime-local` interpretado em America/São_Paulo (`-03:00`, sem horário de verão desde 2019). Guardado como `timestamptz`. Validação `starts_at > now()` ao criar **e** ao editar (R01). |
| Publicação | `draft → published` (botão "Publicar"). Só `draft` publica. `cancelled` é escrito por F08, mas F02 já recusa editar/publicar evento cancelado. |
| Posse (R13) | `loadOwnEvent(req, reply)`: busca `WHERE id = $1 AND organizer_id = $2`. Evento inexistente **ou** de outro organizador → 404 com página genérica "Evento não encontrado" (não revela nome nem números). |
| Lotação × ocupadas (R03) | `updateEvent` roda em `withTx` com `SELECT … FOR UPDATE` no evento e chama `occupiedSeats(client, eventId)`. F02 define o ponto de extensão `registerOccupancyProvider`; o padrão retorna 0 até F03 registrar o provedor real. |
| Página de gestão (R04) | `GET /organizer/events/:id`. Composta por **seções registradas** (`registerManagementSection({ id, order, render })`) — F06, F07 e F08 acrescentam seções sem editar o arquivo da página, o que reduz conflito na wave paralela. |
| Vitrine | `GET /` lista `listOnSale()` = eventos `published` (não cancelados), por data. Link para `/events/:id` (página do evento é de F04). |

## Interfaces providas

```ts
// src/events/repo.ts  (P-F02-EVENT, P-F02-ONSALE)
type EventStatus = 'draft' | 'published' | 'cancelled';
interface EventRow { id; organizerId; name; venue; startsAt: Date; capacity: number; priceCents: number; status: EventStatus; ... }
getEvent(db, id): Promise<EventRow | null>
getEventForUpdate(client, id): Promise<EventRow | null>     // SELECT … FOR UPDATE
listOnSale(db): Promise<EventRow[]>                          // status = 'published'
listByOrganizer(db, organizerId): Promise<EventRow[]>
// src/events/occupancy.ts
registerOccupancyProvider(fn: (db, eventId) => Promise<number>): void
occupiedSeats(db, eventId): Promise<number>
// src/events/management.ts  (P-F02-MGMT)
loadOwnEvent(req, reply): Promise<EventRow | null>           // já respondeu 404 quando null
registerManagementSection({ id, order, render(ctx) }): void   // ctx = { req, event, flash }
renderManagementPage(req, reply, event, flash?): FastifyReply // flash = { section, html }
// src/events/format.ts
formatBRL(cents), formatDateTime(date), toIsoWithOffset(date), toDatetimeLocal(date), parseReais(str), parseLocalDateTime(str)
```

## Rotas

| Método | Rota | Guarda | Efeito |
|---|---|---|---|
| GET | `/` | — | vitrine |
| GET | `/organizer` | organizador | lista só os próprios eventos |
| GET/POST | `/organizer/events/new`, `/organizer/events` | organizador | cria rascunho → redireciona para a gestão |
| GET | `/organizer/events/:id` | organizador + posse | página de gestão |
| POST | `/organizer/events/:id/edit` | organizador + posse | edita (R01, R03) |
| POST | `/organizer/events/:id/publish` | organizador + posse | publica rascunho (R02) |

## Mensagens

- `A data de início precisa estar no futuro.`
- `A lotação não pode ser menor que as vagas ocupadas (N).`
- `Evento cancelado não pode ser editado.` / `Só eventos em rascunho podem ser publicados.`
- Sucesso: `Evento criado como rascunho.`, `Evento atualizado.`, `Evento publicado.`
