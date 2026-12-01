# F06 — Plano

1. `src/checkin/service.ts`: `checkIn` com a ordem de R10 e lock do ingresso.
2. `src/checkin/routes.ts`: seção da página de gestão + `POST /organizer/events/:id/checkin`.
3. Registrar em `src/app.ts`.
4. Testes `test/f06.checkin.test.ts` (helpers locais): cada mensagem da lista, ordem das regras (código de outro evento antes de cancelado; cancelado antes de não confirmado), check-in marca `checkedIn`, isolamento B × A, código em minúsculas, check-ins concorrentes do mesmo código liberam uma vez.
5. `npm run gates` verde; commits na branch `feat/F06-checkin`; PR para `main`.
