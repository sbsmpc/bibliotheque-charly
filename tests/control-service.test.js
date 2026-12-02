'use strict';
// Le service systemd d'une installation n'est jamais piloté depuis une autre copie de Charly (essai,
// tests) : « arrêter » une copie ne doit pas arrêter le Charly de la famille.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const control = require('../control');

test('Service systemd : reconnu seulement pour son propre dossier d’installation', { skip: process.platform !== 'linux' && 'Linux uniquement' }, async t => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'charly service 100% '));
  const saved = process.env.XDG_CONFIG_HOME;
  t.after(() => { if (saved === undefined) delete process.env.XDG_CONFIG_HOME; else process.env.XDG_CONFIG_HOME = saved; fs.rmSync(root, { recursive: true, force: true }); });
  process.env.XDG_CONFIG_HOME = path.join(root, 'config');
  const famille = path.join(root, 'famille 100%'), essai = path.join(root, 'essai');
  for (const d of [famille, essai]) fs.mkdirSync(d);
  fs.mkdirSync(path.dirname(control.unitPath()), { recursive: true });
  fs.writeFileSync(control.unitPath(), control.serviceUnit({ installDir: famille }));
  assert.equal(control.serviceFor(famille), true);
  assert.equal(control.serviceFor(essai), false);
  const s = await control.status({ installDir: essai, config: { port: 1, cacheDir: path.join(root, 'cache') } });
  assert.equal(s.service.installed, false, 'le service de la famille n’est pas celui de l’essai');
  // Arrêter l'essai (qui ne tourne pas) ne touche pas au service : aucun appel à systemctl.
  const r = await control.stop({ installDir: essai, config: { port: 1, cacheDir: path.join(root, 'cache') } });
  assert.equal(r.stopped, false);
});
