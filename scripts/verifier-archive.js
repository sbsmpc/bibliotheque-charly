#!/usr/bin/env node
'use strict';
// Vérifie une archive téléchargée AVANT de l'extraire (K-09).
//   node scripts/verifier-archive.js Bibliotheque_Charly_vX.Y.Z.zip
// 1. Empreinte : le fichier .zip.sha256 posé à côté doit correspondre (archive non abîmée).
// 2. Provenance : si l'outil « gh » est installé et connecté, l'attestation GitHub prouve que
//    l'archive a été construite par la publication officielle du dépôt, depuis un commit connu.
//    Une archive remplacée en même temps que son empreinte est ainsi détectée.
const fs = require('node:fs');
const crypto = require('node:crypto');
const { spawnSync } = require('node:child_process');
const REPO = 'sbsmpc/bibliotheque-charly';

function main(zip) {
  if (!zip || !fs.existsSync(zip)) { console.error('Usage : node scripts/verifier-archive.js <archive .zip>'); return 2; }
  const digest = crypto.createHash('sha256').update(fs.readFileSync(zip)).digest('hex');
  const side = zip + '.sha256';
  if (fs.existsSync(side)) {
    const expected = fs.readFileSync(side, 'utf8').trim().split(/\s+/)[0];
    if (expected !== digest) { console.error(`✗ Empreinte différente de ${side} : archive abîmée ou modifiée. Ne l'utilisez pas.`); return 1; }
    console.log('✓ Empreinte SHA-256 conforme.');
  } else console.log(`• Pas de fichier ${side} à côté de l'archive : empreinte non comparée (SHA-256 : ${digest}).`);
  const gh = spawnSync('gh', ['attestation', 'verify', zip, '--repo', REPO], { encoding: 'utf8' });
  if (gh.error) { console.log('• Provenance non vérifiée : l\'outil « gh » (GitHub CLI) n\'est pas installé.'); return 0; }
  if (gh.status === 0) { console.log(`✓ Provenance vérifiée : archive construite par la publication officielle de ${REPO}.`); return 0; }
  const out = (gh.stderr || gh.stdout || '').trim();
  if (/no attestations found|not found|404/i.test(out)) { console.log('• Aucune attestation de provenance pour cette archive (dépôt privé ou version antérieure à la 9.1) : seule l\'empreinte protège.'); return 0; }
  if (/auth|login|token/i.test(out)) { console.log('• Provenance non vérifiée : « gh » n\'est pas connecté (gh auth login).'); return 0; }
  console.error('✗ Provenance refusée par GitHub : ' + out.split('\n')[0] + '\n  Ne l\'utilisez pas : téléchargez l\'archive depuis la page officielle des publications.');
  return 1;
}
if (require.main === module) process.exit(main(process.argv[2]));
module.exports = { main };
