#!/usr/bin/env bash
# Démarrer, arrêter et suivre Bibliothèque Charly. ./CHARLY.sh sans argument affiche l'aide.
set -euo pipefail
cd "$(dirname "$0")"
command -v node >/dev/null 2>&1 || { echo "Node.js est introuvable : lancez ./DIAGNOSTIC.sh"; exit 1; }
exec node --env-file-if-exists=.env scripts/charly.js "$@"
