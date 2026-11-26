'use strict';
// Relevé des erreurs serveur récentes, pour le diagnostic de l'administration (A3.11).
// N'enregistre que la méthode, la forme de la route, le code et l'heure : jamais de corps de requête,
// de paramètre, de message d'erreur ni d'identité. Conservé en mémoire seulement (perdu au redémarrage).
const MAX = 50;
const entries = [];

function record({ method, route, status }) {
  entries.push({ at: new Date().toISOString(), method, route: String(route || '?').slice(0, 120), status });
  if (entries.length > MAX) entries.splice(0, entries.length - MAX);
}

// Remplace les segments variables d'un chemin (identifiants, noms) par des marqueurs neutres.
function routeShape(req) {
  if (req.route?.path) return (req.baseUrl || '') + req.route.path;
  return req.path.split('/').map((seg, i) => i < 3 || /^[a-z-]+$/.test(seg) ? seg : ':valeur').join('/');
}

function middleware(req, res, next) {
  res.on('finish', () => { if (res.statusCode >= 500) record({ method: req.method, route: routeShape(req), status: res.statusCode }); });
  next();
}

const list = () => entries.slice().reverse();
module.exports = { middleware, record, list, routeShape };
