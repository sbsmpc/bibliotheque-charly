'use strict';
// Chaîne de migrations versionnées (lot A3.5).
//
// Niveaux de schéma (voir schema-signatures.json) :
//   1 = Charly 7.22.0
//   2 = Charly 8.4.0 et 9.0.0-alpha.1
//   3 = Charly 9.0.0-alpha.2 à 9.0.x (comptes individuels, confidentialité)
//   4 = Charly 9.1.0 et suivantes (thèmes des livres)
//
// Garanties :
//   - identification du schéma avant toute écriture ; schéma inconnu ou paire incohérente refusés ;
//   - mode simulation : plan et prérequis, sans aucune écriture ;
//   - sauvegarde vérifiée (manifeste SHA-256, intégrité SQLite) avant la première écriture ;
//   - chaque étape est transactionnelle ou dotée de son propre marqueur de reprise ;
//   - vérification du niveau atteint après chaque étape ;
//   - idempotence : relancer sur une base à jour ne fait rien ;
//   - les tables historiques (ratings, charly_shelf, charly_profiles…) ne sont jamais supprimées.
const fs = require('node:fs');
const path = require('node:path');
const { DatabaseSync } = require('node:sqlite');
const { detectPair, describe } = require('./schema-detect');
const { Database } = require('./sqlite-adapter');

const CURRENT_SCHEMA = 4;
const VERIFIED_KEY = 'v9_upgrade_verified';
const HISTORY_KEY = 'schema_history';

class MigrationError extends Error {
  constructor(message, solution) { super(message); this.name = 'MigrationError'; this.solution = solution; }
}

const STEPS = [
  {
    from: 1, to: 2, id: 'schema-1-vers-2',
    title: 'Suivi de lecture unifié (Charly 8) : reprise des lectures, étoiles et carnets v7',
    requires: () => [],
    apply(dir) {
      const db = new Database(path.join(dir, 'library.sqlite'));
      try {
        db.exec('PRAGMA busy_timeout=5000');
        // Code de schéma de l'application elle-même : la conversion est celle de Charly 8, éprouvée.
        db.transaction(() => {
          require('../reading-core').installSchema(db);
          require('../admin-module').installJournalSchema(db);
        })();
      } finally { db.close(); }
    }
  },
  {
    from: 2, to: 3, id: 'schema-2-vers-3',
    title: 'Comptes individuels, secrets, permissions et confidentialité (Charly 9)',
    requires: (dir, { admin }) => {
      const missing = [];
      if (!admin) missing.push('le nom du profil administrateur principal (option --admin)');
      if (!fs.existsSync(path.join(dir, 'operator.hash'))) missing.push('le fichier operator.hash (créé par « node scripts/operator.js <dossier> »)');
      return missing;
    },
    apply(dir, { admin }) { require('./v9-alpha2').migrate(dir, admin); }
  },
  {
    from: 3, to: 4, id: 'schema-3-vers-4',
    title: 'Thèmes des livres (Charly 9.1) : nouvelle table, aucune donnée existante modifiée',
    requires: () => [],
    apply(dir) {
      const db = new Database(path.join(dir, 'library.sqlite'));
      try {
        db.exec('PRAGMA busy_timeout=5000');
        db.transaction(() => {
          db.exec('CREATE TABLE IF NOT EXISTS charly_book_themes(book_id TEXT NOT NULL, theme TEXT NOT NULL, PRIMARY KEY(book_id, theme))');
          db.exec('CREATE INDEX IF NOT EXISTS idx_charly_book_themes ON charly_book_themes(theme)');
        })();
      } finally { db.close(); }
    }
  }
];

function openPair(dir) {
  const file = n => path.join(dir, n);
  if (!fs.existsSync(file('library.sqlite'))) return null;
  const l = new DatabaseSync(file('library.sqlite'), { readOnly: true });
  const v = fs.existsSync(file('videos.sqlite')) ? new DatabaseSync(file('videos.sqlite'), { readOnly: true }) : null;
  return { l, v, close() { l.close(); v?.close(); } };
}

function state(dir) {
  const pair = openPair(dir);
  if (!pair) return { empty: true };
  try { return { empty: false, ...detectPair(pair.l, pair.v) }; } finally { pair.close(); }
}

/** Plan de migration, sans aucune écriture (mode simulation). */
function plan(dir, { target = CURRENT_SCHEMA, admin } = {}) {
  const s = state(dir);
  if (s.empty) return { status: 'vierge', from: null, to: target, steps: [], blockers: [], message: 'Aucune base : installation vierge, rien à migrer.' };
  if (!s.compatible) throw new MigrationError('Migration refusée : ' + s.problems.join(' '), 'Vos bases n\'ont pas été modifiées. Conservez-les et signalez le problème avec ce message.');
  if (s.library.status !== 'known') throw new MigrationError('Migration refusée : base de bibliothèque non reconnue.');
  if (!s.videos) throw new MigrationError('Migration refusée : la base de la vidéothèque (videos.sqlite) est absente.',
    'Démarrez une fois votre version actuelle de Charly pour qu\'elle crée videos.sqlite, puis relancez la migration.');
  const from = s.library.schema;
  if (from > target) throw new MigrationError(`Ces bases (schéma ${from}) sont plus récentes que la version cible (schéma ${target}).`,
    'Utilisez une version de Charly au moins aussi récente que celle qui a créé ces bases. Ne rétrogradez jamais sans restaurer une sauvegarde.');
  const steps = STEPS.filter(st => st.from >= from && st.to <= target);
  const blockers = steps.flatMap(st => st.requires(dir, { admin }).map(m => `${st.id} : il manque ${m}`));
  return { status: steps.length ? 'à migrer' : 'à jour', from, to: target, steps: steps.map(st => ({ id: st.id, from: st.from, to: st.to, title: st.title })), blockers,
    message: describe(s.library) };
}

