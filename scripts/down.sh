#!/bin/sh
# Derruba tudo que o "up" iniciou (containers e rede). Dados do banco ficam no volume.
# Para apagar os dados também: docker compose down -v
set -e
cd "$(dirname "$0")/.."
docker compose down --remove-orphans
