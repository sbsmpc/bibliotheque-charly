#!/usr/bin/env bash
# Sauvegarde vérifiée des données de Charly (les livres et vidéos originaux ne sont pas copiés).
set -euo pipefail
cd "$(dirname "$0")"
command -v node >/dev/null 2>&1 || { echo "Node.js est introuvable : lancez d'abord ./DIAGNOSTIC.sh"; exit 1; }
exec node --env-file-if-exists=.env scripts/backup.js sauvegarder "$@"
