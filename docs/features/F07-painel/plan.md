# F07 — Plano

1. `src/dashboard/service.ts`: `getDashboard`.
2. `src/dashboard/section.ts`: seção do painel na página de gestão.
3. Importar a seção em `src/app.ts`.
4. Testes `test/f07.dashboard.test.ts` (helpers locais): cenário do passo 9 do brief (2 × R$ 100 + preço → R$ 150 + 1 compra = R$ 350,00), pendentes, recusados fora de tudo, check-in (via SQL, F06 é paralela), estornados (via SQL, F08 é posterior), vagas 0 em cancelado, só o dono vê.
5. `npm run gates` verde; commits na branch `feat/F07-painel`; PR para `main`.
