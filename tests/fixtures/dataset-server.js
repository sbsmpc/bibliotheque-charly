'use strict';
// Démarre le vrai serveur sur un jeu de données construit par scripts/dev/build-dataset.js
// et fournit une requête HTTP authentifiée par membre de la famille fictive.
const path = require('node:path');
const { spawn } = require('node:child_process');

async function startDataset(dataset) {
  const env = { ...process.env, ...dataset.env };
  const server = spawn(process.execPath, ['server.js'], { cwd: path.join(__dirname, '..', '..'), env, stdio: ['ignore', 'pipe', 'pipe'] });
  let log = '';
  server.stdout.on('data', d => { log += d; }); server.stderr.on('data', d => { log += d; });
  const base = `http://127.0.0.1:${dataset.env.PORT}`;
  for (let i = 0; i < 300 && !/Synchronisation Calibre/.test(log); i++) {
    if (server.exitCode !== null) throw Error(log);
    await new Promise(r => setTimeout(r, 100));
  }
  const accounts = (await (await fetch(base + '/auth/avatars')).json()).accounts;
  const cookies = {};
  const as = async name => {
    if (!cookies[name]) {
      const member = dataset.family.find(f => f.name === name);
      const r = await fetch(base + '/auth/login', { method: 'POST', redirect: 'manual', headers: { Origin: base }, body: new URLSearchParams({ id: accounts.find(a => a.name === name).id, secret: member.secret }) });
      if (r.status !== 303) throw Error('Connexion refusée pour ' + name);
      cookies[name] = r.headers.get('set-cookie').split(';')[0];
    }
    const cookie = cookies[name];
    const call = async (method, url, body) => {
      const r = await fetch(base + url, { method, headers: { Cookie: cookie, ...(method === 'GET' ? {} : { Origin: base, 'Content-Type': 'application/json' }) }, body: body ? JSON.stringify(body) : undefined });
      let data = null; try { data = await r.json(); } catch {}
      return { status: r.status, data };
    };
    return { get: url => call('GET', url), post: (url, body) => call('POST', url, body ?? {}), put: (url, body) => call('PUT', url, body), patch: (url, body) => call('PATCH', url, body) };
  };
  const stop = () => new Promise(r => { if (server.exitCode !== null) return r(); server.once('exit', r); server.kill('SIGTERM'); });
  // Une modification de compte révoque ses sessions : il faut se reconnecter.
  const relogin = name => { delete cookies[name]; return as(name); };
  return { base, as, relogin, stop, log: () => log, pid: server.pid };
}
module.exports = { startDataset };
