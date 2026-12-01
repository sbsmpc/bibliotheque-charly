'use strict';
// Lot 3i — archive de distribution : contenu, reproductibilité, détection d'altération.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { execFileSync, spawnSync } = require('node:child_process');
const { build, verify, inspect } = require('../scripts/package');

const tools = ['git', 'zip', 'unzip'].every(t => spawnSync(t, ['-v']).status === 0 || spawnSync(t, ['--version']).status === 0);
// Les archives sont construites sous Linux (CI) : outils GNU (find, touch, zip).
const opts = { skip: (process.platform !== 'linux' && 'archives construites sous Linux') || (!tools && 'git, zip et unzip requis'), timeout: 120000 };

test('Archive : construite depuis Git, reproductible, vérifiable, sans fichier interdit', opts, t => {
  const out = fs.mkdtempSync(path.join(os.tmpdir(), 'charly-dist-'));
  t.after(() => fs.rmSync(out, { recursive: true, force: true }));
  const a = build({ out: path.join(out, 'a') });
  const b = build({ out: path.join(out, 'b') });
  assert.equal(a.digest, b.digest, 'même commit → même archive');
  // Masque de droits et fuseau horaire différents : même empreinte (construction chez soi = CI).
  const other = execFileSync('bash', ['-c', 'umask 077; TZ=Pacific/Auckland node scripts/package.js --sortie "$1"', '_', path.join(out, 'c')], { cwd: path.join(__dirname, '..'), encoding: 'utf8' });
  assert.match(other, new RegExp('SHA-256 : ' + a.digest));
  assert.match(path.basename(a.zip), /^Bibliotheque_Charly_v\d+\.\d+\.\d+(-[a-z0-9.]+)?\.zip$/);
  const r = verify(a.zip);
  assert.deepEqual(r.problems, []);
  assert.ok(r.files > 50);
  const listing = execFileSync('unzip', ['-Z1', a.zip], { encoding: 'utf8' }).split('\n');
  assert.ok(listing.every(f => !f || f.startsWith(r.root + '/')), 'un seul dossier racine');
  for (const absent of ['tests/', '.github/', 'scripts/dev/bench.js', 'scripts/dev/notices.js', 'docs/V9-DEVELOPMENT-TRACKER.md', 'docs/BETA1-', 'node_modules/', '.git/'])
    assert.ok(!listing.some(f => f.startsWith(r.root + '/' + absent)), absent + ' exclu');
  assert.ok(!listing.some(f => /\.sqlite|\.sql$|operator\.hash|(^|\/)\.env$/.test(f)));
  for (const present of ['DEMO.sh', 'scripts/dev/generate-library.js', 'scripts/dev/build-dataset.js', 'THIRD_PARTY_NOTICES.md', 'SECURITY.md'])
    assert.ok(listing.includes(r.root + '/' + present), present + ' présent');
  assert.match(fs.readFileSync(a.zip + '.sha256', 'utf8'), new RegExp(`^${a.digest}  ${path.basename(a.zip)}\\n$`));
});

test('Archive altérée, empreinte fausse ou fichier ajouté : refusée', opts, t => {
  const out = fs.mkdtempSync(path.join(os.tmpdir(), 'charly-dist-'));
  t.after(() => fs.rmSync(out, { recursive: true, force: true }));
  const a = build({ out });
  const work = path.join(out, 'x'); fs.mkdirSync(work);
  execFileSync('unzip', ['-q', a.zip, '-d', work]);
  const root = fs.readdirSync(work)[0];
  const rezip = name => { const z = path.join(out, name); execFileSync('bash', ['-c', 'cd "$1" && zip -q -r "$2" "$3"', '_', work, z, root]); fs.writeFileSync(z + '.sha256', `${require('node:crypto').createHash('sha256').update(fs.readFileSync(z)).digest('hex')}  ${name}\n`); return z; };
  fs.appendFileSync(path.join(work, root, 'server.js'), '\n// modifié\n');
  assert.ok(verify(rezip('modifie.zip')).problems.some(p => /fichier modifié : server\.js/.test(p)));
  fs.writeFileSync(path.join(work, root, 'server.js'), fs.readFileSync(path.join(__dirname, '..', 'server.js')));
  fs.writeFileSync(path.join(work, root, 'library.sqlite'), 'données');
  const added = verify(rezip('ajout.zip')).problems;
  assert.ok(added.some(p => /fichier interdit : library\.sqlite/.test(p)));
  fs.rmSync(path.join(work, root, 'library.sqlite'));
  fs.writeFileSync(a.zip + '.sha256', '0'.repeat(64) + '  x.zip\n');
  assert.ok(verify(a.zip).problems.some(p => /empreinte de l'archive/.test(p)));
});

test('Contrôle du contenu : secrets évidents et scripts non exécutables', t => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'charly-insp-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  fs.writeFileSync(path.join(root, 'INSTALLER.sh'), '#!/bin/sh\n', { mode: 0o644 });
  fs.writeFileSync(path.join(root, 'notes.txt'), 'jeton ghp_' + 'a'.repeat(36));
  fs.writeFileSync(path.join(root, '.env.example'), 'PORT=3030\n');
  const { problems } = inspect(root);
  assert.ok(problems.includes('non exécutable : INSTALLER.sh'));
  assert.ok(problems.includes('secret probable dans : notes.txt'));
  assert.ok(!problems.some(p => p.includes('.env.example')));
  assert.ok(!problems.join('\n').includes('ghp_a'), 'le secret n\'est jamais recopié');
});
