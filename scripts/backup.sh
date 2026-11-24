#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."
umask 077
src=$(node --env-file-if-exists=.env -p 'process.env.CHARLY_DATA_DIR || require("path").resolve("data")')
dest=$(mktemp -d "$HOME/charly-backup-XXXXXXXX")
for name in library videos; do
 test -f "$src/$name.sqlite"
 sqlite3 "$src/$name.sqlite" ".backup '$dest/$name.sqlite'"
 test "$(sqlite3 "$dest/$name.sqlite" 'PRAGMA integrity_check;')" = ok
done
for f in .env; do [[ ! -f "$f" ]] || cp -- "$f" "$dest/"; done
[[ ! -f "$src/operator.hash" ]] || cp -- "$src/operator.hash" "$dest/"
echo "Sauvegarde privée : $dest"
