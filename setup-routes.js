'use strict';
// Assistant de premier démarrage et diagnostic de l'administration (lots A3.10 et A3.11).
// Routes réservées à l'administrateur (route-policy.json). Aucune donnée de lecture d'un lecteur n'est lue :
// seuls des compteurs de comptes, de livres et de vidéos, et l'état technique de l'installation.
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const STEPS = ['bienvenue', 'comptes', 'enfants', 'bibliotheque', 'videotheque', 'confidentialite', 'sauvegardes'];
const KEY = 'first_run';

function readState(db) {
  try { return JSON.parse(db.prepare('SELECT value FROM charly_meta WHERE key=?').get(KEY)?.value || '{}'); } catch { return {}; }
}
function writeState(db, state) {
  db.prepare(`INSERT INTO charly_meta(key,value) VALUES(?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value,updated_at=CURRENT_TIMESTAMP`).run(KEY, JSON.stringify(state));
}

// Diagnostic exportable : chemins, compte système et identifiants remplacés par des marqueurs.
function anonymize(value, config) {
  const home = os.homedir();
  const user = (() => { try { return os.userInfo().username; } catch { return null; } })();
  const replacements = [
    [config.installDir, '<installation>'], [config.dataDir, '<données>'], [config.backupDir, '<sauvegardes>'],
    [config.calibreRoot, '<calibre>'], [config.videoRoot, '<vidéos>'], [config.exportRoot, '<exports>'], [config.cacheDir, '<cache>'],
    [config.configFile, '<configuration>'], [home, '~']
  ].filter(([p]) => p && p.length > 1).sort((a, b) => b[0].length - a[0].length);
  const scrub = s => {
    let out = String(s);
    for (const [p, mark] of replacements) out = out.split(p).join(mark);
    if (user && user.length > 2) out = out.replace(new RegExp(`\\b${user.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b`, 'g'), '<utilisateur>');
    return out.replace(/\b[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\b/gi, '<uuid>');
  };
  const walk = v => Array.isArray(v) ? v.map(walk) : v && typeof v === 'object' ? Object.fromEntries(Object.entries(v).map(([k, x]) => [k, walk(x)])) : typeof v === 'string' ? scrub(v) : v;
  return walk(value);
}

module.exports = function mountSetup(app, db, ctx) {
  const { config, videoDb } = ctx;
  const count = (sql, ...a) => { try { return db.prepare(sql).get(...a).n; } catch { return null; } };

  function context() {
    const { listBackups } = require('./backup');
    const last = (() => { try { return listBackups(config.backupDir).find(b => b.valid)?.manifest.createdAt || null; } catch { return null; } })();
    return {
      accounts: {
        total: count("SELECT count(*) n FROM charly_accounts WHERE tombstone=0"),
        pending: count("SELECT count(*) n FROM charly_accounts WHERE tombstone=0 AND enabled=0 AND role!='admin'"),
        children: count("SELECT count(*) n FROM charly_accounts WHERE tombstone=0 AND role='child'")
      },
      library: { calibreRoot: config.calibreRoot, found: fs.existsSync(path.join(config.calibreRoot, 'metadata.db')), books: count('SELECT count(*) n FROM books') },
      videos: { videoRoot: config.videoRoot, connected: fs.existsSync(config.videoRoot), count: (() => { try { return videoDb().prepare('SELECT count(*) n FROM videos').get().n; } catch { return null; } })() },
      backup: { backupDir: config.backupDir, last }
    };
  }

  app.get('/api/admin/setup', (req, res) => {
    const state = readState(db);
    const steps = Object.fromEntries(STEPS.map(s => [s, state.steps?.[s] || null]));
    res.json({ steps, order: STEPS, done: STEPS.every(s => steps[s]), context: context() });
  });

  app.put('/api/admin/setup/:step', (req, res) => {
    const { step } = req.params;
    const status = req.body?.status;
    if (!STEPS.includes(step) || !['fait', 'passé', null].includes(status)) return res.sendStatus(400);
    const state = readState(db);
    state.steps = { ...(state.steps || {}), [step]: status };
    state.updatedAt = new Date().toISOString();
    writeState(db, state);
    res.json({ ok: true });
  });

  async function report() {
    const { runDiagnostic } = require('./diagnostic');
    const { describeCurrent } = require('./config');
    const diagnostic = await runDiagnostic({ port: false, npm: false });
    const cfg = describeCurrent();
    return {
      generatedAt: new Date().toISOString(),
      charly: require('./package.json').version,
      node: process.versions.node,
      platform: `${process.platform} ${os.release()}`,
      uptimeSeconds: Math.round(process.uptime()),
      ok: diagnostic.ok, errors: diagnostic.errors, warnings: diagnostic.warnings,
      results: diagnostic.results.map(({ id, label, status, detail, solution }) => ({ id, label, status, detail, solution })),
      catalogue: {
        books: count('SELECT count(*) n FROM books'),
        hiddenBooks: count('SELECT count(*) n FROM books WHERE hidden=1'),
        staleCalibre: count('SELECT count(*) n FROM books WHERE stale_calibre=1'),
        videos: context().videos.count,
        accounts: context().accounts
      },
      configSources: cfg.sources,
      recentErrors: require('./recent-errors').list()
    };
  }

  app.get('/api/admin/diagnostic', async (req, res, next) => {
    try { res.json(await report()); } catch (error) { next(error); }
  });

  app.get('/api/admin/diagnostic/export', async (req, res, next) => {
    try {
      const { describeCurrent } = require('./config');
      const cfg = describeCurrent();
      const data = anonymize(await report(), { ...cfg.values, installDir: cfg.installDir, configFile: cfg.configFile });
      data.notice = 'Diagnostic anonymisé de Bibliothèque Charly : chemins, compte système et identifiants remplacés ; aucune donnée de lecture. Rien n\'est envoyé automatiquement : joignez ce fichier à un signalement si vous le souhaitez.';
      res.set('Content-Disposition', `attachment; filename="charly-diagnostic-${data.generatedAt.slice(0, 10)}.json"`);
      res.type('application/json').send(JSON.stringify(data, null, 2));
    } catch (error) { next(error); }
  });
};
module.exports.anonymize = anonymize;
module.exports.STEPS = STEPS;
