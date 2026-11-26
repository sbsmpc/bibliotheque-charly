'use strict';
// Réponses d'erreur des routes (lot 3h). Une erreur prévue par le code (validation,
// droits, service externe) garde son message ; une erreur interne (SQLite, système de
// fichiers, bogue JavaScript) est consignée dans le journal du serveur avec une
// référence, et l'utilisateur reçoit un message générique portant cette référence.
// Le message interne n'est jamais renvoyé : il peut contenir des chemins ou du SQL.
const { randomBytes } = require('node:crypto');

const PUBLIC_NAMES = new Set(['Error', 'ExternalError', 'ConfigError']);

function isInternal(err) {
  if (!err || typeof err !== 'object' || !err.message) return true;
  if (err.code && !String(err.code).startsWith('EXTERNAL_')) return true; // ENOENT, SQLITE_BUSY…
  return !PUBLIC_NAMES.has(err.name);
}

function classify(err) {
  const declared = Number.isInteger(err?.status) && err.status >= 400 && err.status < 600 ? err.status : null;
  if (declared && declared < 500) return { status: declared, internal: false };
  if (declared && err?.name === 'ExternalError') return { status: declared, internal: false };
  if (!declared && !isInternal(err)) return { status: 400, internal: false };
  return { status: declared || 500, internal: true };
}

function send(res, err, context = '') {
  const { status, internal } = classify(err);
  if (res.headersSent) return;
  if (!internal) return res.status(status).json({ ok: false, error: err.message });
  const ref = randomBytes(3).toString('hex');
  const req = res.req;
  console.error(`[erreur ${ref}] ${req?.method || ''} ${req?.route?.path || req?.path || ''}${context ? ' — ' + context : ''} :`, err);
  res.status(status).json({ ok: false, error: `Erreur interne du serveur (référence ${ref}). Le détail est dans le journal de Charly.`, reference: ref });
}

// Gestionnaire asynchrone : une promesse rejetée est transmise à Express au lieu
// d'arrêter le serveur (Express 4 ne le fait pas lui-même).
function wrap(handler) {
  if (typeof handler !== 'function' || handler.length >= 4) return handler;
  return function (req, res, next) {
    try {
      const result = handler.call(this, req, res, next);
      if (result && typeof result.then === 'function') result.catch(next);
    } catch (error) { next(error); }
  };
}

module.exports = { send, classify, isInternal, wrap };
