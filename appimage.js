'use strict';
// AppImage (9.2) : Charly en un seul fichier pour Linux, Node.js compris.
// Ce module contient la logique du lanceur (scripts/appimage-start.js) :
// - première ouverture : petite page « Premier démarrage » (création de l'administrateur), protégée
//   par un jeton à usage unique transmis au navigateur dans l'adresse (après #, jamais envoyé au réseau) ;
// - ouvertures suivantes : mise à niveau des données si besoin (sauvegarde d'abord), puis démarrage ;
// - jamais sur les données d'une installation classique : celle-ci garde la main.
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const http = require('node:http');
const crypto = require('node:crypto');

const ROOT = __dirname;
const MARKER = 'appimage';          // fichier posé à côté de config.json : configuration créée par l'AppImage
const PORTS = Array.from({ length: 21 }, (_, i) => 3030 + i);

class AppImageError extends Error { constructor(message, solution) { super(message); this.solution = solution; } }

function paths({ env = process.env, home = os.homedir() } = {}) {
  const { platformDirs } = require('./config');
  const dirs = platformDirs({ env, home });
  const configFile = env.CHARLY_CONFIG || path.join(dirs.config, 'config.json');
  return { dirs, configFile, marker: path.join(path.dirname(configFile), MARKER) };
}

/**
 * Ce que doit faire le lanceur : 'ouvrir' (Charly répond déjà), 'demarrer', 'premier' (aucune
 * configuration), ou une AppImageError quand une installation classique existe.
 */
async function situation({ env = process.env, home = os.homedir(), responds = require('./control').responds } = {}) {
  const p = paths({ env, home });
  if (fs.existsSync(p.configFile)) {
    const { loadConfig } = require('./config');
    const config = loadConfig({ env, home, configFile: p.configFile, installDir: ROOT }).values;
    if (await responds(config.port)) return { action: 'ouvrir', config, ...p };
    if (!fs.existsSync(p.marker)) throw new AppImageError(
      `Charly est déjà installé sur cet ordinateur (configuration « ${p.configFile} »), mais il n'est pas démarré.`,
      'Démarrez cette installation-là : dans son dossier, ./CHARLY.sh ouvrir (ou le lanceur du menu). L\'AppImage ne s\'en sert pas, pour ne jamais faire tourner deux versions sur les mêmes données.');
    return { action: 'demarrer', config, ...p };
  }
  const installer = require('./installer');
  const defaults = installer.defaultsFor({ env, home });
  const existing = installer.detectExisting(defaults.dataDir);
  if (existing.kind !== 'vierge') throw new AppImageError(
    `Le dossier des données « ${defaults.dataDir} » contient déjà une bibliothèque Charly, sans configuration.`,
    'Pour reprendre ces données, utilisez l\'installateur de l\'archive (./INSTALLER.sh). L\'AppImage ne démarre que sur un dossier vide, pour ne rien mélanger.');
  if (installer.detectInstallDir(defaults.installDir).kind === 'existante') throw new AppImageError(
    `Une installation classique de Charly existe déjà dans « ${defaults.installDir} ».`,
    'Utilisez-la (./CHARLY.sh ouvrir dans ce dossier), ou désinstallez-la d\'abord (./DESINSTALLER.sh, vos données sont gardées).');
  return { action: 'premier', defaults, ...p };
}

async function freePort({ isRunning = require('./backup').isRunning, except = [] } = {}) {
  for (const port of PORTS) if (!except.includes(port) && !(await isRunning(port))) return port;
  throw new AppImageError('Aucun port libre entre 3030 et 3050.', 'Fermez un programme qui en utilise un, puis relancez.');
}

