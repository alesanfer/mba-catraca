# F03 — Plano

1. Migração `003_tickets.sql` (`tickets`, `gateway_charges`, índices).
2. `src/tickets/repo.ts`: tipos, colunas, leituras, rótulos de status.
3. `src/tickets/seats.ts`: `countOccupied`, `availableSeats`, `availableSeatsMap`; registrar provedor de ocupação de F02.
4. `src/tickets/gateway.ts`: decisão simulada, cobrança, `applyGatewayResponse`, despachante.
5. `src/tickets/purchase.ts`: compra atômica com `FOR UPDATE`.
6. Ligar o despachante em `src/jobs.ts`; `test/helpers.ts` liga os jobs no app de teste.
7. Testes `test/f03.purchase.test.ts`: tabela do gateway, pendente ocupa vaga, recusa libera, preço gravado, códigos únicos, rajada 10×30, X02 (lotação × ocupadas reais), resposta tardia ignorada.
8. Gates; commit; avaliação independente.
