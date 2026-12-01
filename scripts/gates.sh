#!/bin/sh
# Gates: typecheck + testes automatizados contra um Postgres efêmero, tudo em container.
# Cada execução usa um projeto compose próprio, então rodadas simultâneas (ex.: avaliador e implementador) não colidem.
cd "$(dirname "$0")/.."
project="catraca-gates-$$"
compose() { docker compose -p "$project" -f compose.gates.yaml "$@"; }
compose build tests || exit 1
compose run --rm tests
status=$?
compose down -v --remove-orphans >/dev/null 2>&1
if [ "$status" -eq 0 ]; then echo "GATES OK"; else echo "GATES FALHARAM ($status)"; fi
exit $status
