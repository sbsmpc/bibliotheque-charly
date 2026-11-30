'use strict';
/* Sauvegardes automatiques (v9.0.0-rc.3).

   - Une sauvegarde « automatique » par jour, faite par Charly lui-même, à chaud : les deux bases
     sont copiées dans un même instantané (backup.js), puis vérifiées.
   - Première vérification quelques minutes après le démarrage, puis toutes les heures : un
     ordinateur éteint la nuit est sauvegardé dans la journée, sans horaire à régler.
   - Rotation : les 7 dernières sauvegardes automatiques, plus une par semaine pendant 4 semaines.
     Seules les sauvegardes automatiques valides sont supprimées ; les sauvegardes manuelles, celles
     d'avant migration ou mise à jour et les sauvegardes illisibles ne sont jamais touchées.
   - L'état (dernière sauvegarde, dernière erreur) est donné à l'administrateur dans la Gestion. */

const fs = require('node:fs');
const path = require('node:path');
const { createBackup } = require('./backup');

// Liste rapide : lit seulement les manifestes. La vérification complète (empreintes de chaque
// fichier) est faite à la création ; la refaire à chaque affichage de la Gestion coûterait cher.
function listBackups(backupDir) {
  if (!fs.existsSync(backupDir)) return [];
  return fs.readdirSync(backupDir, { withFileTypes: true })
    .filter(e => e.isDirectory() && !e.name.startsWith('.'))
    .map(e => {
      const dir = path.join(backupDir, e.name);
      try {
        const manifest = JSON.parse(fs.readFileSync(path.join(dir, 'manifest.json'), 'utf8'));
        if (manifest.format !== 'charly-sauvegarde' || !manifest.createdAt) throw Error('format');
        return { path: dir, name: e.name, valid: true, manifest };
      } catch { return { path: dir, name: e.name, valid: false }; }
    })
    .sort((a, b) => (b.manifest?.createdAt || '').localeCompare(a.manifest?.createdAt || ''));
}

const DAY = 24 * 3600 * 1000;
const KEEP_DAILY = 7, KEEP_WEEKLY = 4;
const STALE_DAYS = 3;   // au-delà, la Gestion affiche un rappel

// Semaine ISO (année-semaine) d'une date, pour garder une sauvegarde par semaine.
function isoWeek(date) {
  const d = new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate()));
  const day = d.getUTCDay() || 7;
  d.setUTCDate(d.getUTCDate() + 4 - day);
  const year = d.getUTCFullYear();
  return `${year}-${Math.ceil(((d - Date.UTC(year, 0, 1)) / DAY + 1) / 7)}`;
}

/** Sauvegardes automatiques à supprimer, parmi une liste triée de la plus récente à la plus ancienne. */
function toPrune(list, { keepDaily = KEEP_DAILY, keepWeekly = KEEP_WEEKLY } = {}) {
  const auto = list.filter(b => b.valid && b.manifest?.label === 'automatique' && b.name.startsWith('charly-automatique-'));
  const daily = auto.slice(0, keepDaily);
  const keep = new Set(daily.map(b => b.path));
  const weeks = new Set(daily.map(b => isoWeek(new Date(b.manifest.createdAt))));
  let weekly = 0;
  // Liste de la plus récente à la plus ancienne : la première rencontrée d'une semaine est la plus récente.
  for (const b of auto.slice(keepDaily)) {
    const w = isoWeek(new Date(b.manifest.createdAt));
    if (weekly < keepWeekly && !weeks.has(w)) { weeks.add(w); keep.add(b.path); weekly++; }
  }
  return auto.filter(b => !keep.has(b.path));
}

function createAutoBackup({ dataDir, backupDir, configFiles = () => [], port, enabled = true, now = () => Date.now(),
  firstDelay = 5 * 60 * 1000, interval = 3600 * 1000, log = console } = {}) {
  const state = { enabled, running: false, lastError: null, lastErrorAt: null, lastRunAt: null };
  let timer = null;

  function summary() {
    const list = listBackups(backupDir);
    const valid = list.filter(b => b.valid);
    const last = valid[0] || null, lastAuto = valid.find(b => b.manifest.label === 'automatique') || null;
    const age = last ? now() - Date.parse(last.manifest.createdAt) : null;
    return {
      enabled: state.enabled, running: state.running, backupDir,
      count: valid.length, invalid: list.length - valid.length,
      last: last && { name: last.name, label: last.manifest.label, createdAt: last.manifest.createdAt, mode: last.manifest.mode },
      lastAutomatic: lastAuto && { name: lastAuto.name, createdAt: lastAuto.manifest.createdAt },
      lastError: state.lastError, lastErrorAt: state.lastErrorAt,
      stale: !last || age > STALE_DAYS * DAY,
      staleDays: STALE_DAYS
    };
  }

  /** Fait une sauvegarde automatique, puis la rotation. `force` ignore l'âge de la dernière. */
  async function run({ force = false } = {}) {
    if (state.running) return { skipped: 'en cours' };
    const lastAuto = listBackups(backupDir).find(b => b.valid && b.manifest.label === 'automatique');
    if (!force && lastAuto && now() - Date.parse(lastAuto.manifest.createdAt) < DAY - 10 * 60 * 1000) return { skipped: 'récente' };
    state.running = true; state.lastRunAt = new Date(now()).toISOString();
    try {
      const make = () => createBackup({ dataDir, backupDir, label: 'automatique', port, configFiles: configFiles() });
      let r;
      // Deux sauvegardes dans la même seconde portent le même nom : on attend la seconde suivante.
      try { r = await make(); }
      catch (error) { if (!/porte déjà ce nom/.test(error.message)) throw error; await new Promise(res => setTimeout(res, 1100)); r = await make(); }
      const pruned = [];
      for (const b of toPrune(listBackups(backupDir))) { fs.rmSync(b.path, { recursive: true, force: true }); pruned.push(b.name); }
      state.lastError = null; state.lastErrorAt = null;
      log.info?.(`Sauvegarde automatique : ${path.basename(r.path)}${pruned.length ? ` (${pruned.length} ancienne(s) retirée(s))` : ''}`);
      return { path: r.path, name: path.basename(r.path), pruned };
    } catch (error) {
      state.lastError = error.message + (error.hint ? ' ' + error.hint : '');
      state.lastErrorAt = new Date(now()).toISOString();
      log.warn?.('Sauvegarde automatique impossible : ' + state.lastError);
      throw error;
    } finally { state.running = false; }
  }

  function start() {
    if (!state.enabled || timer) return;
    const tick = () => run().catch(() => {});
    timer = setTimeout(function loop() { tick(); timer = setTimeout(loop, interval); timer.unref?.(); }, firstDelay);
    timer.unref?.();
  }
  function stop() { clearTimeout(timer); timer = null; }

  return { run, start, stop, summary, state };
}

module.exports = { createAutoBackup, toPrune, isoWeek, KEEP_DAILY, KEEP_WEEKLY, STALE_DAYS };
