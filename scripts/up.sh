#!/bin/sh
# Sobe banco + app, aplica migrações e seed (no boot do app) e espera ficar saudável.
set -e
cd "$(dirname "$0")/.."
docker compose up -d --build --wait
echo ""
echo "Catraca no ar: http://localhost:${CATRACA_PORT:-3333}  (API de parceiros: mesmo endereço, em /api/partner)"
