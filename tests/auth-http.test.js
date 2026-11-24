'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const http = require('node:http');
const express = require('express');
const { hashPassword, installGate } = require('../auth-gate');

test('Protection HTTP et cycle de session', async (t) => {
  const dir = fs.mkdtempSync(
    path.join(os.tmpdir(), 'charly-auth-test-')
  );

  const password = 'test-password-12345';
  const app = express();
  const server = http.createServer(app);

  t.after(async () => {
    if (server.listening) {
      await new Promise(resolve => server.close(resolve));
    }
    fs.rmSync(dir, { recursive: true, force: true });
  });

  fs.writeFileSync(
    path.join(dir, 'operator.hash'),
    hashPassword(password),
    { mode: 0o600 }
  );

  await new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(0, '127.0.0.1', resolve);
  });

  const port = server.address().port;
  const base = `http://127.0.0.1:${port}`;

  installGate(app, dir, port);

  app.get('/', (req, res) => res.send('Charly'));
  app.get('/api/books', (req, res) => res.json([]));

  const request = (url, options = {}) =>
    fetch(base + url, {
      ...options,
      redirect: 'manual'
    });

  const login = value => request('/auth/login', {
    method: 'POST',
    headers: {
      Origin: base,
      'Content-Type': 'application/x-www-form-urlencoded'
    },
    body: new URLSearchParams({ password: value })
  });

  let cookie;

  await t.test('Page privee inaccessible sans session', async () => {
    const r = await request('/');
    assert.equal(r.status, 303);
    assert.equal(r.headers.get('location'), '/auth/login');
  });

  await t.test('API inaccessible sans session', async () => {
    assert.equal((await request('/api/books')).status, 401);
  });

  await t.test('Page de connexion accessible', async () => {
    const r = await request('/auth/login');
    assert.equal(r.status, 200);
    assert.equal(r.headers.get('cache-control'), 'no-store');
  });

  await t.test('Host externe refuse', async () => {
    const status = await new Promise((resolve, reject) => {
      http.get(base, {
        headers: { Host: 'example.org' }
      }, res => {
        res.resume();
        resolve(res.statusCode);
      }).on('error', reject);
    });
    assert.equal(status, 403);
  });

  await t.test('Origin externe refusee', async () => {
    const r = await request('/auth/login', {
      method: 'POST',
      headers: { Origin: 'https://example.org' }
    });
    assert.equal(r.status, 403);
  });

  await t.test('POST sans Origin refuse', async () => {
    assert.equal((await request('/auth/login', {
      method: 'POST'
    })).status, 403);
  });

  await t.test('Mot de passe incorrect refuse', async () => {
    assert.equal((await login('incorrect')).status, 401);
  });

  await t.test('Limitation des tentatives', async () => {
    assert.equal((await login(password)).status, 429);
  });

  await new Promise(resolve => setTimeout(resolve, 2100));

  await t.test('Connexion valide et protection du cookie', async () => {
    const r = await login(password);
    assert.equal(r.status, 303);

    const header = r.headers.get('set-cookie');
    assert.ok(header);
    assert.match(header, /HttpOnly/i);
    assert.match(header, /SameSite=Strict/i);
    assert.match(header, /Max-Age=28800/i);
    assert.match(header, /Path=\//i);

    cookie = header.split(';')[0];
    assert.match(cookie, /^charly_session=[a-f0-9]{64}$/);
  });

  await t.test('Session valide : page accessible', async () => {
    assert.equal((await request('/', {
      headers: { Cookie: cookie }
    })).status, 200);
  });

  await t.test('Session valide : API accessible', async () => {
    const r = await request('/api/books', {
      headers: { Cookie: cookie }
    });
    assert.equal(r.status, 200);
    assert.deepEqual(await r.json(), []);
  });

  await t.test('Cookie falsifie refuse', async () => {
    const r = await request('/api/books', {
      headers: {
        Cookie: 'charly_session=' + '0'.repeat(64)
      }
    });
    assert.equal(r.status, 401);
  });

  await t.test('Deconnexion depuis une origine externe refusee', async () => {
    const r = await request('/auth/logout', {
      method: 'POST',
      headers: {
        Cookie: cookie,
        Origin: 'https://example.org'
      }
    });
    assert.equal(r.status, 403);
  });

  await t.test('Deconnexion valide', async () => {
    const r = await request('/auth/logout', {
      method: 'POST',
      headers: { Cookie: cookie, Origin: base }
    });
    assert.equal(r.status, 303);
  });

  await t.test('Ancienne session revoquee sur la page', async () => {
    assert.equal((await request('/', {
      headers: { Cookie: cookie }
    })).status, 303);
  });

  await t.test('Ancienne session revoquee sur API', async () => {
    assert.equal((await request('/api/books', {
      headers: { Cookie: cookie }
    })).status, 401);
  });
});

test('Demarrage refuse sans empreinte operateur valide', () => {
  const dir = fs.mkdtempSync(
    path.join(os.tmpdir(), 'charly-auth-invalid-')
  );

  try {
    assert.throws(() => installGate(express(), dir, 3030));

    fs.writeFileSync(
      path.join(dir, 'operator.hash'),
      'invalid'
    );

    assert.throws(
      () => installGate(express(), dir, 3030),
      /Identifiant opérateur invalide/
    );
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});
