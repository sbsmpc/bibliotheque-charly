#!/usr/bin/env node
'use strict';
// Génère THIRD_PARTY_NOTICES.md à partir de package-lock.json (composants installés par
// `npm ci` en production) et des ressources embarquées (polices). Vérifie aussi que chaque
// licence est compatible avec la distribution sous AGPL-3.0-only.
//
// Usage : node scripts/dev/notices.js            écrit THIRD_PARTY_NOTICES.md
//         node scripts/dev/notices.js --verifier  échoue si le fichier n'est pas à jour
const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.join(__dirname, '..', '..');
const OUT = path.join(ROOT, 'THIRD_PARTY_NOTICES.md');

// Licences acceptées pour un composant redistribué avec une application AGPL-3.0-only.
const ALLOWED = new Set(['MIT', 'ISC', 'BSD-2-Clause', 'BSD-3-Clause', '0BSD', 'Apache-2.0', 'LGPL-3.0-or-later', 'WTFPL', 'OFL-1.1']);
// Champ « license » absent du fichier de verrouillage : licence relevée dans le dépôt du projet.
const DECLARED = { busboy: 'MIT', streamsearch: 'MIT' };
const FONTS = [
  { name: 'DM Sans', files: 'public/fonts/dmsans-latin.woff', license: 'OFL-1.1', text: 'public/fonts/OFL-DMSans.txt' },
  { name: 'Gelasio', files: 'public/fonts/gelasio-latin.woff, public/fonts/gelasio-latin-italic.woff', license: 'OFL-1.1', text: 'public/fonts/OFL-Gelasio.txt' }
];

function components() {
  const lock = JSON.parse(fs.readFileSync(path.join(ROOT, 'package-lock.json'), 'utf8'));
  return Object.entries(lock.packages)
    .filter(([key, v]) => key && !v.dev)
    .map(([key, v]) => {
      const name = key.replace(/^.*node_modules\//, '');
      const declared = !v.license && DECLARED[name];
      return { name, version: v.version, license: v.license || DECLARED[name] || '?', declared: !!declared, optional: !!v.optional };
    })
    .sort((a, b) => a.name.localeCompare(b.name));
}

// Une expression « A OR B » est acceptable si l'une des options l'est ; « A AND B » si toutes le sont.
function acceptable(expr) {
  const e = expr.replace(/[()]/g, '').trim();
  if (/ OR /.test(e)) return e.split(' OR ').some(acceptable);
  if (/ AND /.test(e)) return e.split(' AND ').every(acceptable);
  return ALLOWED.has(e);
}

function render() {
  const list = components();
  const problems = list.filter(c => !acceptable(c.license)).map(c => `${c.name} ${c.version} : licence « ${c.license} » non acceptée`);
  const counts = {};
  for (const c of list) counts[c.license] = (counts[c.license] || 0) + 1;
  let md = `# Composants tiers\n\nBibliothèque Charly est distribuée sous licence **AGPL-3.0-only** (fichier LICENSE). Elle utilise les composants ci-dessous, chacun sous sa propre licence. Les textes complets des licences sont fournis avec chaque composant (dossier \`node_modules\`, installé par \`npm ci\`) ou dans le dossier \`public/fonts\` pour les polices.\n\nCe fichier est généré par \`node scripts/dev/notices.js\` à partir de \`package-lock.json\` ; un test vérifie qu'il est à jour et que chaque licence est compatible avec l'AGPL-3.0-only.\n\n`;
  md += `## Polices embarquées\n\n| Police | Fichiers | Licence | Texte de la licence |\n|---|---|---|---|\n`;
  for (const f of FONTS) md += `| ${f.name} | ${f.files} | SIL Open Font License 1.1 | ${f.text} |\n`;
  md += `\n## Paquets npm installés en production (${list.length})\n\n`;
  md += 'Répartition : ' + Object.entries(counts).sort((a, b) => b[1] - a[1]).map(([k, n]) => `${k} : ${n}`).join(' ; ') + '.\n\n';
  md += `Les paquets marqués « optionnel » ne sont installés que sur la plateforme qui les concerne : ce sont les bibliothèques natives de traitement d'image de \`sharp\` (libvips, LGPL-3.0-or-later, liée dynamiquement et remplaçable) et leurs équivalents pour d'autres systèmes.\n\n`;
  md += `| Paquet | Version | Licence | Remarque |\n|---|---|---|---|\n`;
  for (const c of list) md += `| ${c.name} | ${c.version} | ${c.license} | ${[c.optional ? 'optionnel' : '', c.declared ? 'licence relevée dans le dépôt du projet (absente de package-lock.json)' : ''].filter(Boolean).join(' ; ')} |\n`;
  md += `\n## Composants ajoutés dans l'AppImage (Linux)\n\nL'AppImage contient, en plus de ce qui précède :\n\n| Composant | Licence | Texte de la licence |\n|---|---|---|\n`
    + `| Node.js 22 (binaire officiel linux-x64) | MIT, avec les licences des bibliothèques qu'il intègre | \`usr/share/doc/node/LICENSE\` dans l'AppImage |\n`
    + `| Runtime AppImage (AppImage/type2-runtime), qui monte et lance l'image | MIT ; les bibliothèques qu'il intègre ont leurs propres licences | https://github.com/AppImage/type2-runtime |\n`;
  md += `\n## Outils de développement (non distribués)\n\nPlaywright (Apache-2.0) et axe-core (MPL-2.0) servent uniquement aux tests automatiques ; ils ne sont ni inclus dans l'archive ni installés en production.\n`;
  return { md, problems, list };
}

module.exports = { render, acceptable, components };

if (require.main === module) {
  const { md, problems } = render();
  if (problems.length) { console.error('Licences non acceptées :\n- ' + problems.join('\n- ')); process.exit(1); }
  if (process.argv.includes('--verifier')) {
    const current = fs.existsSync(OUT) ? fs.readFileSync(OUT, 'utf8') : '';
    if (current !== md) { console.error('THIRD_PARTY_NOTICES.md n\'est pas à jour : node scripts/dev/notices.js'); process.exit(1); }
    console.log('THIRD_PARTY_NOTICES.md à jour');
  } else { fs.writeFileSync(OUT, md); console.log('THIRD_PARTY_NOTICES.md écrit'); }
}
