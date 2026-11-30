#!/usr/bin/env bash
# Essai de l'archive hors ligne dans un conteneur SANS RÉSEAU (docker run --network none) :
# installation non interactive, démarrage, connexion de l'administrateur.
#   scripts/dev/essai-hors-ligne.sh <archive_hors-ligne.zip> <image docker>
# L'image doit déjà contenir Node.js 22, unzip, tar, gzip et un utilisateur « testeur ».
set -euo pipefail
zip=$(realpath "$1"); image=$2
work=$(mktemp -d); trap 'rm -rf "$work"' EXIT
cp "$zip" "$work/archive.zip"
chmod -R a+rwX "$work"
cat > "$work/essai.sh" <<'IN'
set -euo pipefail
cd ~
unzip -q /essai/archive.zip -d paquet
pkg=$(ls -d paquet/*/)
mkdir -p "Calibre Library" && : > "Calibre Library/metadata.db"
cat > reponses.json <<JSON
{ "installDir": "$HOME/charly", "dataDir": "$HOME/donnees", "backupDir": "$HOME/sauvegardes", "calibreRoot": "$HOME/Calibre Library",
  "videoRoot": null, "exportRoot": "$HOME/exports", "port": 3030, "adminName": "Admin", "start": true, "openBrowser": false }
JSON
# npm ne doit jamais servir : un registre injoignable le ferait échouer.
export npm_config_registry=http://127.0.0.1:9/ npm_config_offline=true
printf 'motdepasse-hors-ligne' | "$pkg/INSTALLER.sh" --non-interactif --reponses "$HOME/reponses.json" --mot-de-passe-stdin | tee sortie.txt
grep -q "composants fournis dans l'archive" sortie.txt
test ! -e charly/node_modules/.bin
node -e '
const base = "http://127.0.0.1:3030";
(async () => {
  const { accounts } = await (await fetch(base + "/auth/avatars")).json();
  const id = accounts.find(a => a.name === "Admin").id;
  const r = await fetch(base + "/auth/login", { method: "POST", redirect: "manual", headers: { Origin: base }, body: new URLSearchParams({ id, secret: "motdepasse-hors-ligne" }) });
  if (r.status !== 303) throw Error("connexion refusée " + r.status);
  const me = await (await fetch(base + "/api/auth/me", { headers: { Cookie: r.headers.get("set-cookie").split(";")[0] } })).json();
  if (me.role !== "admin") throw Error("rôle " + me.role);
  console.log("Hors ligne : installé, démarré, administrateur connecté.");
})().catch(e => { console.error(e); process.exit(1); });'
IN
docker run --rm --network none -v "$work:/essai" -u testeur "$image" bash /essai/essai.sh
