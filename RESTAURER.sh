#!/usr/bin/env bash
# Restauration d'une sauvegarde : ./RESTAURER.sh <sauvegarde> --vers <dossier neuf> | --installation
set -euo pipefail
cd "$(dirname "$0")"
command -v node >/dev/null 2>&1 || { echo "Node.js est introuvable : lancez d'abord ./DIAGNOSTIC.sh"; exit 1; }
# Fichier .env historique : chargé seulement s'il existe (pas de message « .env not found »).
ENV_ARGS=(); [ -f .env ] && ENV_ARGS=(--env-file=.env)
exec node --disable-warning=ExperimentalWarning ${ENV_ARGS[@]+"${ENV_ARGS[@]}"} scripts/backup.js restaurer "$@"
