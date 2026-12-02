#!/usr/bin/env bash
# Essai de l'AppImage dans un conteneur SANS RÉSEAU et SANS Node.js (9.2) :
# premier démarrage (jeton refusé, puis création de l'administrateur), connexion, aide, mise à jour
# depuis l'interface refusée avec explication, arrêt, deuxième démarrage, refus d'une installation classique.
#   scripts/dev/essai-appimage.sh <fichier .AppImage> <image docker>
# L'image doit contenir bash et un utilisateur « testeur » ; pas de FUSE : extraction à la volée.
set -euo pipefail
file=$(realpath "$1"); image=$2
work=$(mktemp -d); trap 'rm -rf "$work"' EXIT
cp "$file" "$work/Charly.AppImage"; chmod -R a+rwX "$work"
cat > "$work/essai.sh" <<'IN'
set -euo pipefail
cd ~
cp /essai/Charly.AppImage . && chmod +x Charly.AppImage
command -v node && { echo "Node.js ne devrait pas être installé dans cette image"; exit 1; } || true
export APPIMAGE_EXTRACT_AND_RUN=1 CHARLY_SANS_NAVIGATEUR=1
./Charly.AppImage --appimage-extract >/dev/null   # pour disposer du Node.js embarqué côté test
NODE=~/squashfs-root/usr/bin/node
mkdir -p "Calibre Library" && : > "Calibre Library/metadata.db"
./Charly.AppImage > premier.txt 2>&1 &
for i in $(seq 1 120); do grep -q "jeton=" premier.txt && break; sleep 0.5; done
cat premier.txt
$NODE - <<'JS'
const fs = require('fs'), os = require('os');
const url = new URL(/http:\/\/127\.0\.0\.1:\d+\/premier-demarrage#jeton=\S+/.exec(fs.readFileSync(os.homedir() + '/premier.txt', 'utf8'))[0]);
const jeton = new URLSearchParams(url.hash.slice(1)).get('jeton');
const post = body => fetch(url.origin + '/premier-demarrage', { method: 'POST', headers: { 'Content-Type': 'application/json', Origin: url.origin }, body: JSON.stringify(body) });
(async () => {
  const page = await (await fetch(url.origin + '/premier-demarrage')).text();
  if (!/Bienvenue dans Charly/.test(page)) throw Error('page du premier démarrage absente');
  const bad = await post({ jeton: 'x'.repeat(jeton.length), nom: 'Admin', motDePasse: 'motdepasse-appimage', calibre: os.homedir() + '/Calibre Library' });
  if (bad.status !== 403) throw Error('jeton faux accepté : ' + bad.status);
  const short = await post({ jeton, nom: 'Admin', motDePasse: 'court', calibre: os.homedir() + '/Calibre Library' });
  if (short.status !== 400) throw Error('mot de passe court accepté');
  const ok = await post({ jeton, nom: 'Admin', motDePasse: 'motdepasse-appimage', calibre: os.homedir() + '/Calibre Library', menu: false });
  if (ok.status !== 200) throw Error('création refusée : ' + await ok.text());
  const base = 'http://127.0.0.1:3030';
  for (let i = 0; i < 120; i++) { try { if ((await fetch(base + '/auth/avatars')).ok) break; } catch {} await new Promise(r => setTimeout(r, 500)); }
  const { accounts } = await (await fetch(base + '/auth/avatars')).json();
  const r = await fetch(base + '/auth/login', { method: 'POST', redirect: 'manual', headers: { Origin: base }, body: new URLSearchParams({ id: accounts.find(a => a.name === 'Admin').id, secret: 'motdepasse-appimage' }) });
  if (r.status !== 303) throw Error('connexion refusée');
  const cookie = r.headers.get('set-cookie').split(';')[0];
  const me = await (await fetch(base + '/api/auth/me', { headers: { Cookie: cookie } })).json();
  if (me.role !== 'admin') throw Error('rôle ' + me.role);
  const maj = await (await fetch(base + '/api/admin/maj', { headers: { Cookie: cookie } })).json();
  if (maj.appimage !== true) throw Error('AppImage non signalée à la Gestion');
  if ((await fetch(base + '/aide')).status !== 200) throw Error('aide absente');
  console.log('AppImage : premier démarrage, connexion et aide vérifiés.');
})().catch(e => { console.error(e); process.exit(1); });
JS
./Charly.AppImage --arreter
sleep 1
! $NODE -e 'fetch("http://127.0.0.1:3030/auth/avatars").then(()=>process.exit(0),()=>process.exit(1))' || { echo "Charly répond encore après --arreter"; exit 1; }
./Charly.AppImage > second.txt 2>&1 &
for i in $(seq 1 120); do grep -q "est démarrée" second.txt && break; sleep 0.5; done
grep "est démarrée" second.txt
./Charly.AppImage > troisieme.txt 2>&1; grep -q "déjà démarré" troisieme.txt
./Charly.AppImage --arreter
# Installation classique présente (configuration sans marque de l'AppImage) : refus, données intactes.
rm ~/.config/bibliotheque-charly/appimage
if ./Charly.AppImage > classique.txt 2>&1; then echo "installation classique non protégée"; exit 1; fi
grep -q "déjà installé sur cet ordinateur" classique.txt
echo "AppImage : arrêt, deuxième démarrage et protection d'une installation classique vérifiés."
IN
docker run --rm --network none -v "$work:/essai" -u testeur "$image" bash /essai/essai.sh
