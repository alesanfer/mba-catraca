# F04 — Compra na vitrine e "Meus ingressos" · Spec

**PRD:** [F04](../../prd.md#f04--compra-na-vitrine-e-meus-ingressos) · **Wave:** W4 (paralela) · **Consome:** F01 (`requireParticipant`, `req.user`, layout), F02 (`getEvent`, vitrine `/` já lista e linka `/events/:id`), F03 (`purchaseTicket`, `availableSeats`, `listTicketsByUser`, `TICKET_STATUS_LABEL`) · **Regras:** R02, R06, R07, R09

## Decisões técnicas

- Código em `src/storefront/routes.ts`, registrado em `src/app.ts` (`app.register(storefrontRoutes)`).
- **Página do evento** `GET /events/:id`: só evento `published` (outro status ou inexistente → 404 "Evento não disponível"). Mostra nome, data, local, preço e "Vagas disponíveis: N".
  - `availableSeats = 0` → `<div class="msg err">Ingressos esgotados</div>` **no lugar** do formulário de compra (R07).
  - Visitante: link "Entre para comprar" → `/login?next=/events/:id`.
  - Organizador: aviso "Compras são feitas por contas de participante." (sem formulário).
  - Participante: formulário `POST /events/:id/purchase` com campo `cardNumber`.
- **Compra** `POST /events/:id/purchase` (`requireParticipant`): `purchaseTicket({ channel: 'web', userId, buyerEmail: user.email, cardNumber })`.
  - ok → `302 /my-tickets?bought=<código>`; a página mostra "Compra registrada. Status: pendente." (R06: responde sem esperar o gateway).
  - `sold_out` → 409 com a página do evento exibindo **Ingressos esgotados** (resposta à tentativa).
  - `invalid_card` → 422 "O número do cartão deve ter 16 dígitos." (nenhum ingresso criado).
  - `event_not_available` → 404 "Evento não disponível".
- **Meus ingressos** `GET /my-tickets` (`requireParticipant`): tabela Evento · Status · Código, só ingressos com `user_id` do participante, mais recentes primeiro. Status com o rótulo (`pendente`, `confirmado`, `recusado`, `cancelado`, `estornado`) e `data-testid="ticket-status"`; código com `data-testid="ticket-code"`. Atualização ao recarregar (fora de escopo tempo real).

## Interfaces providas

Rotas `GET /events/:id`, `POST /events/:id/purchase`, `GET /my-tickets`. Nenhuma função nova para outras features.
