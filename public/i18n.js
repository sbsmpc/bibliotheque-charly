'use strict';
// Traduction de l'interface (9.2). Le français est la langue source : une phrase sans traduction reste
// en français, l'interface n'est jamais cassée par une traduction incomplète.
//
// - CharlyI18n.t('Livres') → « Books » en anglais ; t('{n} ouvrages', { n: 3 }) avec variables.
// - Les textes de la page sont traduits automatiquement, y compris ceux ajoutés plus tard par les
//   scripts (MutationObserver) : texte exact d'un nœud, et attributs aria-label, placeholder, title.
// - Jamais traduit : le texte d'un élément translate="no" (titres, auteurs, noms : les données) ; ses
//   attributes (infobulles, libellés d'accessibilité) restent traduits, ce sont des textes d'interface.
// - Dictionnaires : public/i18n/<langue>.js (window.CharlyI18nDict.<langue> = { "français": "traduction" }).
//   Une clé avec {variable} est un modèle : « {n} ouvrages » reconnaît « 12 ouvrages ».
(() => {
  const LANGS = { fr: 'Français', en: 'English' };
  const STORE = 'charly-lang';
  let lang = 'fr';
  try { lang = localStorage.getItem(STORE) || 'fr'; } catch {}
  if (!LANGS[lang]) lang = 'fr';

  const dicts = (window.CharlyI18nDict = window.CharlyI18nDict || {});
  let exact = null, patterns = null;
  const esc = s => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  function compile() {
    exact = new Map(); patterns = [];
    for (const [src, dst] of Object.entries(dicts[lang] || {})) {
      if (typeof dst !== 'string' || !dst) continue;
      exact.set(src, dst);   // t('{n} ouvrages', { n }) : clé modèle cherchée telle quelle
      if (!/\{\w+\}/.test(src)) continue;
      const names = [];
      const re = new RegExp('^' + esc(src).replace(/\\\{(\w+)\\\}/g, (m, n) => { names.push(n); return '(.+?)'; }) + '$');
      patterns.push({ re, names, dst, fixed: src.replace(/\{\w+\}/g, '').length });
    }
    // Le modèle le plus précis d'abord : « Mon année de lecture · {n} » avant « Mon année {n} ».
    patterns.sort((a, b) => b.fixed - a.fixed);
  }
  const fill = (s, vars) => s.replace(/\{(\w+)\}/g, (m, k) => (vars && k in vars ? String(vars[k]) : m));

  /** Traduit une phrase source (français), avec variables éventuelles. */
  function t(text, vars) {
    if (lang === 'fr') return fill(String(text), vars);
    if (!exact) compile();
    const hit = exact.get(String(text));
    return fill(hit !== undefined ? hit : String(text), vars);
  }
  /** Traduction d'un texte déjà composé (« 12 ouvrages »), par les modèles ; null sinon. */
  function translateText(text) {
    if (!exact) compile();
    const key = text.trim();
    if (!key) return null;
    let out = exact.get(key);
    if (out === undefined) {
      for (const p of patterns) {
        const m = p.re.exec(key);
        if (m) { const vars = {}; p.names.forEach((n, i) => { vars[n] = m[i + 1]; }); out = fill(p.dst, vars); break; }
      }
    }
    if (out === undefined) return null;
    const lead = text.match(/^\s*/)[0], trail = text.match(/\s*$/)[0];
    return lead + out + trail;
  }

  const ATTRS = ['aria-label', 'placeholder', 'title', 'alt'];
  const skip = el => !!(el && el.closest && el.closest('[translate="no"], script, style, textarea, code, pre'));
  const code = el => !!(el && el.closest && el.closest('script, style, textarea, code, pre'));
  function translateNode(node) {
    if (node.nodeType === 3) {
      if (skip(node.parentElement)) return;
      const out = translateText(node.nodeValue);
      if (out !== null && out !== node.nodeValue) node.nodeValue = out;
      return;
    }
    if (node.nodeType !== 1 || code(node)) return;
    for (const a of ATTRS) {
      const v = node.getAttribute(a);
      if (v) { const out = translateText(v); if (out !== null && out !== v) node.setAttribute(a, out); }
    }
    if (node.tagName === 'INPUT' && (node.type === 'button' || node.type === 'submit') && node.value) {
      const out = translateText(node.value); if (out !== null) node.value = out;
    }
    for (const child of node.childNodes) translateNode(child);
  }
  function start() {
    if (lang === 'fr') return;
    document.documentElement.lang = lang;
    translateNode(document.body);
    document.title = translateText(document.title) || document.title;
    new MutationObserver(records => {
      for (const r of records) {
        if (r.type === 'characterData') translateNode(r.target);
        else if (r.type === 'attributes') translateNode(r.target);
        else r.addedNodes.forEach(translateNode);
      }
    }).observe(document.body, { subtree: true, childList: true, characterData: true, attributes: true, attributeFilter: ATTRS });
  }

  function setLang(next) {
    if (!LANGS[next]) return;
    try { localStorage.setItem(STORE, next); } catch {}
    location.reload();
  }

  window.CharlyI18n = { t, setLang, translateText, get lang() { return lang; }, languages: LANGS };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start); else start();
})();
