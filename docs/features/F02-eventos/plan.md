# F02 — Plano

1. Migração `002_events.sql` (tabela `events`, índices por organizador e por status).
2. `src/events/format.ts`: dinheiro e datas (parse e formatação, fuso -03:00).
3. `src/events/repo.ts`: CRUD, `listOnSale`, `listByOrganizer`, `getEventForUpdate`; validação `validateEventInput`.
4. `src/events/occupancy.ts`: ponto de extensão de vagas ocupadas (padrão 0).
5. `src/events/management.ts`: `loadOwnEvent`, registro de seções e `renderManagementPage` com seções de edição e publicação.
6. `src/events/routes.ts`: área do organizador e vitrine; remover placeholders de F01 em `app.ts`.
7. Testes `test/f02.events.test.ts` cobrindo F02-AC01..AC05 e o 404 de posse.
8. Gates verdes; commit; avaliação independente.
