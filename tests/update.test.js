'use strict';
// Lot 2f — mise à jour sans effacement, retour arrière, reprise après interruption.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const net = require('node:net');
const path = require('node:path');
const crypto = require('node:crypto');
const { DatabaseSync } = require('node:sqlite');
const { update, rollback, recover, compareVersions, parseEnvFile, UpdateError, RECORD } = require('../update');
const { writeChecksums } = require('../package-integrity');
const { hashPassword } = require('../auth-gate');
const realPkg = require('../package.json');

const fixture = n => fs.readFileSync(path.join(__dirname, 'fixtures', n), 'utf8');
const sha = f => crypto.createHash('sha256').update(fs.readFileSync(f)).digest('hex');
const noop = { installDependencies() {}, diagnose() {} };

async function freePort() {
  const s = net.createServer().listen(0, '127.0.0.1');
  await new Promise(r => s.once('listening', r));
  const { port } = s.address();
  await new Promise(r => s.close(r));
  return port;
}

// Installation v8.4 « historique » : données et sauvegardes dans le dossier d'installation, base v7.22.
async function scenario(t, { version = '9.9.0' } = {}) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "charly maj d'été "));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const install = path.join(root, 'bibliotheque-charly'), source = path.join(root, 'paquet nouvelle version');
  const port = await freePort();
  fs.mkdirSync(path.join(install, 'data'), { recursive: true });
  fs.mkdirSync(path.join(install, 'sauvegardes'));
  fs.writeFileSync(path.join(install, 'sauvegardes', 'ancienne-sauvegarde.txt'), 'à conserver');
  fs.writeFileSync(path.join(install, 'package.json'), JSON.stringify({ name: 'bibliotheque-charly', version: '8.4.0' }));
  fs.writeFileSync(path.join(install, 'server.js'), '// ancienne version');
  fs.writeFileSync(path.join(install, '.env'), `PORT=${port}\nCHARLY_ADMIN="Admin"\n`);
  const l = new DatabaseSync(path.join(install, 'data', 'library.sqlite'));
  l.exec(fixture('library-v7.22.sql'));
  l.exec("INSERT INTO charly_profiles(name,birth_date,is_admin) VALUES('Admin','1980-01-01',1); INSERT INTO ratings(profile,book_id,read,rating) VALUES('Admin','b1',1,5)");
  l.close();
  const v = new DatabaseSync(path.join(install, 'data', 'videos.sqlite')); v.exec(fixture('videos-alpha1.sql')); v.close();
  fs.writeFileSync(path.join(install, 'data', 'operator.hash'), hashPassword('opérateur de test'));
  fs.mkdirSync(path.join(source, 'scripts'), { recursive: true });
  fs.writeFileSync(path.join(source, 'package.json'), JSON.stringify({ name: 'bibliotheque-charly', version, engines: realPkg.engines }));
  fs.writeFileSync(path.join(source, 'server.js'), '// nouvelle version');
  fs.writeFileSync(path.join(source, 'scripts', 'outil.js'), '// outil');
  writeChecksums(source);
  const env = { CHARLY_CONFIG: path.join(root, 'absent.json') };
  return { root, install, source, port, env, lib: path.join(install, 'data', 'library.sqlite') };
}
const versionOf = dir => JSON.parse(fs.readFileSync(path.join(dir, 'package.json'), 'utf8')).version;
const schemaOf = file => { const db = new DatabaseSync(file, { readOnly: true }); try { return db.prepare("SELECT count(*) n FROM sqlite_master WHERE name='charly_accounts'").get().n ? 3 : db.prepare("SELECT count(*) n FROM sqlite_master WHERE name='charly_reading'").get().n ? 2 : 1; } finally { db.close(); } };
const siblings = (s, prefix) => fs.readdirSync(s.root).filter(n => n.startsWith(prefix));

test('versions et fichier .env', () => {
  assert.ok(compareVersions('9.0.0-alpha.3', '9.0.0-alpha.2') > 0);
  assert.ok(compareVersions('9.0.0-beta.1', '9.0.0-alpha.3') > 0 && compareVersions('9.0.0-rc.1', '9.0.0-beta.1') > 0 && compareVersions('9.0.0', '9.0.0-rc.1') > 0);
  assert.ok(compareVersions('9.0.0-beta.1', '9.0.0-alpha.9') > 0);
  assert.ok(compareVersions('9.0.0-rc.1', '9.0.0-beta.2') > 0);
  assert.ok(compareVersions('9.0.0', '9.0.0-rc.1') > 0);
  assert.ok(compareVersions('8.4.0', '9.0.0-alpha.1') < 0);
  assert.equal(compareVersions('9.0.0', '9.0.0'), 0);
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'env-'));
  fs.writeFileSync(path.join(dir, '.env'), '# commentaire\nCALIBRE_ROOT="/home/zoé/Calibre Library"\nPORT=3030\nVIDE=\n');
  assert.deepEqual(parseEnvFile(path.join(dir, '.env')), { CALIBRE_ROOT: '/home/zoé/Calibre Library', PORT: '3030', VIDE: '' });
  fs.rmSync(dir, { recursive: true });
});