function record(dir, entry) {
  const db = new Database(path.join(dir, 'library.sqlite'));
  try {
    db.transaction(() => {
      const old = db.prepare('SELECT value FROM charly_meta WHERE key=?').get(HISTORY_KEY)?.value;
      const history = old ? JSON.parse(old) : [];
      history.push(entry);
      db.prepare(`INSERT INTO charly_meta(key,value) VALUES(?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value,updated_at=CURRENT_TIMESTAMP`)
        .run(HISTORY_KEY, JSON.stringify(history));
    })();
  } finally { db.close(); }
}

// Après la migration vers le schéma 3 (et les suivants) : vérifications explicites avant d'autoriser le démarrage en production.
function verifyAndMarkReady(dir) {
  const s = state(dir);
  if (!s.compatible || s.library.schema < 3 || s.videos?.schema < 3) throw new MigrationError('Vérification après migration échouée : ' + (s.problems?.join(' ') || describe(s.library)));
  const marker = JSON.parse(fs.readFileSync(path.join(dir, 'A2.1-MIGRATION.json'), 'utf8'));
  const db = new Database(path.join(dir, 'library.sqlite'));
  try {
    const { check } = require('./v9-alpha2');
    check(db.raw);
    const admins = db.prepare("SELECT count(*) n FROM charly_accounts WHERE role='admin' AND enabled=1 AND tombstone=0").get().n;
    if (marker.state !== 'complete' || admins !== 1) throw new MigrationError('Vérification après migration échouée : état de migration ou administrateur incohérent.');
    if (db.prepare("SELECT value FROM charly_meta WHERE key='alpha2_pair'").get()?.value !== marker.pair) throw new MigrationError('Vérification après migration échouée : paire de bases incohérente.');
    db.prepare(`INSERT INTO charly_meta(key,value) VALUES(?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value,updated_at=CURRENT_TIMESTAMP`).run(VERIFIED_KEY, marker.pair);
  } finally { db.close(); }
}

/**
 * Met les bases d'un dossier de données au niveau de schéma cible.
 * Charly doit être arrêté : la sauvegarde préalable n'est cohérente que sans écriture concurrente.
 */
async function upgrade(dir, { target = CURRENT_SCHEMA, admin, backupDir, simulation = false, softwareVersion, port, configFiles = [] } = {}) {
  dir = fs.realpathSync(dir);
  const p = plan(dir, { target, admin });
  if (simulation || !p.steps.length) return { ...p, simulation, applied: [], backup: null };
  if (p.blockers.length) throw new MigrationError('Migration impossible pour l\'instant : ' + p.blockers.join(' ; ') + '.', 'Complétez les éléments manquants, puis relancez. Aucune modification n\'a été faite.');
  if (!backupDir) throw new MigrationError('Un dossier de sauvegarde est obligatoire avant toute migration.');
  // Sauvegarde vérifiée, Charly obligatoirement arrêté (contrôle du port si connu).
  const { createBackup } = require('../backup');
  const backup = (await createBackup({ dataDir: dir, backupDir, label: 'avant-migration', port, requireStopped: true, configFiles })).path;
  const applied = [];
  for (const step of STEPS.filter(st => p.steps.some(x => x.id === st.id))) {
    try { step.apply(dir, { admin }); }
    catch (error) {
      throw new MigrationError(`Étape « ${step.title} » interrompue : ${error.message}`,
        `Arrêtez Charly et restaurez la sauvegarde « ${backup} » (./RESTAURER.sh). Ne relancez pas la migration sur ces bases.`);
    }
    const now = state(dir);
    if (!now.compatible || now.library.schema !== step.to) throw new MigrationError(`Après l'étape « ${step.title} », le schéma attendu (${step.to}) n'est pas atteint.`,
      `Restaurez la sauvegarde « ${backup} » vers un dossier neuf.`);
    const entry = { step: step.id, from: step.from, to: step.to, at: new Date().toISOString(), software: softwareVersion || require('../package.json').version };
    record(dir, entry);
    applied.push(entry);
  }
  // La marque de vérification est posée au passage au schéma 3 (comptes) ; une base déjà vérifiée la garde.
  if (p.from < 3 && p.to >= 3) verifyAndMarkReady(dir);
  return { ...p, simulation: false, applied, backup };
}

module.exports = { upgrade, plan, state, STEPS, CURRENT_SCHEMA, VERIFIED_KEY, HISTORY_KEY, MigrationError };
