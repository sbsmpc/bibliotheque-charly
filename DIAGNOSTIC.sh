#!/usr/bin/env bash
# Diagnostic de Bibliothèque Charly : vérifie l'installation sans rien modifier.
#   ./DIAGNOSTIC.sh            rapport lisible
#   ./DIAGNOSTIC.sh --json     rapport au format JSON
set -euo pipefail
cd "$(dirname "$0")"
if ! command -v node >/dev/null 2>&1; then
  echo "✗ Node.js est introuvable."
  echo "    Que faire : installez Node.js 22 (version LTS) avec le gestionnaire de paquets de votre système, puis relancez ce diagnostic."
  exit 1
fi
# Fichier .env historique : chargé seulement s'il existe (pas de message « .env not found »).
ENV_ARGS=(); [ -f .env ] && ENV_ARGS=(--env-file=.env)
exec node --disable-warning=ExperimentalWarning ${ENV_ARGS[@]+"${ENV_ARGS[@]}"} scripts/doctor.js "$@"
