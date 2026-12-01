# F08 — Cancelamento de evento · Spec

**PRD:** [F08](../../prd.md#f08--cancelamento-de-evento) · **Wave:** W5 · **Consome:** F02 (`getEventForUpdate`, `registerManagementSection`, `loadOwnEvent`, bloqueio de edição de cancelado), F03 (`applyGatewayResponse` só altera `pending`), F04 (vitrine/página do evento só `published`), F05 (`listOnSale`, `event_not_available`), F06 (regra 2 de R10), F07 (painel) · **Regras:** R05, R11, R12

## Decisões técnicas

- `cancelEvent(eventId, organizerId)` em `src/cancellation/service.ts`, **uma transação**:
  1. `SELECT … FOR UPDATE` no evento (mesma trava da compra → nenhuma compra entra depois do cancelamento);
  2. não é do organizador → `not_found`; `status ≠ published` → `not_published` (rascunho não cancela; cancelado não cancela de novo);
  3. `UPDATE events SET status = 'cancelled', cancelled_at = now()`;
  4. `UPDATE tickets SET status = CASE status WHEN 'confirmed' THEN 'refunded' WHEN 'pending' THEN 'cancelled' END WHERE event_id = $1 AND status IN ('confirmed','pending')`.
- **≤ 10 s (R11):** a transição é síncrona — quando a resposta HTTP do cancelamento chega, os ingressos já mudaram.
- **Resposta tardia do gateway:** `applyGatewayResponse` usa `WHERE status = 'pending'`; depois do commit do cancelamento nenhum ingresso do evento está pendente, então a resposta é descartada. Corrida com o despachante: o `UPDATE` de ingresso trava a linha; se o gateway confirmar antes, o cancelamento encontra `confirmed` e estorna; se o cancelamento vier antes, o gateway encontra `cancelled` e não muda nada.
- **Irreversível:** não existe rota para descancelar; F02 recusa editar/publicar cancelado; a seção de edição mostra "Evento cancelado não pode ser editado." sem formulário.
- UI: seção `cancel` (order 70): para `published`, botão "Cancelar evento" com `onsubmit=confirm()`; para `cancelled`, aviso "Evento cancelado" com data. `POST /organizer/events/:id/cancel` → 302 para a gestão com "Evento cancelado. Ingressos confirmados foram estornados e pendentes cancelados."

## Interfaces providas

```ts
cancelEvent(eventId, organizerId): Promise<{ ok: true; refunded: number; cancelled: number } | { ok: false; error: 'not_found' | 'not_published' }>
```
