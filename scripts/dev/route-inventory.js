#!/usr/bin/env node
'use strict';
// Inventaire statique des routes HTTP déclarées dans le code applicatif.
// Utilisé par tests/route-policy.test.js et pour générer docs/ALPHA2-PERMISSIONS-MATRIX.md.
// Usage : node scripts/dev/route-inventory.js --markdown > docs/ALPHA2-PERMISSIONS-MATRIX.md
const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.join(__dirname, '..', '..');
const METHODS = ['get', 'post', 'put', 'patch', 'delete'];

function appFiles() {
  return fs.readdirSync(ROOT).filter(f => f.endsWith('.js')).sort();
}

// Fichiers dont les routes sont installées par auth-gate.js avant la session : connexion (auth-gate.js)
// et aide en lecture seule (help.js, 9.2).
const PRE_SESSION = ['auth-gate.js', 'help.js'];
// Routes enregistrées via app.<méthode>('...'). Les routes de auth-gate.js sont
// installées avant la politique (connexion, avatars) : elles sont listées à part.
function routes() {
  const out = [];
  for (const file of appFiles()) {
    const lines = fs.readFileSync(path.join(ROOT, file), 'utf8').split('\n');
    lines.forEach((line, i) => {
      for (const m of line.matchAll(/\bapp\.(get|post|put|patch|delete)\(\s*(['"`])([^'"`]+)\2/g)) {
        out.push({ method: m[1].toUpperCase(), route: m[3], file, line: i + 1, preSession: PRE_SESSION.includes(file) });
      }
    });
  }
  return out;
}

// Middlewares non soumis à la politique par route (app.use, app.all, express.static...).
function middlewares() {
  const out = [];
  for (const file of appFiles()) {
    const lines = fs.readFileSync(path.join(ROOT, file), 'utf8').split('\n');
    lines.forEach((line, i) => {
      if (/\bapp\.(use|all|head|options|route)\(/.test(line) || /express\.static\(/.test(line))
        out.push({ file, line: i + 1, code: line.trim().slice(0, 140) });
    });
  }
  return out;
}

const OBJECT_RULES = [
  [/^\/cover\/|\/cover|covers?/, 'couverture'],
  [/poster/, 'affiche vidéo'],
  [/^\/api\/videos/, 'vidéo'],
  [/kindle/, 'Kindle'],
  [/export/, 'export'],
  [/^\/api\/(me|reading)/, 'carnet personnel'],
  [/^\/api\/family/, 'activité familiale'],
  [/^\/api\/(admin\/accounts|charly\/profiles|auth)/, 'compte'],
  [/^\/api\/books|^\/api\/series|^\/api\/authors/, 'livre'],
  [/^\/api\/(charly|admin|library|catalog|categories|styles)/, 'catalogue'],
];
const objectOf = route => (OBJECT_RULES.find(([re]) => re.test(route)) || [null, 'autre'])[1];

function testedRoutes() {
  const dir = path.join(ROOT, 'tests');
  const texts = [];
  const walk = d => { for (const e of fs.readdirSync(d, { withFileTypes: true })) {
    const f = path.join(d, e.name);
    if (e.isDirectory()) walk(f); else if (/\.(js|py)$/.test(e.name) && e.name !== 'route-policy.test.js') texts.push(fs.readFileSync(f, 'utf8'));
  } };
  walk(dir);
  return texts.join('\n');
}

function covered(route, corpus) {
  const prefix = route.split('/:')[0];
  return corpus.includes(prefix) && prefix.length > 5;
}

function markdown() {
  const policy = require(path.join(ROOT, 'route-policy.json'));
  const corpus = testedRoutes();
  const list = routes();
  const rows = list.filter(r => !r.preSession).map(r => {
    const key = r.method + ' ' + r.route;
    return `| ${r.method} | \`${r.route}\` | ${policy[key] || '**ABSENTE**'} | ${objectOf(r.route)} | ${covered(r.route, corpus) ? 'cité' : policy[key] === 'admin' ? 'rôle seul (boucle)' : '**aucun**'} | ${r.file}:${r.line} |`;
  });
  const pre = list.filter(r => r.preSession).map(r => `| ${r.method} | \`${r.route}\` | ${r.file}:${r.line} |`);
  const mw = middlewares().map(m => `| ${m.file}:${m.line} | \`${m.code.replace(/\|/g, '\\|')}\` |`);
  const uncovered = list.filter(r => !r.preSession && !covered(r.route, corpus) && policy[r.method + ' ' + r.route] !== 'admin').length;
  const roleOnly = list.filter(r => !r.preSession && !covered(r.route, corpus) && policy[r.method + ' ' + r.route] === 'admin').length;
  const counts = {};
  for (const r of list.filter(r => !r.preSession)) counts[policy[r.method + ' ' + r.route]] = (counts[policy[r.method + ' ' + r.route]] || 0) + 1;
  return `# Matrice des permissions HTTP — inventaire généré

> Généré par \`node scripts/dev/route-inventory.js --markdown\`. Ne pas modifier à la main.
> Ce document recense ce que le code déclare ; il ne prouve pas à lui seul que chaque contrôle est correct.

## Règles de la politique (permissions.js)

| Règle | Signification | Nombre de routes |
|---|---|---|
| admin | Session valide et rôle \`admin\`, sinon 403 | ${counts.admin || 0} |
| session | Session valide ; acteur imposé par le serveur (\`profile\`/\`target\` étrangers → 403). Le contrôle de l'objet est fait par le gestionnaire de la route | ${counts.session || 0} |
| export | Session ; permission \`export\` (défaut : refusé aux enfants) | ${counts.export || 0} |
| kindle | Session ; permission \`kindle\` (défaut : refusé aux enfants) | ${counts.kindle || 0} |
| kindle_inventory | Session ; permission \`kindle_inventory\` (défaut : refusé aux enfants) | ${counts.kindle_inventory || 0} |

Sans session : 401 pour \`/api/*\`, \`/cover/*\` et toute méthode autre que GET ; redirection vers \`/auth/login\` sinon.

## Routes soumises à la politique (${rows.length})

« Test » indique si le chemin est cité dans un test : ${uncovered} route(s) non admin jamais citée(s) ; ${roleOnly} route(s) admin vérifiée(s) uniquement par la boucle « enfant → 403 » de alpha2-http.test.js ; la vérification objet par objet est suivie dans docs/ALPHA2-VALIDATION.md.

| Méthode | Route | Règle | Objet | Test | Source |
|---|---|---|---|---|---|
${rows.join('\n')}

## Routes publiques installées avant la session (auth-gate.js : connexion ; help.js : aide en lecture seule)

| Méthode | Route | Source |
|---|---|---|
${pre.join('\n')}

## Middlewares hors politique par route (revue manuelle obligatoire)

| Source | Code |
|---|---|
${mw.join('\n')}
`;
}

module.exports = { routes, middlewares, objectOf, markdown };
if (require.main === module) process.stdout.write(process.argv.includes('--markdown') ? markdown() : JSON.stringify({ routes: routes(), middlewares: middlewares() }, null, 1) + '\n');
