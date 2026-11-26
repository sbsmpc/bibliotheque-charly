#!/usr/bin/env bash
# Désinstalle Bibliothèque Charly : programme, service et lanceur.
# Vos données, sauvegardes et réglages sont toujours conservés.
#   ./DESINSTALLER.sh --simulation    voir ce qui serait retiré
#   ./DESINSTALLER.sh                 désinstaller (confirmation demandée)
set -euo pipefail
cd "$(dirname "$0")"
command -v node >/dev/null 2>&1 || { echo "Node.js est introuvable : supprimez simplement le dossier du programme, vos données sont ailleurs (voir docs/DESINSTALLATION.md)."; exit 1; }
exec node --env-file-if-exists=.env scripts/uninstall.js "$@"
