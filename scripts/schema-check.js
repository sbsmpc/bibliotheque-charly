#!/usr/bin/env node
'use strict';
// Indique quelle version de Charly a créé les bases d'un dossier de données.
// Lecture seule : aucune base n'est modifiée.
// Usage : node scripts/schema-check.js <dossier-des-données>
// Code de sortie : 0 = bases reconnues et cohérentes, 1 = refus, 2 = usage incorrect.
const fs = require('node:fs');
const path = require('node:path');
const { DatabaseSync } = require('node:sqlite');
const { detectPair, describe, SUPPORTED } = require('../migrations/schema-detect');

const dir = process.argv[2];
if (!dir) {
  console.error('Usage : node scripts/schema-check.js <dossier-des-données>');
  process.exit(2);
}
const file = name => path.join(dir, name);
if (!fs.existsSync(file('library.sqlite'))) {
  console.log(`Aucune base de bibliothèque trouvée dans « ${dir} » : installation vierge.`);
  process.exit(0);
}
const open = name => fs.existsSync(file(name)) ? new DatabaseSync(file(name), { readOnly: true }) : null;
const library = open('library.sqlite');
const videos = open('videos.sqlite');
try {
  const found = detectPair(library, videos);
  console.log(describe(found.library));
  console.log(found.videos ? describe(found.videos) : 'Aucune base de vidéothèque.');
  for (const problem of found.problems) console.log('⚠ ' + problem);
  if (!found.compatible) {
    console.log('\nVersions prises en charge : ' + SUPPORTED.map(s => s.software.join(' / ')).join(', ') + '.');
    console.log('Vos bases n\'ont pas été modifiées. Conservez-les et signalez le problème avec ce message.');
  }
  process.exit(found.compatible ? 0 : 1);
} finally {
  library?.close();
  videos?.close();
}
