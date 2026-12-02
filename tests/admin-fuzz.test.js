'use strict';
// K-05 (9.1) : chaque route d'administration reçoit, en tant qu'administrateur, des identifiants
// inexistants ou malveillants et des corps mal formés. Attendu : un refus propre (4xx), un
// traitement normal, ou 503 « Internet désactivé » (le test tourne sans Internet) ; jamais d'erreur
// serveur (500), jamais d'arrêt du serveur.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { build } = require('../scripts/dev/build-dataset');
const { startDataset } = require('./fixtures/dataset-server');
const policy = require('../route-policy.json');

const bad = async r => r.status >= 500 && !(r.status === 503 && /désactivées/.test(await r.clone().text()));
const IDS = ['inexistant', '..%2F..%2Fetc%2Fpasswd', '%27%3B--'];
const BODIES = [
  {},
  { ids: 'x', id: 5, bookId: [], title: {}, series: null, author: 7, categories: 'x', styles: {}, mapping: [], children: 'x', fixes: [{}], themes: 'x', batchId: {}, target: [], sources: 'x', volume: 'abc', expected: -1 },
  { ids: Array.from({ length: 2000 }, (_, i) => String(i)), changes: { title: 'x'.repeat(5000), hidden: 'peut-être' }, mapping: { a: { genre: 'inventé' } }, fixes: [{ id: 'x', changes: [{ field: 'title', from: 'a', to: 'b' }] }] },
  { name: '', role: 'dieu', secret: '1', bookId: '../../etc/passwd', year: 'demain', child: 'Admin', category: '<script>', newName: '', action: 'supprimer-tout', data: 'x'.repeat(10000) }
];

test('Routes d’administration : entrées invalides refusées proprement, jamais d’erreur 500', { timeout: 10 * 60 * 1000 }, async t => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'charly fuzz admin '));
  const ds = await build({ livres: 30, videos: 6, sortie: root, graine: 53 });
  ds.env.CHARLY_EXTERNAL_METADATA = 'non';
  const s = await startDataset(ds);
  t.after(() => s.stop());
  t.after(() => fs.rmSync(root, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 }));
  const errors = [];
  // Une route qui ne répond pas est signalée par son nom (délai de 30 s), au lieu de bloquer tout le test.
  const raw = async (url, init) => {
    try { return await s.raw('Admin', url, { ...init, signal: AbortSignal.timeout(30000) }); }
    catch (e) { errors.push(`${init?.method || 'GET'} ${url} → pas de réponse en 30 s (${e.name})`); return null; }
  };
  const routes = Object.entries(policy).filter(([, rule]) => rule === 'admin').map(([k]) => k.split(' '));
  for (const [method, route] of routes) {
    const urls = route.includes(':') ? IDS.map(id => route.replace(/:[a-z]+/gi, id)) : [route];
    for (const url of urls) {
      if (method === 'GET') {
        for (const qs of ['?profile=Admin', '?profile=Admin&q=%27%22%3C%3E&limit=-1&offset=abc&page=1e9&type=%00&sort=__proto__&dir=x&issue=constructor']) {
          const r = await raw(url + qs);
          if (r && await bad(r)) errors.push(`${method} ${url}${qs} → ${r.status} ${(await r.text()).slice(0, 120)}`);
        }
        continue;
      }
      for (const body of BODIES) {
        const r = await raw(url, { method, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ profile: 'Admin', ...body }) });
        if (r && await bad(r)) errors.push(`${method} ${url} ${JSON.stringify(body).slice(0, 80)} → ${r.status} ${(await r.text()).slice(0, 160)}`);
      }
      // Corps qui n'est pas du JSON.
      const r = await raw(url, { method, headers: { 'Content-Type': 'application/json' }, body: '{pas du json' });
      if (r && await bad(r)) errors.push(`${method} ${url} (JSON invalide) → ${r.status}`);
    }
  }
  assert.equal((await s.raw('Admin', '/api/auth/me')).status, 200, 'serveur toujours debout');
  assert.deepEqual(errors, [], errors.join('\n'));
});
