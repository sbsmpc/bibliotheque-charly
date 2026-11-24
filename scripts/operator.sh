#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."
read -rsp 'Mot de passe opérateur (12 caractères minimum) : ' pw; echo
read -rsp 'Confirmer : ' confirmation; echo
[[ "$pw" == "$confirmation" ]] || { echo 'Mots de passe différents'; exit 1; }
printf '%s' "$pw" | node --env-file-if-exists=.env scripts/operator.js
unset pw confirmation
