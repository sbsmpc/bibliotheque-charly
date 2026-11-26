#!/usr/bin/env bash
# Désinstalle Bibliothèque Charly : programme, service et lanceur.
# Vos données, sauvegardes et réglages sont toujours conservés.
#   ./DESINSTALLER.sh --simulation    voir ce qui serait retiré
#   ./DESINSTALLER.sh                 désinstaller (confirmation demandée)
set -euo pipefail
cd "$(dirname "$0")"
command -v node >/dev/null 2>&1 || { echo "Node.js est introuvable : supprimez simplement le dossier du programme, vos données sont ailleurs (voir docs/DESINSTALLATION.md)."; exit 1; }
# Fichier .env historique : chargé seulement s'il existe (pas de message « .env not found »).
ENV_ARGS=(); [ -f .env ] && ENV_ARGS=(--env-file=.env)
exec node --disable-warning=ExperimentalWarning ${ENV_ARGS[@]+"${ENV_ARGS[@]}"} scripts/uninstall.js "$@"