// ------------------------------------------------------------------ premier démarrage
const esc = s => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
function page(defaults) {
  const libs = defaults.calibreCandidates || [];
  const options = libs.map((l, i) => `<label class="choice"><input type="radio" name="calibre" value="${esc(l.dir)}"${i ? '' : ' checked'}> ${esc(l.dir)}</label>`).join('')
    + `<label class="choice"><input type="radio" name="calibre" value=""${libs.length ? '' : ' checked'}> Un autre dossier :</label>`
    + `<input id="autre" name="autre" type="text" aria-label="Autre dossier Calibre" placeholder="${esc(path.join(os.homedir(), 'Calibre Library'))}">`;
  return `<!doctype html>
<html lang="fr"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>Premier démarrage · Bibliothèque Charly</title>
<style>
body{margin:0;background:#f4f5f7;color:#191c26;font:16px/1.55 ui-sans-serif,system-ui,sans-serif}
main{max-width:36rem;margin:6vh auto;background:#fff;border:1px solid #e1e4ea;border-radius:14px;padding:2rem}
h1{margin:0 0 .5rem;font-size:1.7rem}p.lead{color:#4f5566}fieldset{border:1px solid #e1e4ea;border-radius:10px;margin:1.2rem 0;padding:.8rem 1rem}
legend{font-weight:700;padding:0 .3rem}label{display:block;margin:.6rem 0 .2rem;font-weight:600}.choice{font-weight:400;margin:.3rem 0}
input[type=text],input[type=password]{width:100%;box-sizing:border-box;font:inherit;padding:.55rem .7rem;border:2px solid #4f5566;border-radius:8px}
button{font:inherit;font-weight:700;background:#a8234f;color:#fff;border:0;border-radius:10px;padding:.7rem 1.2rem;cursor:pointer}
.hint{font-size:.9rem;color:#4f5566;margin:.2rem 0}#etat{min-height:1.5em;font-weight:600}#etat.erreur{color:#b42318}
:focus-visible{outline:3px solid #3d6fd8;outline-offset:2px}
</style><script src="/premier-demarrage.js" defer></script></head>
<body><main>
<h1>Bienvenue dans Charly</h1>
<p class="lead">Encore une minute : créez le compte de l'administrateur, celui qui range la bibliothèque, puis indiquez où sont vos livres. Les autres comptes de la famille se créent ensuite dans Charly.</p>
<form id="form" novalidate>
<fieldset><legend>L'administrateur</legend>
<label for="nom">Nom</label><input id="nom" name="nom" type="text" autocomplete="username" required maxlength="60" value="Admin">
<label for="mdp">Mot de passe</label><input id="mdp" name="mdp" type="password" autocomplete="new-password" required minlength="12" maxlength="1024" aria-describedby="mdpAide">
<p class="hint" id="mdpAide">Au moins 12 caractères. Une phrase fait très bien l'affaire : « la tarte aux pommes du dimanche ».</p>
<label for="mdp2">Le même, encore une fois</label><input id="mdp2" name="mdp2" type="password" autocomplete="new-password" required>
</fieldset>
<fieldset><legend>Votre bibliothèque Calibre</legend>
<p class="hint">Charly lit ce dossier sans jamais le modifier. Vous pourrez le changer plus tard.</p>
${options}
</fieldset>
<label class="choice"><input type="checkbox" name="menu" checked> Ajouter « Bibliothèque Charly » au menu des applications</label>
<p><button type="submit">Créer ma bibliothèque</button></p>
<p id="etat" role="status" aria-live="polite"></p>
</form>
<p class="hint">Tout reste sur cet ordinateur : Charly n'a besoin d'aucun compte en ligne. <a href="https://github.com/sbsmpc/bibliotheque-charly" rel="noopener noreferrer">Bibliothèque Charly</a>, logiciel libre (AGPL-3.0).</p>
</main></body></html>`;
}
const script = target => `'use strict';
const cible = 'http://127.0.0.1:${target}';
const jeton = new URLSearchParams(location.hash.slice(1)).get('jeton') || '';
history.replaceState(null, '', location.pathname);
const form = document.getElementById('form'), etat = document.getElementById('etat');
const say = (t, err) => { etat.textContent = t; etat.className = err ? 'erreur' : ''; };
form.addEventListener('submit', async e => {
  e.preventDefault();
  const f = new FormData(form);
  if (f.get('mdp') !== f.get('mdp2')) return say('Les deux mots de passe sont différents.', true);
  const calibre = f.get('calibre') || f.get('autre');
  form.querySelector('button').disabled = true;
  say('Création de la bibliothèque… (une minute au plus)');
  try {
    const r = await fetch('/premier-demarrage', { method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ jeton, nom: f.get('nom'), motDePasse: f.get('mdp'), calibre, menu: f.get('menu') === 'on' }) });
    const d = await r.json().catch(() => ({}));
    if (!r.ok) throw Error(d.error || 'Erreur ' + r.status);
    say('C\\u2019est prêt ! Charly démarre…');
    for (let i = 0; i < 120; i++) {
      await new Promise(ok => setTimeout(ok, 500));
      // Charly démarre sur son propre port : une réponse, même opaque, suffit à savoir qu'il est prêt.
      try { await fetch(cible + '/auth/avatars', { mode: 'no-cors' }); location.href = cible + '/auth/login'; return; } catch {}
    }
    say('Charly tarde à démarrer : rechargez cette page dans un instant.', true);
  } catch (err) { say(err.message, true); form.querySelector('button').disabled = false; }
});`;

