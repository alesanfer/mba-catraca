# F05 — Plano

1. `src/partner/routes.ts`: hook de chave, handler de erro, três rotas.
2. Registrar em `src/app.ts` com `prefix: '/api/partner'`.
3. Testes `test/f05.partner.test.ts` (helpers locais): 401 nas três rotas (sem e com chave errada), formato da listagem, rascunho fora, 422/404/409 na ordem, 202, consulta, 404 de ingresso, recusa libera vaga, e **rajada HTTP real** (app escutando em porta efêmera, 30 `fetch` simultâneos, várias rodadas → 5×202 e 25×409).
4. `npm run gates` verde; commits na branch `feat/F05-api`; PR para `main`.