test('simulation : plan complet sans aucune modification', async t => {
  const s = await scenario(t);
  const before = sha(s.lib);
  const r = await update({ installDir: s.install, sourceDir: s.source, simulation: true, env: s.env, steps: noop });
  assert.equal(r.from, '8.4.0');
  assert.equal(r.to, '9.9.0');
  assert.equal(r.verified, true);
  assert.deepEqual(r.carried.sort(), ['data', 'sauvegardes']);
  assert.equal(r.migration.length, 2);
  assert.match(r.problems.join(), /administrateur/);
  assert.equal((await update({ installDir: s.install, sourceDir: s.source, simulation: true, admin: 'Admin', env: s.env, steps: noop })).problems.length, 0);
  assert.equal(sha(s.lib), before);
  assert.deepEqual(siblings(s, 'bibliotheque-charly.'), []);
});

test('paquet altéré, incomplet ou plus ancien : refus', async t => {
  const s = await scenario(t);
  const run = () => update({ installDir: s.install, sourceDir: s.source, admin: 'Admin', env: s.env, steps: noop });
  fs.appendFileSync(path.join(s.source, 'server.js'), '// modifié');
  await assert.rejects(run(), e => e instanceof UpdateError && /fichier modifié : server\.js/.test(e.message));
  writeChecksums(s.source);
  fs.writeFileSync(path.join(s.source, 'intrus.js'), '');
  await assert.rejects(run(), /fichier non prévu : intrus\.js/);
  const r = await update({ installDir: s.install, sourceDir: s.source, simulation: true, allowUnverified: true, env: s.env, steps: noop });
  assert.equal(r.verified, false);
  const old = await scenario(t, { version: '8.0.0' });
  await assert.rejects(update({ installDir: old.install, sourceDir: old.source, env: old.env, steps: noop }), /plus récente/);
});

