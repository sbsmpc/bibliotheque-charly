#!/usr/bin/env bash
# Essai de cette version sur une COPIE de vos vraies données, sur un autre port (3031 par défaut).
# Votre installation habituelle n'est ni arrêtée ni modifiée. Voir docs/ESSAI.md.
set -euo pipefail
cd "$(dirname "$0")"
exec node --disable-warning=ExperimentalWarning scripts/essai.js "$@"
