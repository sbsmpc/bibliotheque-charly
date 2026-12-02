'use strict';
// Démarre le vrai serveur sur un jeu de données construit par scripts/dev/build-dataset.js
// et fournit une requête HTTP authentifiée par membre de la famille fictive.
const path = require('node:path');
const { spawn } = require('node:child_process');

// options.installDir : lancer Charly depuis un autre chemin (lien symbolique vers le dépôt, gardé tel
// quel par --preserve-symlinks) — par exemple un chemin qui traverse un dossier caché.
async function startDataset(dataset, { waitFor = 'index', installDir = null } = {}) {
  const env = { ...process.env, ...dataset.env };
  const repo = installDir || path.join(__dirname, '..', '..');
  const args = installDir ? ['--preserve-symlinks', '--preserve-symlinks-main', '--disable-warning=ExperimentalWarning', path.join(installDir, 'server.js')] : require('../../control').nodeArgs(repo);
  const server = spawn(process.execPath, args, { cwd: repo, env, stdio: ['ignore', 'pipe', 'pipe'] });
  let log = '';
  const base = `http://127.0.0.1:${dataset.env.PORT}`;
  server.stdout.on('data', d => { log += d; }); server.stderr.on('data', d => { log += d; });
  // Attente : fin de l'indexation (par défaut) ou simple disponibilité HTTP.
  const ready = async () => waitFor === 'index' ? /Synchronisation Calibre/.test(log) : await fetch(base + '/auth/avatars').then(r => r.ok, () => false);
  for (let i = 0; i < 300 && !(await ready()); i++) {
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
  const stop = () => require('./stop-server').stopServer(server, { cacheDir: dataset.env.CHARLY_CACHE_DIR, port: dataset.env.PORT });
  // Une modification de compte révoque ses sessions : il faut se reconnecter.
  const relogin = name => { delete cookies[name]; return as(name); };
  // Requête brute (corps non JSON, en-têtes choisis) avec la session d'un membre.
  const raw = async (name, url, init = {}) => { await as(name); return fetch(base + url, { ...init, headers: { Cookie: cookies[name], Origin: base, ...(init.headers || {}) } }); };
  const kill = () => new Promise(r => { if (server.exitCode !== null || server.signalCode) return r(); server.once('exit', r); server.kill('SIGKILL'); });
  return { base, as, relogin, stop, kill, raw, log: () => log, pid: server.pid };
}
module.exports = { startDataset };
