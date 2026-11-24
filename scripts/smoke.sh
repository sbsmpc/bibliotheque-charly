#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."
tmp=$(mktemp -d)
trap 'rm -rf -- "$tmp"' EXIT
export CHARLY_DATA_DIR="$tmp/data" CALIBRE_ROOT="$tmp/calibre" VIDEO_ROOT="$tmp/videos" EXPORT_ROOT="$tmp/exports" CHARLY_ADMIN=Admin CHARLY_PROFILES=Admin CHARLY_CHILDREN=''
node server.js --init-db
for db in library videos; do
 test -s "$CHARLY_DATA_DIR/$db.sqlite"
 test "$(sqlite3 "$CHARLY_DATA_DIR/$db.sqlite" 'PRAGMA integrity_check;')" = ok
done
node server.js --init-db