/**
 * Serveur du premier démarrage, sur un port à lui (`port`), distinct de celui de Charly (`target`) :
 * l'installation peut ainsi vérifier que le port de Charly est libre. `create(choices)` fait
 * l'installation (injectable pour les tests). Rend { url, done: Promise<résultat de create>, close() }.
 */
function firstRunServer({ port, target, defaults, create, token = crypto.randomBytes(24).toString('base64url') }) {
  const hosts = ['127.0.0.1:' + port, 'localhost:' + port];
  let busy = false, finished = null;
  let resolveDone;
  const done = new Promise(r => { resolveDone = r; });
  const base = require('./security-headers').headers({ externalImages: false });
  const headers = { ...base, 'Cache-Control': 'no-store',
    'Content-Security-Policy': base['Content-Security-Policy'].replace("connect-src 'self'", `connect-src 'self' http://127.0.0.1:${target}`) };
  const send = (res, status, type, body) => { res.writeHead(status, { ...headers, 'Content-Type': type }); res.end(body); };
  const json = (res, status, data) => send(res, status, 'application/json; charset=utf-8', JSON.stringify(data));
  const server = http.createServer((req, res) => {
    if (!hosts.includes(req.headers.host)) return send(res, 403, 'text/plain', 'Interdit');
    const url = new URL(req.url, 'http://' + req.headers.host);
    if (req.method === 'GET' && (url.pathname === '/' || url.pathname === '/premier-demarrage')) return send(res, 200, 'text/html; charset=utf-8', page(defaults));
    if (req.method === 'GET' && url.pathname === '/premier-demarrage.js') return send(res, 200, 'text/javascript; charset=utf-8', script(target));
    if (req.method !== 'POST' || url.pathname !== '/premier-demarrage') return send(res, 404, 'text/plain', 'Introuvable');
    if (req.headers.origin !== 'http://' + req.headers.host) return json(res, 403, { error: 'Origine refusée.' });
    let body = '';
    req.setEncoding('utf8');
    req.on('data', d => { body += d; if (body.length > 8192) req.destroy(); });
    req.on('end', async () => {
      let data;
      try { data = JSON.parse(body); } catch { return json(res, 400, { error: 'Requête illisible.' }); }
      const given = Buffer.from(String(data.jeton || '')), expected = Buffer.from(token);
      if (given.length !== expected.length || !crypto.timingSafeEqual(given, expected))
        return json(res, 403, { error: 'Lien de premier démarrage invalide : relancez l\'AppImage et utilisez la page qu\'elle ouvre.' });
      if (finished) return json(res, 409, { error: 'La bibliothèque est déjà créée.' });
      if (busy) return json(res, 409, { error: 'Création déjà en cours.' });
      const problems = require('./installer').validateAdmin(data.nom, data.motDePasse);
      const calibre = String(data.calibre || '').trim();
      if (!calibre || !path.isAbsolute(calibre.replace(/^~(?=$|\/)/, os.homedir()))) problems.push('dossier Calibre : indiquez un chemin complet (/home/…)');
      if (problems.length) return json(res, 400, { error: problems.join(' ; ') });
      busy = true;
      try {
        finished = await create({ adminName: data.nom.trim(), adminPassword: data.motDePasse, calibreRoot: calibre.replace(/^~(?=$|\/)/, os.homedir()), menu: data.menu === true });
        json(res, 200, { ok: true });
        resolveDone(finished);
      } catch (error) {
        json(res, 400, { error: error.message + (error.solution ? ' ' + error.solution : '') });
      } finally { busy = false; }
    });
  });
  return new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(port, '127.0.0.1', () => resolve({
      url: `http://127.0.0.1:${port}/premier-demarrage#jeton=${token}`, token, done,
      close: () => new Promise(r => { server.closeAllConnections?.(); server.close(() => r()); })
    }));
  });
}

