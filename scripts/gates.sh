#!/bin/sh
# Gates: typecheck + testes automatizados contra um Postgres efêmero, tudo em container.
cd "$(dirname "$0")/.."
docker compose -f compose.gates.yaml build tests || exit 1
docker compose -f compose.gates.yaml run --rm tests
status=$?
docker compose -f compose.gates.yaml down -v --remove-orphans >/dev/null 2>&1
if [ "$status" -eq 0 ]; then echo "GATES OK"; else echo "GATES FALHARAM ($status)"; fi
exit $status
