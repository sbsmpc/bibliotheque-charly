'use strict';
// Lot 1c — contrôles statiques de la politique des routes (sans démarrer le serveur).
// Les contrôles dynamiques (acteurs réels, objets d'autrui) sont dans alpha2-http.test.js.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { routes, middlewares, markdown } = require('../scripts/dev/route-inventory');
const policy = require('../route-policy.json');

const ROOT = path.join(__dirname, '..');
const declared = routes().filter(r => !r.preSession);
const keys = declared.map(r => r.method + ' ' + r.route);

test('chaque route du code a une règle, et chaque règle une route', () => {
  assert.deepEqual(keys.filter(k => !policy[k]), [], 'routes sans règle');
  assert.deepEqual(Object.keys(policy).filter(k => !keys.includes(k)), [], 'règles sans route');
  assert.deepEqual(keys.filter((k, i) => keys.indexOf(k) !== i), [], 'routes déclarées deux fois');
});

test('les règles utilisées sont connues de permissions.js', () => {
  const allowed = ['admin', 'session', 'export', 'kindle', 'kindle_inventory'];
  assert.deepEqual(Object.entries(policy).filter(([, rule]) => !allowed.includes(rule)), []);
});

test('les routes d\'administration exigent le rôle admin', () => {
  const weak = Object.entries(policy).filter(([k, rule]) => /^\w+ \/api\/admin\//.test(k) && rule !== 'admin');
  assert.deepEqual(weak, []);
  for (const k of ['POST /api/charly/profiles', 'DELETE /api/charly/profiles/:name', 'POST /api/admin/accounts/:id/reset-secret'])
    assert.equal(policy[k], 'admin', k);
});

test('aucun middleware nouveau sans revue : liste figée', () => {
  // Toute modification de cette liste doit être justifiée dans docs/ALPHA2-VALIDATION.md.
  const reviewed = [
    ['auth-gate.js', 'app.use((req, res, next) => {'],            // Host/Origin, en-têtes, OPTIONS
    ['auth-gate.js', 'app.use((req,res,next) => {'],              // session obligatoire au-delà de /auth/*
    ['server.js', 'app.use(express.json({ limit: "2mb" }));'],
    ['server.js', 'app.use(require("./recent-errors").middleware);'], // n'observe que le code de réponse (lot 2h)
    ['server.js', "app.use('/api/upload-cover',(req,res,next)=>req.actor?.role==='admin'?next():res.sendStatus(403),"],
    ['server.js', 'app.use(express.static(path.join(__dirname, "public")));'], // après la session
    ['server.js', 'app.use((error,req,res,next)=>{']               // gestionnaire d'erreurs
  ];
  assert.deepEqual(middlewares().map(m => [m.file, m.code]), reviewed);
});

test('ordre d\'installation : session et politique avant toute route ou fichier statique', () => {
  const lines = fs.readFileSync(path.join(ROOT, 'server.js'), 'utf8').split('\n');
  const at = re => lines.findIndex(l => re.test(l)) + 1;
  const gate = at(/installGate\(app/), policyLine = at(/installPolicy\(app/), staticLine = at(/express\.static\(/);
  assert.ok(gate > 0 && policyLine > gate, 'politique installée après la session');
  assert.ok(staticLine > policyLine, 'fichiers statiques servis après la session');
  const early = declared.filter(r => r.file === 'server.js' && r.line < policyLine);
  assert.deepEqual(early, [], 'route déclarée avant la politique');
  for (const [i, l] of lines.entries()) if (/install\w*Module\(app|require\('\.\/account-routes'\)\(/.test(l))
    assert.ok(i + 1 > policyLine, 'module installé avant la politique : ligne ' + (i + 1));
});

test('les routes publiques avant session se limitent à la connexion et à l’aide en lecture seule', () => {
  const pre = routes().filter(r => r.preSession).map(r => r.method + ' ' + r.route).sort();
  assert.deepEqual(pre, ['GET /aide', 'GET /aide/:page', 'GET /aide/aide.css', 'GET /aide/aide.js', 'GET /aide/charly-icon.svg', 'GET /aide/images/:name', 'GET /aide/recherche.json',
    'GET /auth/avatars', 'GET /auth/login', 'GET /auth/login.js', 'POST /auth/arret', 'POST /auth/login', 'POST /auth/logout']);
  // L'aide ne lit que la documentation livrée avec Charly : aucune base, aucun compte, aucune écriture.
  const src = fs.readFileSync(path.join(ROOT, 'help.js'), 'utf8');
  assert.doesNotMatch(src, /\bdb\b|prepare\(|writeFile|req\.(body|query)/);
});

test('la matrice documentée correspond au code', () => {
  const doc = fs.readFileSync(path.join(ROOT, 'docs', 'ALPHA2-PERMISSIONS-MATRIX.md'), 'utf8');
  assert.equal(doc, markdown(), 'Régénérer : node scripts/dev/route-inventory.js --markdown > docs/ALPHA2-PERMISSIONS-MATRIX.md');
});
