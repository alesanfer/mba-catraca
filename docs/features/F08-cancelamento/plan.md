# F08 — Plano

1. `src/cancellation/service.ts`: `cancelEvent` transacional.
2. `src/cancellation/routes.ts`: seção da gestão + `POST /organizer/events/:id/cancel`; registrar em `src/app.ts`.
3. Testes `test/f08.cancellation.test.ts` — integração com todas as features: vitrine/página do evento (X14), API listagem/compra/consulta (X15), check-in "Evento cancelado" (X16), painel zerado com estornados (X17), edição/publicação bloqueadas (X12), pendente lento continua `cancelled` depois da resposta do gateway (X13), compra concorrente com cancelamento nunca cria ingresso após o cancelamento.
4. `npm run gates` verde; avaliação independente; depois, Fluxo do avaliador completo na `main` a partir de clone limpo.
