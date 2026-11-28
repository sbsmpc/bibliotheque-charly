'use strict';
// Sauvegardes automatiques : une par jour, rotation 7 jours + 4 semaines, jamais de sauvegarde
// manuelle ou illisible supprimée, état et rappel pour la Gestion.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { DatabaseSync } = require('node:sqlite');
const { createAutoBackup, toPrune } = require('../auto-backup');

const fixture = n => fs.readFileSync(path.join(__dirname, 'fixtures', n), 'utf8');
function install(t) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'charly auto '));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const data = path.join(root, 'données'), backups = path.join(root, 'sauvegardes');
  fs.mkdirSync(data);
  const l = new DatabaseSync(path.join(data, 'library.sqlite'));
  l.exec('PRAGMA journal_mode=WAL;' + fixture('library-alpha1.sql')); l.close();
  const v = new DatabaseSync(path.join(data, 'videos.sqlite'));
  v.exec('PRAGMA journal_mode=WAL;' + fixture('videos-alpha1.sql')); v.close();
  return { root, data, backups };
}
const quiet = { info() {}, warn() {} };

test('rotation : 7 dernières + 1 par semaine sur 4 semaines ; manuelles et illisibles gardées', () => {
  const day = 24 * 3600 * 1000, base = Date.UTC(2026, 10, 28, 12);
  const auto = Array.from({ length: 40 }, (_, i) => ({ path: 'a' + i, name: 'charly-automatique-' + i, valid: true,
    manifest: { label: 'automatique', createdAt: new Date(base - i * day).toISOString() } }));
  const others = [
    { path: 'm', name: 'charly-manuelle-x', valid: true, manifest: { label: 'manuelle', createdAt: new Date(base - 60 * day).toISOString() } },
    { path: 'p', name: 'charly-avant-mise-a-jour-x', valid: true, manifest: { label: 'avant-mise-a-jour', createdAt: new Date(base - 90 * day).toISOString() } },
    { path: 'k', name: 'charly-automatique-casse', valid: false }
  ];
  const pruned = toPrune([...auto, ...others]).map(b => b.path);
  const kept = auto.map(b => b.path).filter(p => !pruned.includes(p));
  assert.equal(kept.length, 7 + 4);
  assert.deepEqual(kept.slice(0, 7), auto.slice(0, 7).map(b => b.path));
  for (const p of ['m', 'p', 'k']) assert.ok(!pruned.includes(p), p + ' jamais supprimée');
  // Les 4 hebdomadaires viennent de 4 semaines distinctes, plus anciennes que les quotidiennes.
  assert.ok(kept.slice(7).every(p => Number(p.slice(1)) >= 7));
  assert.deepEqual(toPrune(auto.slice(0, 5)), []);
});

test('une sauvegarde par jour, rappel au-delà de 3 jours, erreur visible', async t => {
  const { data, backups } = install(t);
  let clock = Date.now();
  const ab = createAutoBackup({ dataDir: data, backupDir: backups, now: () => clock, log: quiet });
  assert.equal(ab.summary().stale, true, 'aucune sauvegarde : rappel');
  const first = await ab.run();
  assert.match(first.name, /^charly-automatique-/);
  assert.equal(ab.summary().count, 1);
  assert.equal(ab.summary().stale, false);
  assert.deepEqual(await ab.run(), { skipped: 'récente' });
  clock += 25 * 3600 * 1000;
  await new Promise(r => setTimeout(r, 1100));          // noms horodatés à la seconde
  assert.match((await ab.run()).name, /^charly-automatique-/);
  assert.equal(ab.summary().count, 2);
  clock += 4 * 24 * 3600 * 1000;
  assert.equal(ab.summary().stale, true, 'plus de 3 jours : rappel');
  // Sauvegarde forcée (« Sauvegarder maintenant ») même si la dernière est récente.
  await new Promise(r => setTimeout(r, 1100));
  await ab.run({ force: true });
  assert.equal(ab.summary().count, 3);

  // Échec : message gardé pour la Gestion, effacé au succès suivant.
  await new Promise(r => setTimeout(r, 1100));
  fs.renameSync(path.join(data, 'videos.sqlite'), path.join(data, 'videos.sqlite.ailleurs'));
  await assert.rejects(ab.run({ force: true }), /introuvable/);
  assert.match(ab.summary().lastError, /videos\.sqlite/);
  fs.renameSync(path.join(data, 'videos.sqlite.ailleurs'), path.join(data, 'videos.sqlite'));
  await new Promise(r => setTimeout(r, 1100));
  await ab.run({ force: true });
  assert.equal(ab.summary().lastError, null);
  assert.equal(fs.readdirSync(backups).filter(n => n.startsWith('.')).length, 0, 'aucun dossier temporaire laissé');
});

test('désactivée : aucun minuteur', () => {
  const ab = createAutoBackup({ dataDir: '/nulle/part', backupDir: '/nulle/part', enabled: false, log: quiet });
  ab.start();
  assert.equal(ab.summary().enabled, false);
  ab.stop();
});