/** Installation de la première ouverture : configuration, bases, administrateur, dans les dossiers habituels. */
async function createLibrary({ defaults, port, choice, paths: p, env = process.env }) {
  const installer = require('./installer');
  const choices = { ...defaults, installDir: ROOT, port, adminName: choice.adminName, adminPassword: choice.adminPassword, calibreRoot: choice.calibreRoot, configFile: p.configFile };
  delete choices.calibreCandidates;
  const plan = await installer.plan(choices);
  // Le port est occupé par la page du premier démarrage elle-même, et ce n'est pas un problème.
  plan.problems = plan.problems.filter(x => !x.startsWith(`le port ${port} `));
  // L'AppImage est en lecture seule et contient déjà ses composants.
  const result = await installer.apply(plan, { env, steps: { installDependencies() {} } });
  fs.writeFileSync(p.marker, `Configuration créée par l'AppImage de Bibliothèque Charly le ${new Date().toISOString()}.\n`, { mode: 0o600 });
  if (choice.menu) installLauncher({ env });
  return result;
}

// ------------------------------------------------------------------ menu des applications
const desktopArg = v => '"' + String(v).replace(/[\\"`$]/g, m => '\\' + m).replace(/%/g, '%%') + '"';
function desktopEntry({ appimage, icon }) {
  return `[Desktop Entry]
Type=Application
Version=1.0
Name=Bibliothèque Charly
Comment=La bibliothèque de la famille
Exec=${desktopArg(appimage)}
Icon=${icon}
Terminal=false
Categories=Office;Education;
X-Charly-AppImage=true
`;
}
function installLauncher({ env = process.env, home = os.homedir() } = {}) {
  if (!env.APPIMAGE) return { installed: false, reason: 'pas lancé depuis une AppImage' };
  const data = env.XDG_DATA_HOME || path.join(home, '.local', 'share');
  const icon = path.join(data, 'icons', 'hicolor', 'scalable', 'apps', 'bibliotheque-charly.svg');
  fs.mkdirSync(path.dirname(icon), { recursive: true });
  fs.copyFileSync(path.join(ROOT, 'public', 'charly-icon.svg'), icon);
  const file = path.join(data, 'applications', 'bibliotheque-charly.desktop');
  // Un lanceur d'une installation classique n'est jamais remplacé.
  if (fs.existsSync(file) && !/X-Charly-AppImage=true/.test(fs.readFileSync(file, 'utf8'))) return { installed: false, reason: 'lanceur existant' };
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, desktopEntry({ appimage: env.APPIMAGE, icon: 'bibliotheque-charly' }));
  return { installed: true, file };
}

// ------------------------------------------------------------------ arrêt
/** Arrête le Charly lancé par une AppImage (processus reconnu à sa variable CHARLY_APPIMAGE). */
async function stopRunning(config, { timeout = 15000 } = {}) {
  const { readRuntime } = require('./control');
  const rt = readRuntime(config.cacheDir);
  if (!rt?.pid) return { stopped: false, message: 'Charly n\'est pas démarré.' };
  let environ = '', cmdline = '';
  try { environ = fs.readFileSync(`/proc/${rt.pid}/environ`, 'utf8'); cmdline = fs.readFileSync(`/proc/${rt.pid}/cmdline`, 'utf8'); } catch { return { stopped: false, message: 'Charly n\'est pas démarré.' }; }
  if (!environ.split('\0').includes('CHARLY_APPIMAGE=1') || !/server\.js/.test(cmdline))
    throw new AppImageError('Le Charly démarré n\'a pas été lancé par l\'AppImage.', 'Arrêtez-le depuis son installation : ./CHARLY.sh arreter.');
  process.kill(rt.pid, 'SIGTERM');
  for (const until = Date.now() + timeout; Date.now() < until;) {
    try { process.kill(rt.pid, 0); } catch { return { stopped: true, pid: rt.pid }; }
    await new Promise(r => setTimeout(r, 100));
  }
  throw new AppImageError(`Charly (processus ${rt.pid}) ne s'est pas arrêté.`, `Patientez, ou forcez : kill ${rt.pid}.`);
}

module.exports = { situation, freePort, firstRunServer, createLibrary, installLauncher, desktopEntry, stopRunning, paths, page, AppImageError, MARKER };
