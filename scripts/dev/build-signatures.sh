#!/usr/bin/env bash
# Régénère migrations/schema-signatures.json à partir du code source de chaque version.
# Usage : bash scripts/dev/build-signatures.sh <dossier-source-v7.22>
# Le code v7.22 n'est pas dans l'historique Git : fournir l'archive extraite
# (Bibliotheque_Charly_v7_22.zip, dossier bibliotheque-charly/).
set -euo pipefail
cd "$(dirname "$0")/../.."
v722="${1:?Dossier source v7.22 requis}"
tmp="$(mktemp -d)"
trap 'rm -rf "$tmp"' EXIT
for rev in 33e6730 de86d81 2202c76; do
  mkdir "$tmp/$rev"
  git archive "$rev" | tar -x -C "$tmp/$rev"
done
node - "$v722" "$tmp" <<'NODE'
const fs = require('node:fs');
const path = require('node:path');
const { extract } = require('./scripts/dev/extract-schema.js');
const [v722, tmp] = process.argv.slice(2);
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const s84 = extract(path.join(tmp, '33e6730'));
const sa1 = extract(path.join(tmp, 'de86d81'));
if (!same(s84, sa1)) throw Error('v8.4.0 et alpha.1 divergent : créer un niveau de schéma distinct');
const levels = [
  { schema: 1, software: ['7.22.0'], source: 'archive Bibliotheque_Charly_v7_22.zip (hors historique Git)', ...extract(v722) },
  { schema: 2, software: ['8.4.0', '9.0.0-alpha.1'], source: 'commits 33e6730 (v8.4.0) et de86d81 (v9.0.0-alpha.1)', ...s84 },
  // charly_guided est créée par privacy.js au premier démarrage du serveur, pas par la migration :
  // une base fraîchement migrée peut ne pas encore la contenir.
  { schema: 3, software: ['9.0.0-alpha.2'], source: 'commit 2202c76 (après migration Alpha 2)', optional: { library: ['charly_guided'], videos: [] }, ...extract(path.join(tmp, '2202c76')) },
  // 9.1 : charly_book_themes (étape schema-3-vers-4). Extrait du code courant.
  { schema: 4, software: ['9.1.0'], source: 'branche feature/v9.1 (thèmes des livres)', optional: { library: ['charly_guided'], videos: [] }, ...extract('.') }
];
const out = {
  format: 1,
  description: 'Signatures des schémas SQLite historiques de Charly (tables et colonnes). Générées par scripts/dev/build-signatures.sh. Ne pas modifier à la main.',
  levels
};
fs.writeFileSync('migrations/schema-signatures.json', JSON.stringify(out, null, 1) + '\n');
console.log('migrations/schema-signatures.json régénéré');
NODE
