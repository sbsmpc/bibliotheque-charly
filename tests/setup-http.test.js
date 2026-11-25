'use strict';
// Lot 2h — routes de l'assistant et du diagnostic : réservées à l'admin, sans donnée privée.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { makeFixture, start, secret, pin } = require('./fixtures/alpha2-server');

test('Assistant et diagnostic : accès, persistance, aucune donnée privée', async t => {
  const fixture = await makeFixture();
  let server;
  t.after(async () => { if (server) await server.stop(); fixture.cleanup(); });
  server = await start(fixture);
  const request = (p, { method = 'GET', cookie, body } = {}) => fetch(server.origin + p, { method, redirect: 'manual',
    headers: { ...(cookie ? { Cookie: cookie } : {}), ...(method === 'GET' ? {} : { Origin: server.origin }), ...(body && !(body instanceof URLSearchParams) ? { 'Content-Type': 'application/json' } : {}) },
    body: body instanceof URLSearchParams ? body : body ? JSON.stringify(body) : undefined });
  const login = async (k, v) => (await request('/auth/login', { method: 'POST', body: new URLSearchParams({ id: fixture.ids[k], secret: v }) })).headers.get('set-cookie').split(';')[0];
  const admin = await login('Admin', secret), child = await login('Jeune', pin), adult = await login('Adulte', secret);
  for (const c of [child, adult]) for (const p of ['/api/admin/setup', '/api/admin/diagnostic', '/api/admin/diagnostic/export'])
    assert.equal((await request(p, { cookie: c })).status, 403, p);
  assert.equal((await request('/api/admin/setup/comptes', { method: 'PUT', cookie: child, body: { status: 'fait' } })).status, 403);
  let setup = await (await request('/api/admin/setup', { cookie: admin })).json();
  assert.equal(setup.done, false);
  assert.equal(setup.context.accounts.pending, 0);
  assert.equal((await request('/api/admin/setup/inconnue', { method: 'PUT', cookie: admin, body: { status: 'fait' } })).status, 400);
  assert.equal((await request('/api/admin/setup/comptes', { method: 'PUT', cookie: admin, body: { status: 'bizarre' } })).status, 400);
  for (const s of setup.order) assert.equal((await request('/api/admin/setup/' + s, { method: 'PUT', cookie: admin, body: { status: s === 'videotheque' ? 'passé' : 'fait' } })).status, 200);
  assert.equal((await request('/api/admin/accounts', { method: 'POST', cookie: admin, body: { name: 'Mamie', role: 'adult' } })).status, 201);
  setup = await (await request('/api/admin/setup', { cookie: admin })).json();
  assert.equal(setup.done, true);
  assert.equal(setup.steps.videotheque, 'passé');
  assert.equal(setup.context.accounts.pending, 1, 'nouveau compte en attente de secret');
  const diag = await (await request('/api/admin/diagnostic', { cookie: admin })).json();
  assert.ok(diag.results.some(r => r.id === 'db:schema' && r.status === 'ok'));
  assert.ok(!JSON.stringify(diag).includes('secret historique'), 'aucun commentaire privé');
  const exp = await request('/api/admin/diagnostic/export', { cookie: admin });
  assert.match(exp.headers.get('content-disposition'), /attachment; filename="charly-diagnostic-/);
  const text = await exp.text();
  assert.ok(!text.includes(fixture.root), 'aucun chemin local');
  for (const name of ['Adulte', 'Jeune', 'Mamie', 'secret historique']) assert.ok(!text.includes(name), name);
  assert.match(text, /<données>/);
});
