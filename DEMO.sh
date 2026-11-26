#!/usr/bin/env bash
# Démonstration isolée de Bibliothèque Charly : famille et livres fictifs, dossier temporaire,
# aucune donnée réelle lue ni modifiée. Nécessite les dépendances installées (./INSTALLER.sh ou npm ci).
set -euo pipefail
cd "$(dirname "$0")"
exec node --disable-warning=ExperimentalWarning scripts/demo.js "$@"
