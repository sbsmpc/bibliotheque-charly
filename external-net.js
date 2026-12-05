'use strict';
// Requêtes vers Internet (couvertures, affiches, métadonnées).
//
// Toutes les requêtes sortantes de l'application passent par ce module :
//  - désactivation complète par le réglage externalMetadata (aucune requête émise) ;
//  - HTTPS uniquement, sans identifiants ni port explicite ;
//  - hôtes autorisés explicitement, y compris après chaque redirection ;
//  - refus des adresses locales, privées ou réservées (littérales ou résolues) ;
//  - délai maximal par requête et taille de réponse bornée ;
//  - nombre de requêtes simultanées limité.
// Seuls l'ISBN ou le titre recherché sont envoyés aux services ; aucun identifiant
// de profil, aucun chemin local, aucun cookie.

const dns = require('node:dns');
const net = require('node:net');
const fileSafety = require('./file-safety');

const USER_AGENT = 'BibliothequeCharly/9 (bibliotheque familiale locale)';
const DISABLED_MESSAGE = 'Les recherches sur Internet sont désactivées (réglage externalMetadata). Les fonctions locales restent disponibles.';

class ExternalError extends Error {
  constructor(message, code, status) { super(message); this.name = 'ExternalError'; this.code = code; this.status = status; }
}

function ipv4Private(ip) {
  const [a, b] = ip.split('.').map(Number);
  return a === 0 || a === 10 || a === 127 || a >= 224 ||
    (a === 100 && b >= 64 && b <= 127) || (a === 169 && b === 254) ||
    (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168) ||
    (a === 192 && b === 0) || (a === 198 && (b === 18 || b === 19));
}

// Vrai si l'adresse IP n'est pas une adresse publique routable.
function isPrivateAddress(address) {
  const ip = String(address || '').replace(/^\[|\]$/g, '').toLowerCase();
  const family = net.isIP(ip);
  if (family === 4) return ipv4Private(ip);
  if (family !== 6) return true;
  const mapped = ip.match(/^::ffff:(\d+\.\d+\.\d+\.\d+)$/);
  if (mapped) return ipv4Private(mapped[1]);
  if (ip === '::' || ip === '::1') return true;
  const first = parseInt(ip.split(':')[0] || '0', 16);
  return (first & 0xfe00) === 0xfc00 || (first & 0xffc0) === 0xfe80 || (first & 0xff00) === 0xff00 ||
    ip.startsWith('2001:db8') || ip.startsWith('::ffff:') || ip.startsWith('64:ff9b');
}

function hostAllowed(allowed, host) {
  if (typeof allowed === 'function') return !!allowed(host);
  return allowed.some(rule => rule.startsWith('*.') ? (host === rule.slice(2) || host.endsWith(rule.slice(1))) : host === rule);
}

