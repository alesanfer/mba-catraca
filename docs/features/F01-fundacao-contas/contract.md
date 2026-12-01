# F01 — Contrato de avaliação

## Pré-requisitos de ambiente

- Linux/macOS com Docker (Compose v2+), Git e Node.js LTS; porta 3333 livre (ou defina `CATRACA_PORT`).
- Na raiz do repositório: `npm run down` antes de começar (estado limpo).
- `$WEB=http://localhost:3333`.

## Itens verificáveis

| Item | Como verificar | Esperado |
|---|---|---|
| C01-1 | `npm run up` em clone limpo (`git clone` numa pasta vazia) | termina com código 0; `curl -s -o /dev/null -w '%{http_code}' $WEB/` → `200` |
| C01-2 | `curl -s $WEB/health` | `{"ok":true}` |
| C01-3 | `npm run down`; depois `docker ps --filter label=com.docker.compose.project=catraca -q` e `curl -s -m 2 $WEB/` | nenhum container; curl falha (conexão recusada) |
| C01-4 | `npm run up` de novo, depois `npm run seed` duas vezes | ambos com código 0; `docker compose exec db psql -U catraca -tAc "select count(*) from users where email in ('org.a@catraca.dev','org.b@catraca.dev','participante@catraca.dev')"` → `3` |
| C01-5 | Login (POST `/login`) com cada credencial da seed no README | 302; organizador → `Location: /organizer`; participante → `Location: /` |
| C01-6 | POST `/signup` com nome, e-mail novo e senha; depois GET `/` com o cookie | 302 e página mostra o nome do usuário; POST `/logout` → nome some |
| C01-7 | POST `/signup` com e-mail já existente | 200 com mensagem "E-mail já cadastrado" e nenhum usuário novo |
| C01-8 | GET `/organizer` sem cookie | 302 para `/login?next=%2Forganizer` |
| C01-9 | GET `/organizer` com cookie do participante | 403 |
| C01-10 | `npm run gates` | código 0; saída do Vitest com testes de F01 passando |
| C01-11 | `grep -n GATEWAY compose.yaml` e ausência de variáveis de chave de pagamento | `GATEWAY_MODE: simulated`; nenhuma chave exigida |
| C01-12 | `AGENTS.md` na raiz contém os comandos up/down/gates e o mapa; `CLAUDE.md` aponta para `AGENTS.md` | presente |

## Mapeamento critério → itens

| Critério PRD | Itens |
|---|---|
| F01-AC01 | C01-1, C01-2 |
| F01-AC02 | C01-3, C01-4 |
| F01-AC03 | C01-10 |
| F01-AC04 | C01-4, C01-5 |
| F01-AC05 | C01-6, C01-7 |
| F01-AC06 | C01-8, C01-9 |
| F01-AC07 | C01-11, C01-12 |
