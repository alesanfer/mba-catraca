#!/bin/sh
# Roda a seed de novo (idempotente) no app em execução.
set -e
cd "$(dirname "$0")/.."
docker compose exec -T app node dist/db/seed.js
