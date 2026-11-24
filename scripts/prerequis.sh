#!/usr/bin/env bash
set -euo pipefail
missing=0
for c in node npm python3 sqlite3; do
 if command -v "$c" >/dev/null; then printf 'OK %s\n' "$c"; else echo "Absent : $c"; missing=1; fi
done
if command -v node >/dev/null && [[ $(node -p 'process.versions.node.split(".")[0]') != 22 ]]; then echo 'Node.js 22 requis'; missing=1; fi
for c in make g++ systemctl calibre; do command -v "$c" >/dev/null || echo "Facultatif / selon usage : $c"; done
exit "$missing"
