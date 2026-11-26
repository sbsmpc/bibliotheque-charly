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
exec node --env-file-if-exists=.env scripts/doctor.js "$@"
