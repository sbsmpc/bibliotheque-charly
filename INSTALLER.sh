#!/usr/bin/env bash
# Installation guidée de Bibliothèque Charly.
#   ./INSTALLER.sh                 questions pas à pas
#   ./INSTALLER.sh --simulation    affiche ce qui serait fait, sans rien modifier
#   ./INSTALLER.sh --non-interactif --reponses reponses.json --mot-de-passe-stdin < secret
# Aucun droit administrateur (root) n'est nécessaire.
set -euo pipefail
cd "$(dirname "$0")"
umask 077
if ! command -v node >/dev/null 2>&1; then
  echo "Node.js n'est pas installé."
  echo "Que faire : installez Node.js 22 (LTS), puis relancez ./INSTALLER.sh :"
  echo "  Fedora        : sudo dnf install nodejs22 (ou nodejs)"
  echo "  Debian/Ubuntu : voir https://nodejs.org (paquets « nodesource ») ou « sudo apt install nodejs npm » si la version est 22"
  exit 1
fi
major=$(node -p 'process.versions.node.split(".")[0]')
minor=$(node -p 'process.versions.node.split(".")[1]')
if [[ "$major" != 22 || "$minor" -lt 13 ]]; then
  echo "Node.js $(node -v) est installé ; Charly demande Node.js 22.13 ou plus récent dans la série 22."
  echo "Que faire : installez Node.js 22 (LTS) puis relancez. ./DIAGNOSTIC.sh donne le détail."
  exit 1
fi
exec node --disable-warning=ExperimentalWarning scripts/install.js "$@"
