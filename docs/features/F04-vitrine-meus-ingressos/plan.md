# F04 — Plano

1. `src/storefront/routes.ts`: página do evento, compra, "Meus ingressos".
2. Registrar `storefrontRoutes` em `src/app.ts`.
3. Testes `test/f04.storefront.test.ts` (helpers locais no próprio arquivo, para não conflitar com a wave): compra pendente → confirmada (escala de teste), Meus ingressos só do dono, esgotado na página e na tentativa, visitante/organizador sem formulário, rascunho 404, cartão inválido, X05 (compra pendente do canal parceiro esgota a vitrine).
4. `npm run gates` verde; commits na branch `feat/F04-vitrine`; PR para `main`.
