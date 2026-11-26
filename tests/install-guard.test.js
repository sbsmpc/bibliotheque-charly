'use strict';
// Garde-fous issus de la première migration réelle : services systemd, occupant du port.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const guard = require('../install-guard');

function charly(dir, name = 'bibliotheque-charly', version = '9.0.0') {
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, 'package.json'), JSON.stringify({ name, version, description: 'Bibliothèque Charly' }));
  fs.writeFileSync(path.join(dir, 'server.js'), '');
}

test('services systemd qui lancent Charly : repérés, avec conseil adapté', t => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'charly services '));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const units = path.join(root, 'systemd', 'user');
  fs.mkdirSync(path.join(units, 'default.target.wants'), { recursive: true });
  const old = path.join(root, 'www', 'calibre_intranet_bibliotheque'), current = path.join(root, 'maison', 'application');
  charly(old, 'calibre-intranet-bibliotheque', '8.3.1'); charly(current);
  fs.writeFileSync(path.join(units, 'calibre-bibliotheque.service'), `[Service]\nWorkingDirectory=${old}\nExecStart=/usr/bin/node server.js\nRestart=always\nEnvironment=PORT=3030\n`);
  fs.symlinkSync(path.join(units, 'calibre-bibliotheque.service'), path.join(units, 'default.target.wants', 'calibre-bibliotheque.service'));
  fs.writeFileSync(path.join(units, 'courrier.service'), '[Service]\nWorkingDirectory=/opt/autre\nExecStart=/usr/bin/node app.js\n');
  const found = guard.charlyServices(current, { dirs: [{ dir: units, scope: 'user' }] });
  assert.deepEqual(found.map(s => [s.unit, s.enabled, s.restart, s.port, s.sameInstall]), [['calibre-bibliotheque.service', true, 'always', 3030, false]]);
  const w = guard.serviceWarnings(current, found, 3030);
  assert.equal(w.length, 1);
  assert.match(w[0], /systemctl --user disable --now calibre-bibliotheque\.service/);
  assert.match(w[0], /service-installer --au-demarrage/);
  assert.deepEqual(guard.serviceWarnings(current, found, 3040), [], 'autre port : pas de conflit');
});

test('occupant du port : processus, dossier et service lus dans /proc', t => {
  const proc = fs.mkdtempSync(path.join(os.tmpdir(), 'charly proc '));
  t.after(() => fs.rmSync(proc, { recursive: true, force: true }));
  fs.mkdirSync(path.join(proc, '76751'));
  fs.writeFileSync(path.join(proc, '76751', 'cmdline'), '/usr/bin/node\0server.js\0');
  fs.symlinkSync('/var/www/calibre_intranet_bibliotheque', path.join(proc, '76751', 'cwd'));
  fs.writeFileSync(path.join(proc, '76751', 'cgroup'), '0::/user.slice/user-1000.slice/user@1000.service/app.slice/calibre-bibliotheque.service\n');
  const run = () => ({ stdout: 'LISTEN 0 511 *:3030 *:* users:(("node",pid=76751,fd=27))\n' });
  const h = guard.portHolder(3030, { run, proc });
  if (process.platform !== 'linux') return;
  assert.deepEqual(h, { pid: 76751, command: '/usr/bin/node server.js', cwd: '/var/www/calibre_intranet_bibliotheque', unit: 'calibre-bibliotheque.service', scope: 'user' });
  const d = guard.describeHolder(3030, h);
  assert.match(d.message, /76751.*calibre_intranet_bibliotheque.*calibre-bibliotheque\.service/);
  assert.match(d.solution, /systemctl --user stop calibre-bibliotheque\.service/);
  assert.equal(guard.portHolder(3030, { run: () => ({ stdout: '' }), proc }), null);
  assert.match(guard.describeHolder(3030, null).solution, /CHARLY\.sh arreter/);
  const plain = guard.describeHolder(3030, { pid: 12, command: 'node server.js', cwd: '/tmp/x', unit: null });
  assert.match(plain.solution, /kill 12/);
});
