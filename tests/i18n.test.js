'use strict';
// Interface traduisible (9.2) : moteur de traduction et dictionnaires.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const PUB = path.join(__dirname, '..', 'public');
function load(lang) {
  const store = { 'charly-lang': lang };
  const window = {};
  const ctx = { window, localStorage: { getItem: k => store[k] ?? null, setItem() {} }, location: { reload() {} },
    document: { readyState: 'loading', addEventListener() {} } };
  vm.createContext(ctx);
  vm.runInContext(fs.readFileSync(path.join(PUB, 'i18n', 'en.js'), 'utf8'), ctx);
  vm.runInContext(fs.readFileSync(path.join(PUB, 'i18n.js'), 'utf8'), ctx);
  return window.CharlyI18n;
}
const dict = () => { const w = {}; vm.runInNewContext(fs.readFileSync(path.join(PUB, 'i18n', 'en.js'), 'utf8'), { window: w }); return w.CharlyI18nDict.en; };

test('Français par défaut : texte inchangé, variables remplies', () => {
  const i = load(null);
  assert.equal(i.lang, 'fr');
  assert.equal(i.t('Livres'), 'Livres');
  assert.equal(i.t('{n} ouvrages', { n: 3 }), '3 ouvrages');
});

test('Anglais : phrases exactes, modèles à variables, espaces gardés, phrases inconnues en français', () => {
  const i = load('en');
  assert.equal(i.t('Livres'), 'Books');
  assert.equal(i.t('{n} ouvrages', { n: 12 }), '12 works');
  assert.equal(i.translateText('  Accueil '), '  Home ');
  assert.equal(i.translateText('1 234 ouvrages'), '1 234 works');
  assert.equal(i.translateText('Charger 50 ouvrages de plus'), 'Load 50 more works');
  assert.equal(i.translateText('Une phrase pas encore traduite'), null);
  assert.equal(i.t('Une phrase pas encore traduite'), 'Une phrase pas encore traduite');
  assert.equal(load('xx').lang, 'fr', 'langue inconnue : français');
});

test('Dictionnaire anglais : valeurs non vides, mêmes variables, aucune clé orpheline', () => {
  const en = dict();
  const raw = ['index.html', 'login.html', 'login.js', ...fs.readdirSync(PUB).filter(f => f.endsWith('.js'))]
    .map(f => fs.readFileSync(path.join(PUB, f), 'utf8')).join('\n');
  // Accords écrits « ouvrage${n > 1 ? "s" : ""} » : on garde le singulier et le pluriel.
  const plural = /\$\{[^{}]*\?\s*["']s["']\s*:\s*["']["']\s*\}/g;
  const sources = [raw, raw.replace(plural, ''), raw.replace(plural, 's')].join('\n').replace(/\$\{[^{}]*\}/g, '{n}');
  const orphans = [];
  for (const [src, dst] of Object.entries(en)) {
    assert.ok(typeof dst === 'string' && dst.trim(), `traduction vide : ${src}`);
    const vars = s => (s.match(/\{\w+\}/g) || []).sort().join();
    assert.equal(vars(dst), vars(src), `variables différentes : ${src}`);
    // Chaque phrase source doit exister dans l'interface (sinon elle a changé : traduction à revoir).
    const pieces = src.split(/\{\w+\}/).map(p => p.trim()).filter(Boolean);
    const html = s => s.replace(/’/g, '&rsquo;');
    if (!pieces.every(p => sources.includes(p) || sources.includes(html(p)))) orphans.push(src);
  }
  assert.deepEqual(orphans, [], 'phrases du dictionnaire introuvables dans l’interface');
});
