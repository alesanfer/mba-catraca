# Protocolo de avaliação independente

Quem implementou não avalia. Cada avaliação é feita por um **agente novo, de contexto vazio** (subagente sem histórico ou outra sessão), que recebe apenas: o caminho do repositório, o ID da feature e este protocolo.

## Passos do avaliador

1. Ler `AGENTS.md`, `docs/prd.md` (critérios da feature e cross-feature) e o `contract.md` da feature. **Não** ler conversas nem notas do implementador.
2. Registrar o commit avaliado: `git rev-parse --short HEAD` (a árvore deve estar limpa: `git status --porcelain` vazio).
3. Preparar o ambiente conforme os pré-requisitos do contrato (`npm run down`, `npm run up`). Quando houver avaliações simultâneas, usar projeto e porta próprios (`export COMPOSE_PROJECT_NAME=catraca-eval-fxx CATRACA_PORT=34xx`) e terminar com `docker compose down -v`.
4. Exercitar **cada item** do contrato por comando ou efeito observável (curl, `docker compose exec db psql`, `npm run gates`). Não aceitar "o teste passa" como única evidência quando o item pede efeito observável.
5. Escrever um relatório **novo** em `docs/features/Fxx-*/evaluations/AAAA-MM-DD-HHMM-<commit>.md` com o formato abaixo. Nunca editar relatório existente.
6. Veredito final: **APROVADO** só se todos os itens passarem; caso contrário **REPROVADO** com a lista do que falhou.
7. Commitar só o relatório: `git add <relatório> && git commit -m "eval(Fxx): <veredito> @ <commit>"`.

## Formato do relatório

~~~markdown
# Avaliação Fxx — <APROVADO|REPROVADO>

- Data: <ISO 8601 com fuso>
- Commit avaliado: <hash curto> (branch <nome>)
- Ferramenta: <ex.: Claude Code (subagente general-purpose, contexto vazio)>
- Modelo: <ex.: claude-opus-5-5>
- Contrato: docs/features/Fxx-*/contract.md

## Itens

| Item | Veredito | Evidência |
|---|---|---|
| Cxx-1 | PASSOU/FALHOU | resumo; detalhe abaixo |

## Evidências

### Cxx-1
```
$ comando
saída relevante
```

## Itens reprovados e observações
~~~
