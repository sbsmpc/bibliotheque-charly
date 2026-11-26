#!/usr/bin/env bash
# Met à jour une installation existante de Bibliothèque Charly avec la version contenue dans ce dossier.
# Aucune donnée n'est supprimée ; l'ancienne version et une sauvegarde vérifiée sont conservées.
#   ./METTRE_A_JOUR_SANS_EFFACER.sh --simulation <installation>     voir ce qui serait fait
#   ./METTRE_A_JOUR_SANS_EFFACER.sh <installation>                  mettre à jour (Charly arrêté)
#   ./METTRE_A_JOUR_SANS_EFFACER.sh --retour-arriere <installation> revenir à la version précédente
set -euo pipefail
cd "$(dirname "$0")"
command -v node >/dev/null 2>&1 || { echo "Node.js est introuvable : lancez d'abord ./DIAGNOSTIC.sh"; exit 1; }
exec node --disable-warning=ExperimentalWarning scripts/update.js "$@"