function create(options = {}) {
  const fetcher = options.fetcher || fetch;
  const lookup = options.lookup || ((host) => dns.promises.lookup(host, { all: true, verbatim: true }));
  const enabled = typeof options.enabled === 'function' ? options.enabled : () => options.enabled !== false;
  const maxConcurrent = options.maxConcurrent || 4;
  const maxRedirects = options.maxRedirects ?? 3;
  let active = 0; const waiting = [];

  async function slot(task) {
    if (active >= maxConcurrent) await new Promise(resolve => waiting.push(resolve));
    active++;
    try { return await task(); } finally { active--; const next = waiting.shift(); if (next) next(); }
  }

  function assertEnabled() {
    if (!enabled()) throw new ExternalError(DISABLED_MESSAGE, 'EXTERNAL_DISABLED', 503);
  }

  async function checkTarget(target, allowed) {
    let url;
    try { url = target instanceof URL ? target : new URL(String(target)); } catch { throw new ExternalError('Adresse externe invalide', 'EXTERNAL_REFUSED', 400); }
    const host = url.hostname.toLowerCase().replace(/^\[|\]$/g, '');
    if (url.protocol !== 'https:' || url.username || url.password || url.port || !host || !hostAllowed(allowed, host))
      throw new ExternalError('Source externe non autorisée', 'EXTERNAL_REFUSED', 400);
    if (net.isIP(host)) {
      if (isPrivateAddress(host)) throw new ExternalError('Adresse du réseau local refusée', 'EXTERNAL_REFUSED', 400);
    } else {
      let addresses;
      try { addresses = await lookup(host); } catch { throw new ExternalError('Service externe injoignable (nom inconnu ou pas de connexion)', 'EXTERNAL_UNREACHABLE', 502); }
      const list = (Array.isArray(addresses) ? addresses : [addresses]).map(a => typeof a === 'string' ? a : a.address);
      if (!list.length || list.some(isPrivateAddress)) throw new ExternalError('Adresse du réseau local refusée', 'EXTERNAL_REFUSED', 400);
    }
    return url;
  }

  // Requête avec redirections suivies manuellement et revalidées à chaque saut.
  async function guardedFetch(target, allowed, init = {}) {
    assertEnabled();
    let url = await checkTarget(target, allowed);
    for (let hop = 0; ; hop++) {
      const response = await fetcher(url, { ...init, redirect: 'manual', headers: { 'User-Agent': USER_AGENT, ...(init.headers || {}) } });
      if (response.status < 300 || response.status >= 400 || response.status === 304) return response;
      const location = response.headers.get('location');
      await response.body?.cancel?.().catch(() => {});
      if (!location || hop >= maxRedirects) throw new ExternalError('Redirection refusée', 'EXTERNAL_REFUSED', 502);
      url = await checkTarget(new URL(location, url), allowed);
    }
  }

  async function readBounded(response, maxBytes) {
    if (Number(response.headers.get('content-length')) > maxBytes) throw new ExternalError('Réponse externe trop volumineuse', 'EXTERNAL_TOO_LARGE', 502);
    if (!response.body) return Buffer.alloc(0);
    const chunks = []; let size = 0;
    try {
      for await (const chunk of response.body) {
        size += chunk.length;
        if (size > maxBytes) throw new ExternalError('Réponse externe trop volumineuse', 'EXTERNAL_TOO_LARGE', 502);
        chunks.push(chunk);
      }
    } finally {
      if (!response.body.locked) await response.body.cancel().catch(() => {});
    }
    return Buffer.concat(chunks.map(c => Buffer.from(c)));
  }

  // Renvoie { status, ok, data } ; data vaut {} si la réponse n'est pas du JSON.
  // signal (facultatif) : interrompt la requête, par exemple quand l'administrateur arrête une recherche.
  function fetchJson(target, { allowed, timeout = 8000, maxBytes = 2_000_000, headers, signal } = {}) {
    if (!allowed) throw new Error('fetchJson : hôtes autorisés requis');
    return slot(async () => {
      signal?.throwIfAborted();
      const response = await guardedFetch(target, allowed, { signal: signal ? AbortSignal.any([AbortSignal.timeout(timeout), signal]) : AbortSignal.timeout(timeout), headers: { Accept: 'application/json', ...(headers || {}) } });
      const body = await readBounded(response, maxBytes);
      let data = {};
      try { data = JSON.parse(body.toString('utf8')); } catch {}
      return { status: response.status, ok: response.ok, data };
    });
  }

  // Vérifie qu'une image existe sans la télécharger (en-têtes uniquement).
  function probe(target, { allowed, timeout = 8000 } = {}) {
    return slot(async () => {
      const response = await guardedFetch(target, allowed, { signal: AbortSignal.timeout(timeout) });
      const result = { status: response.status, ok: response.ok, type: response.headers.get('content-type') || '', bytes: Number(response.headers.get('content-length') || 0) };
      await response.body?.cancel?.().catch(() => {});
      return result;
    });
  }

  // Téléchargement d'image : contrôles de file-safety (taille, MIME, signature)
  // plus ceux de ce module (activation, réseau local, redirections revalidées).
  function fetchImage(target, allowed, maxBytes = 3_000_000) {
    assertEnabled();
    return slot(() => fileSafety.fetchImage(String(target), host => hostAllowed(allowed, host), maxBytes,
      (url, init) => guardedFetch(url, allowed, { signal: init.signal })));
  }

  return { enabled: () => !!enabled(), assertEnabled, checkTarget, fetchJson, probe, fetchImage, stats: () => ({ active, waiting: waiting.length }) };
}

module.exports = { create, isPrivateAddress, hostAllowed, ExternalError, DISABLED_MESSAGE, USER_AGENT };
