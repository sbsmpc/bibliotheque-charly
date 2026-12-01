#!/usr/bin/env bash
# Construit l'AppImage de Charly à partir de l'archive hors ligne (9.2).
#   scripts/appimage/construire.sh <archive _hors-ligne.zip> <runtime-x86_64> <dossier de sortie>
# - Node.js : celui qui exécute ce script (Node.js 22 officiel, linux-x64), copié avec sa licence.
# - Runtime AppImage (type2-runtime) : son empreinte doit être celle de runtime-x86_64.sha256.
# - Image squashfs (zstd), propriétaire root, dates fixées.
set -euo pipefail
zip=$(realpath "$1"); runtime=$(realpath "$2"); out=$(realpath -m "$3")
here=$(cd "$(dirname "$0")" && pwd)
[[ $(uname -m) == x86_64 ]] || { echo "AppImage x86_64 : à construire sur une machine x86_64." >&2; exit 1; }
[[ $(node -p 'process.versions.node.split(".")[0]') == 22 ]] || { echo "Node.js 22 requis." >&2; exit 1; }
expected=$(head -1 "$here/runtime-x86_64.sha256" | cut -d' ' -f1)
actual=$(sha256sum "$runtime" | cut -d' ' -f1)
if [[ "$expected" != "$actual" ]]; then
  echo "Empreinte du runtime AppImage : $actual" >&2
  echo "Attendue (scripts/appimage/runtime-x86_64.sha256) : $expected" >&2
  echo "Runtime inconnu : vérifiez la nouvelle version de type2-runtime, puis mettez à jour l'empreinte." >&2
  exit 1
fi
work=$(mktemp -d); trap 'rm -rf "$work"' EXIT
app="$work/AppDir"; lib="$app/usr/lib/charly"
mkdir -p "$app/usr/bin" "$app/usr/lib" "$app/usr/share/doc/node" "$work/x"
unzip -q "$zip" -d "$work/x"
mv "$work/x"/Bibliotheque_Charly_v* "$lib"
version=$(node -p "require('$lib/package.json').version")
# Composants : ceux de l'archive hors ligne, vérifiés et essayés avec ce Node.js.
node -e '
const r = require(process.argv[1] + "/offline-deps").install(process.argv[1]);
if (!r.ok) { console.error("Composants inutilisables : " + r.reason); process.exit(1); }' "$lib"
node_bin=$(command -v node); node_root=$(dirname "$(dirname "$(readlink -f "$node_bin")")")
cp "$(readlink -f "$node_bin")" "$app/usr/bin/node"
cp "$node_root/LICENSE" "$app/usr/share/doc/node/LICENSE"
cp "$here/AppRun" "$app/AppRun"; chmod 755 "$app/AppRun"
cp "$here/bibliotheque-charly.desktop" "$app/"
cp "$lib/public/charly-icon.svg" "$app/bibliotheque-charly.svg"
cp "$lib/public/charly-icon.svg" "$app/.DirIcon"
# Le programme est en lecture seule dans l'AppImage : rien n'y est écrit à l'exécution.
find "$app" -type d -exec chmod 755 {} + && find "$app" -type f -perm /111 -exec chmod 755 {} + && find "$app" -type f ! -perm /111 -exec chmod 644 {} +
mtime=$(stat -c %Y "$zip")
mksquashfs "$app" "$work/image.squashfs" -root-owned -noappend -comp zstd -quiet -no-progress -mkfs-time "$mtime" -all-time "$mtime" >/dev/null
mkdir -p "$out"
target="$out/Bibliotheque_Charly_v${version}_x86_64.AppImage"
cat "$runtime" "$work/image.squashfs" > "$target"
chmod 755 "$target"
(cd "$out" && sha256sum "$(basename "$target")" > "$(basename "$target").sha256")
echo "AppImage : $target ($(du -h "$target" | cut -f1)), Node.js $(node -v)"
cat "$target.sha256"
