'use strict';
// Niveau des journaux (réglage logLevel, lot 3h) : erreur < avertissement < info < debug.
// Les fonctions console de niveau inférieur au seuil deviennent muettes ; console.error
// reste toujours actif. Ajoute l'heure à chaque ligne.
const LEVELS = { erreur: 0, avertissement: 1, info: 2, debug: 3 };
const METHODS = { error: 0, warn: 1, log: 2, info: 2, debug: 3 };

// Sous systemd (INVOCATION_ID défini), le journal date déjà chaque ligne : pas d'heure en double.
function apply(level, target = console, clock = process.env.INVOCATION_ID ? null : () => new Date().toISOString()) {
  const threshold = LEVELS[level] ?? LEVELS.info;
  for (const [method, rank] of Object.entries(METHODS)) {
    const original = target['__charly_' + method] || target[method];
    target['__charly_' + method] = original;
    target[method] = rank > threshold ? () => {} : clock ? (...args) => original.call(target, clock(), ...args) : (...args) => original.apply(target, args);
  }
  return threshold;
}

module.exports = { apply, LEVELS };
