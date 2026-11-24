#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."
while IFS= read -r -d '' f; do node --check "$f"; done < <(find . -path './node_modules' -prune -o -name '*.js' -print0)
while IFS= read -r -d '' f; do bash -n "$f"; done < <(find . -path './node_modules' -prune -o -name '*.sh' -print0)
python3 - <<'PY2'
import re, pathlib, subprocess
for f in pathlib.Path('public').glob('*.html'):
 for s in re.findall(r'<script\b[^>]*>(.*?)</script>',f.read_text(),re.S|re.I):
  if s.strip(): subprocess.run(['node','--check','-'],input=s,text=True,check=True)
PY2
