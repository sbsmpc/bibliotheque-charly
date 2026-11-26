'use strict';
// En-têtes de sécurité de toutes les réponses (RC 1, audit OWASP A05).
// - CSP : scripts du seul site (aucun script en ligne, aucune évaluation de code) ; styles en ligne
//   tolérés (attributs style et <style> générés par l'interface) ; images du site, plus, si les
//   recherches Internet sont autorisées, les hôtes d'affiches proposées à l'administrateur.
// - Pas d'affichage dans un cadre d'un autre site, pas de fuite d'adresse (Referrer-Policy).
// - Capteurs et périphériques du navigateur désactivés (Permissions-Policy).
const POSTER_PREVIEW_HOSTS = ['https://static.tvmaze.com', 'https://*.mzstatic.com', 'https://upload.wikimedia.org', 'https://thumb.wikimedia.org'];

function csp({ externalImages = true } = {}) {
  return [
    "default-src 'self'",
    "script-src 'self'",
    "style-src 'self' 'unsafe-inline'",
    "img-src 'self' data: blob:" + (externalImages ? ' ' + POSTER_PREVIEW_HOSTS.join(' ') : ''),
    "font-src 'self'",
    "connect-src 'self'",
    "media-src 'self' blob:",
    "object-src 'none'",
    "base-uri 'none'",
    "form-action 'self'",
    "frame-ancestors 'none'"
  ].join('; ');
}

function headers(options) {
  return {
    'Content-Security-Policy': csp(options),
    'X-Content-Type-Options': 'nosniff',
    'Referrer-Policy': 'no-referrer',
    'X-Frame-Options': 'DENY',
    'Cross-Origin-Opener-Policy': 'same-origin',
    'Cross-Origin-Resource-Policy': 'same-origin',
    'Permissions-Policy': 'camera=(), microphone=(), geolocation=(), payment=(), usb=(), serial=(), bluetooth=(), hid=(), interest-cohort=()'
  };
}

module.exports = { headers, csp, POSTER_PREVIEW_HOSTS };