test('Charly démarré : refus avant toute modification', async t => {
  const s = await scenario(t);
  const server = net.createServer().listen(s.port, '127.0.0.1');
  await new Promise(r => server.once('listening', r));
  t.after(() => server.close());
  await assert.rejects(update({ installDir: s.install, sourceDir: s.source, admin: 'Admin', env: s.env, steps: noop }), /en cours d'exécution/);
  assert.deepEqual(fs.readdirSync(path.join(s.install, 'sauvegardes')), ['ancienne-sauvegarde.txt']);
});

test('mise à jour complète : code remplacé, données migrées et conservées, ancienne version gardée', async t => {
  const s = await scenario(t);
  const r = await update({ installDir: s.install, sourceDir: s.source, admin: 'Admin', env: s.env, steps: noop });
  assert.equal(versionOf(s.install), '9.9.0');
  assert.equal(fs.readFileSync(path.join(s.install, 'server.js'), 'utf8'), '// nouvelle version');
  assert.match(fs.readFileSync(path.join(s.install, '.env'), 'utf8'), /CHARLY_ADMIN="Admin"/, '.env conservé');
  assert.equal(schemaOf(s.lib), 3, 'données migrées, à leur place');
  assert.equal(fs.readFileSync(path.join(s.install, 'sauvegardes', 'ancienne-sauvegarde.txt'), 'utf8'), 'à conserver');
  assert.ok(fs.existsSync(r.backup) && fs.realpathSync(r.backup).startsWith(fs.realpathSync(path.join(s.install, 'sauvegardes'))));
  assert.equal(versionOf(r.previous), '8.4.0');
  assert.ok(!fs.existsSync(path.join(r.previous, 'data')), 'aucune donnée laissée dans l\'ancienne version');
  const record = JSON.parse(fs.readFileSync(path.join(s.install, RECORD), 'utf8'));
  assert.deepEqual([record.from, record.to, record.schemaBefore, record.schemaAfter], ['8.4.0', '9.9.0', 1, 3]);
  assert.ok(!fs.existsSync(path.join(s.root, '.bibliotheque-charly.maj-en-cours.json')));
  // Relancer : déjà à jour.
  const again = await update({ installDir: s.install, sourceDir: s.source, env: s.env, steps: noop });
  assert.equal(again.upToDate, true);
});

test('retour arrière : refusé sans restauration si le schéma a changé ; sinon complet', async t => {
  const s = await scenario(t);
  await update({ installDir: s.install, sourceDir: s.source, admin: 'Admin', env: s.env, steps: noop });
  await assert.rejects(rollback({ installDir: s.install }), e => /migrées/.test(e.message) && /--restaurer-donnees/.test(e.solution));
  assert.equal(versionOf(s.install), '9.9.0');
  const r = await rollback({ installDir: s.install, restoreData: true });
  assert.equal(r.version, '8.4.0');
  assert.equal(versionOf(s.install), '8.4.0');
  assert.equal(schemaOf(s.lib), 1, 'données d\'avant restaurées');
  assert.equal(schemaOf(path.join(r.restored.keptAside, 'library.sqlite')), 3, 'données migrées conservées à côté');
  assert.equal(versionOf(r.cancelled), '9.9.0');
  assert.equal(fs.readFileSync(path.join(s.install, 'sauvegardes', 'ancienne-sauvegarde.txt'), 'utf8'), 'à conserver');
});

test('échec des dépendances : installation et données intactes', async t => {
  const s = await scenario(t);
  const before = sha(s.lib);
  await assert.rejects(update({ installDir: s.install, sourceDir: s.source, admin: 'Admin', env: s.env,
    steps: { ...noop, installDependencies() { throw new UpdateError('npm indisponible'); } } }), /npm indisponible/);
  assert.equal(versionOf(s.install), '8.4.0');
  assert.equal(sha(s.lib), before);
  assert.deepEqual(siblings(s, 'bibliotheque-charly.'), [], 'dossier préparé supprimé');
});

test('échec du diagnostic après migration : données remises en état, migrées conservées', async t => {
  const s = await scenario(t);
  await assert.rejects(update({ installDir: s.install, sourceDir: s.source, admin: 'Admin', env: s.env,
    steps: { ...noop, diagnose() { throw new UpdateError('diagnostic en échec'); } } }), e => /diagnostic en échec/.test(e.message) && /remises dans leur état/.test(e.solution));
  assert.equal(versionOf(s.install), '8.4.0');
  assert.equal(schemaOf(s.lib), 1);
  const aside = fs.readdirSync(path.join(s.install)).filter(n => n.startsWith('data.avant-restauration-'));
  assert.equal(aside.length, 1);
  assert.equal(schemaOf(path.join(s.install, aside[0], 'library.sqlite')), 3);
});

test('bascule interrompue : remise en état automatique', async t => {
  const s = await scenario(t);
  for (const point of ['avant-deplacement', 'avant-ancienne', 'avant-nouvelle', 'avant-enregistrement']) {
    const fresh = await scenario(t);
    await assert.rejects(update({ installDir: fresh.install, sourceDir: fresh.source, admin: 'Admin', env: fresh.env, steps: noop,
      _fault: p => { if (p === point) throw Error('coupure simulée'); } }), /interrompue/, point);
    assert.equal(versionOf(fresh.install), '8.4.0', point);
    assert.ok(fs.existsSync(fresh.lib), point + ' : données à leur place');
    assert.ok(!fs.existsSync(path.join(fresh.root, '.bibliotheque-charly.maj-en-cours.json')), point);
  }
  assert.ok(s);
});

test('reprise manuelle après une coupure (journal présent)', async t => {
  // Coupure juste après le déplacement des données : l'installation existe encore, sans ses données.
  const a = await scenario(t);
  const stagedA = a.install + '.nouvelle-9.9.0-x';
  fs.mkdirSync(stagedA);
  fs.renameSync(path.join(a.install, 'data'), path.join(stagedA, 'data'));
  fs.writeFileSync(path.join(a.root, '.bibliotheque-charly.maj-en-cours.json'), JSON.stringify({ installDir: a.install, staged: stagedA, previous: a.install + '.precedente-x', from: '8.4.0', to: '9.9.0', moved: ['data'], state: 'début' }));
  await assert.rejects(update({ installDir: a.install, sourceDir: a.source, admin: 'Admin', env: a.env, steps: noop }), e => /interrompue/.test(e.message) && /--reprendre/.test(e.solution));
  assert.equal(recover(a.install).recovered, true);
  assert.ok(fs.existsSync(a.lib), 'données revenues');
  assert.equal(recover(a.install).recovered, false, 'plus rien à reprendre');
  // Coupure après la mise à l'écart de l'ancienne version : le dossier d'installation n'existe plus.
  const b = await scenario(t);
  const stagedB = b.install + '.nouvelle-9.9.0-x', previousB = b.install + '.precedente-8.4.0-x';
  fs.mkdirSync(stagedB);
  fs.renameSync(path.join(b.install, 'data'), path.join(stagedB, 'data'));
  fs.renameSync(b.install, previousB);
  fs.writeFileSync(path.join(b.root, '.bibliotheque-charly.maj-en-cours.json'), JSON.stringify({ installDir: b.install, staged: stagedB, previous: previousB, from: '8.4.0', to: '9.9.0', moved: ['data'], state: 'ancienne-a-cote' }));
  assert.equal(recover(b.install).recovered, true);
  assert.equal(versionOf(b.install), '8.4.0');
  assert.ok(fs.existsSync(b.lib));
});

test('installation sans données : mise à jour sans sauvegarde ni migration', async t => {
  const s = await scenario(t);
  fs.rmSync(path.join(s.install, 'data'), { recursive: true });
  const r = await update({ installDir: s.install, sourceDir: s.source, env: s.env, steps: noop });
  assert.equal(r.backup, null);
  assert.equal(versionOf(s.install), '9.9.0');
});

// Retour de la première migration réelle (8.3.1 → 9.0.0-rc.1, 26/11/2026).
test('installation 8.3.1 au nom historique « ancien-nom-bibliotheque » : reconnue', async t => {
  const s = await scenario(t);
  fs.writeFileSync(path.join(s.install, 'package.json'), JSON.stringify({ name: 'ancien-nom-bibliotheque', version: '8.3.1', description: 'Bibliothèque Charly : livres, BD et vidéothèque hors ligne' }));
  const r = await update({ installDir: s.install, sourceDir: s.source, simulation: true, admin: 'Admin', env: s.env, steps: noop });
  assert.equal(r.from, '8.3.1');
  assert.deepEqual(r.problems, []);
  assert.ok(r.warnings.some(w => /ancien-nom-bibliotheque/.test(w)));
  // Un paquet sans rapport avec Charly reste refusé.
  fs.writeFileSync(path.join(s.install, 'package.json'), JSON.stringify({ name: 'autre-application', version: '1.0.0' }));
  await assert.rejects(update({ installDir: s.install, sourceDir: s.source, simulation: true, env: s.env, steps: noop }), /n'est pas une installation/);
});

test('dossier des données imposé par une variable du terminal : signalé, refusé sans confirmation', async t => {
  const s = await scenario(t);
  const elsewhere = path.join(s.root, 'copie de test', 'data');
  fs.mkdirSync(elsewhere, { recursive: true });
  const env = { ...s.env, CHARLY_DATA_DIR: elsewhere, CALIBRE_ROOT: path.join(s.root, 'calibre factice') };
  const sim = await update({ installDir: s.install, sourceDir: s.source, simulation: true, admin: 'Admin', env, steps: noop });
  assert.ok(sim.problems.some(p => /CHARLY_DATA_DIR/.test(p) && p.includes(elsewhere)), 'données : problème bloquant');
  assert.ok(sim.warnings.some(w => /CALIBRE_ROOT/.test(w)), 'Calibre : simple avertissement');
  const before = fs.readdirSync(path.join(s.install, 'sauvegardes'));
  await assert.rejects(update({ installDir: s.install, sourceDir: s.source, admin: 'Admin', env, steps: noop }), /CHARLY_DATA_DIR/);
  assert.deepEqual(fs.readdirSync(path.join(s.install, 'sauvegardes')), before, 'rien de modifié');
  const confirmed = await update({ installDir: s.install, sourceDir: s.source, simulation: true, admin: 'Admin', allowEnv: true, env, steps: noop });
  assert.ok(!confirmed.problems.some(p => /CHARLY_DATA_DIR/.test(p)));
  // Le .env de l'installation elle-même n'est pas « une variable du terminal ».
  const plain = await update({ installDir: s.install, sourceDir: s.source, simulation: true, admin: 'Admin', env: s.env, steps: noop });
  assert.deepEqual(plain.problems, []);
});

test('port occupé par un service systemd : le message nomme le service et dit comment l\'arrêter', async t => {
  const s = await scenario(t);
  const server = net.createServer().listen(s.port, '127.0.0.1');
  await new Promise(r => server.once('listening', r));
  t.after(() => server.close());
  const holder = () => ({ pid: 4242, command: '/usr/bin/node server.js', cwd: '/srv/ancienne_bibliotheque', unit: 'ancienne-bibliotheque.service', scope: 'user' });
  await assert.rejects(update({ installDir: s.install, sourceDir: s.source, admin: 'Admin', env: s.env, steps: { ...noop, portHolder: holder } }),
    e => /ancienne-bibliotheque\.service/.test(e.message) && /4242/.test(e.message) && /systemctl --user stop ancienne-bibliotheque\.service/.test(e.solution) && /kill/.test(e.solution));
});
