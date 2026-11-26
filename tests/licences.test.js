'use strict';
// RC 1 — licences des composants tiers : compatibles AGPL-3.0-only, notice à jour.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { render, acceptable } = require('../scripts/dev/notices');

test('Chaque composant de production a une licence compatible', () => {
  const { problems, list } = render();
  assert.deepEqual(problems, []);
  assert.ok(list.length > 50);
  assert.ok(list.every(c => c.license !== '?'), 'aucune licence inconnue');
});

test('Expressions de licence', () => {
  assert.ok(acceptable('MIT') && acceptable('(MIT OR WTFPL)') && acceptable('Apache-2.0 AND LGPL-3.0-or-later'));
  assert.ok(!acceptable('GPL-2.0-only') && !acceptable('SSPL-1.0') && !acceptable('MIT AND BUSL-1.1') && !acceptable('?'));
});

test('THIRD_PARTY_NOTICES.md à jour, polices déclarées avec leur licence', () => {
  const root = path.join(__dirname, '..');
  assert.equal(fs.readFileSync(path.join(root, 'THIRD_PARTY_NOTICES.md'), 'utf8'), render().md, 'régénérer : node scripts/dev/notices.js');
  for (const f of ['public/fonts/OFL-DMSans.txt', 'public/fonts/OFL-Gelasio.txt']) assert.match(fs.readFileSync(path.join(root, f), 'utf8'), /SIL OPEN FONT LICENSE/i);
  assert.equal(JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8')).license, 'AGPL-3.0-only');
  assert.match(fs.readFileSync(path.join(root, 'LICENSE'), 'utf8'), /GNU AFFERO GENERAL PUBLIC LICENSE\s+Version 3/);
});
