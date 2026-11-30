'use strict';
// Vérification d'une archive avant extraction : empreinte conforme ou refusée, gh absent toléré.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const crypto = require('node:crypto');
const { spawnSync } = require('node:child_process');

const script = path.join(__dirname, '..', 'scripts', 'verifier-archive.js');
const run = (zip, env = {}) => spawnSync(process.execPath, [script, zip], { encoding: 'utf8', env: { ...process.env, PATH: '/nonexistent', ...env } });

test('empreinte conforme, empreinte fausse, sans « gh »', t => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'charly verif '));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const zip = path.join(dir, 'Bibliotheque_Charly_v9.9.9.zip');
  fs.writeFileSync(zip, 'contenu');
  const digest = crypto.createHash('sha256').update('contenu').digest('hex');
  fs.writeFileSync(zip + '.sha256', `${digest}  Bibliotheque_Charly_v9.9.9.zip\n`);
  let r = run(zip);
  assert.equal(r.status, 0, r.stderr);
  assert.match(r.stdout, /Empreinte SHA-256 conforme/);
  assert.match(r.stdout, /« gh » .* n'est pas installé/);
  fs.writeFileSync(zip, 'contenu modifié');
  r = run(zip);
  assert.equal(r.status, 1);
  assert.match(r.stderr, /Empreinte différente/);
  assert.equal(run(path.join(dir, 'absent.zip')).status, 2);
});
