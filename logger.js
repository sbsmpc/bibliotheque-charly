'use strict';
// Niveau des journaux (réglage logLevel, lot 3h) : erreur < avertissement < info < debug.
// Les fonctions console de niveau inférieur au seuil deviennent muettes ; console.error
// reste toujours actif. Ajoute l'heure à chaque ligne.
const LEVELS = { erreur: 0, avertissement: 1, info: 2, debug: 3 };
const METHODS = { error: 0, warn: 1, log: 2, info: 2, debug: 3 };

// Sortie envoyée directement au journal systemd (JOURNAL_STREAM = périphérique:inode de
// stderr) : le journal date déjà chaque ligne, pas d'heure en double. La variable seule ne
// suffit pas : elle est héritée par les programmes lancés depuis un service.
function toJournal(env = process.env) {
  if (!env.JOURNAL_STREAM) return false;
  try { const st = require('node:fs').fstatSync(2); return env.JOURNAL_STREAM === `${st.dev}:${st.ino}`; } catch { return false; }
}
function apply(level, target = console, clock = toJournal() ? null : () => new Date().toISOString()) {
  const threshold = LEVELS[level] ?? LEVELS.info;
  for (const [method, rank] of Object.entries(METHODS)) {
    const original = target['__charly_' + method] || target[method];
    target['__charly_' + method] = original;
    target[method] = rank > threshold ? () => {} : clock ? (...args) => original.call(target, clock(), ...args) : (...args) => original.apply(target, args);
  }
  return threshold;
}

module.exports = { apply, LEVELS, toJournal };
