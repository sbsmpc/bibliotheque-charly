'use strict';
// RC 1 — en-têtes de sécurité (unitaires, sans dépendances).
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { headers, csp } = require('../security-headers');

test('CSP : scripts du seul site, aucun script en ligne ni évaluation', () => {
  const policy = Object.fromEntries(csp().split('; ').map(d => { const [k, ...v] = d.split(' '); return [k, v]; }));
  assert.deepEqual(policy['script-src'], ["'self'"]);
  assert.deepEqual(policy['object-src'], ["'none'"]);
  assert.deepEqual(policy['frame-ancestors'], ["'none'"]);
  assert.deepEqual(policy['base-uri'], ["'none'"]);
  assert.ok(!csp().includes("'unsafe-eval'"));
  assert.ok(!policy['script-src'].includes("'unsafe-inline'"));
  assert.ok(policy['img-src'].includes('https://static.tvmaze.com'));
  assert.ok(!csp({ externalImages: false }).includes('https://'), 'aucun hôte externe si les recherches sont coupées');
});

test('En-têtes complémentaires', () => {
  const h = headers();
  assert.equal(h['X-Frame-Options'], 'DENY');
  assert.equal(h['X-Content-Type-Options'], 'nosniff');
  assert.equal(h['Referrer-Policy'], 'no-referrer');
  assert.equal(h['Cross-Origin-Opener-Policy'], 'same-origin');
  assert.match(h['Permissions-Policy'], /camera=\(\).*microphone=\(\).*geolocation=\(\)/);
});

test('Pages HTML sans script en ligne ni gestionnaire d\'événement en attribut', () => {
  const fs = require('node:fs'), path = require('node:path');
  const dir = path.join(__dirname, '..', 'public');
  for (const f of fs.readdirSync(dir).filter(f => f.endsWith('.html'))) {
    const html = fs.readFileSync(path.join(dir, f), 'utf8');
    assert.doesNotMatch(html, /<script(?![^>]*\bsrc=)[^>]*>/i, f + ' : script en ligne');
    assert.doesNotMatch(html, /\son[a-z]+\s*=\s*["']/i, f + ' : attribut on…');
    assert.doesNotMatch(html, /javascript:/i, f + ' : lien javascript:');
  }
});
