# F01 — Plano

1. Esqueleto: `package.json` (scripts up/down/gates/seed), `tsconfig.json`, `.gitignore`, `.dockerignore`.
2. `Dockerfile` multi-stage (build com devDeps → runtime só com deps de produção) e `compose.yaml` (`db` + `app`, healthchecks).
3. `compose.gates.yaml` + `Dockerfile` target `test` para rodar typecheck e Vitest contra Postgres efêmero.
4. `src/db`: pool, `withTx`, runner de migrações, `001_accounts.sql`, `seed.ts`.
5. `src/auth`: hash de senha, sessões, guardas, rotas signup/login/logout.
6. `src/web`: escape HTML, layout com navegação por papel, home provisória.
7. `src/app.ts` (`buildApp`) e `src/main.ts` (migra, semeia, escuta).
8. Testes `test/f01.accounts.test.ts`: seed idempotente, cadastro, login/logout, e-mail duplicado, guardas.
9. `AGENTS.md`, `CLAUDE.md`, README inicial, `docs/state.json`.
10. Validar `npm run up` / `down` / `up` / `gates` e abrir avaliação independente.
