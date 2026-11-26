#!/usr/bin/env bash
# Conservé pour compatibilité : remplacé par SAUVEGARDER.sh (sauvegarde cohérente avec manifeste).
set -euo pipefail
cd "$(dirname "$0")/.."
# Fichier .env historique : chargé seulement s'il existe (pas de message « .env not found »).
ENV_ARGS=(); [ -f .env ] && ENV_ARGS=(--env-file=.env)
exec node --disable-warning=ExperimentalWarning ${ENV_ARGS[@]+"${ENV_ARGS[@]}"} scripts/backup.js sauvegarder "$@"
