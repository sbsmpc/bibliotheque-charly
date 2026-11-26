#!/usr/bin/env bash
# Conservé pour compatibilité : remplacé par SAUVEGARDER.sh (sauvegarde cohérente avec manifeste).
set -euo pipefail
cd "$(dirname "$0")/.."
exec node --env-file-if-exists=.env scripts/backup.js sauvegarder "$@"
