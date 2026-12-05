'use strict';
// Lot 3f — audit automatique d'accessibilité (axe-core, règles WCAG 2.0/2.1/2.2 A et AA)
// et affichage sur petit écran (aucun défilement horizontal à 320 et 360 px de large),
// pour chaque rôle et chaque vue principale.
// axe-core est un outil de test installé à part en CI (npm install --no-save axe-core).
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { chromium } = require('playwright');
const { makeFixture, start, secret, pin } = require('../fixtures/alpha2-server');

const AXE = require.resolve('axe-core/axe.min.js');
const TAGS = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'];
const VIEWS = ['accueil', 'livre', 'bd', 'series', 'unread', 'all', 'kindle'];
const VIEWPORTS = { bureau: { width: 1280, height: 800 }, mobile: { width: 360, height: 740 }, zoom400: { width: 320, height: 640 } };

async function audit(page, where, report) {
  // Attendre la fin des animations d'ouverture : axe mesure les couleurs à l'instant présent.
  await page.waitForFunction(() => document.getAnimations().every(a => a.playState !== 'running' || a.effect?.getComputedTiming().iterations === Infinity), null, { timeout: 3000 }).catch(() => {});
  await page.addScriptTag({ path: AXE });
  const result = await page.evaluate(tags => window.axe.run(document, { runOnly: { type: 'tag', values: tags }, resultTypes: ['violations'] }), TAGS);
  for (const v of result.violations)
    report.push(`${where} | ${v.id} (${v.impact}) ×${v.nodes.length} | ${v.nodes.slice(0, 3).map(n => n.target.join(' ')).join(' ; ')} | ${(v.nodes[0].any[0] || v.nodes[0].all[0] || v.nodes[0].none[0] || {}).message || ''}`);
}
async function overflow(page, where, report) {
  const r = await page.evaluate(() => {
    const w = document.documentElement.clientWidth;
    const wide = [...document.querySelectorAll('body *')].filter(e => {
      const b = e.getBoundingClientRect(); const s = getComputedStyle(e);
      return b.width > 0 && b.right > w + 1 && s.position !== 'fixed' && !e.closest('[hidden],dialog:not([open])') && !e.closest('*[style*="overflow"]');
    }).slice(0, 3).map(e => (e.id ? '#' + e.id : e.tagName.toLowerCase() + (e.className && typeof e.className === 'string' ? '.' + e.className.trim().split(/\s+/)[0] : '')) + ' ' + Math.round(e.getBoundingClientRect().right));
    return { scroll: document.scrollingElement.scrollWidth, width: w, wide };
  });
  if (r.scroll > r.width + 1) report.push(`${where} | défilement horizontal ${r.scroll} > ${r.width} | ${r.wide.join(' ; ')}`);
}
// Bouton de navigation réellement atteignable (sur mobile : barre d'onglets ou menu à ouvrir).
async function goView(page, view) {
  const inView = async () => {
    for (const b of await page.locator(`[data-view="${view}"]`).all()) {
      if (!(await b.isVisible())) continue;
      await b.scrollIntoViewIfNeeded().catch(() => {});
      const box = await b.boundingBox(); const vp = page.viewportSize();
      if (box && box.x >= 0 && box.y >= 0 && box.x + box.width <= vp.width + 1 && box.y + box.height <= vp.height + 1) return b;
    }
    return null;
  };
  // Vue absente pour ce rôle (aucun bouton affiché) : rien à vérifier.
  const shown = async () => { for (const b of await page.locator(`[data-view="${view}"]`).all()) if (await b.isVisible()) return true; return false; };
  if (!(await shown()) && !(await page.locator('#cuMenuBtn').isVisible())) return null;
  let button = await inView();
  if (!button && await page.locator('#cuMenuBtn').isVisible()) { await page.locator('#cuMenuBtn').click(); await page.waitForTimeout(400); button = await inView(); }
  const closeNav = async () => { if (await page.locator('body.cu-nav-open').count()) { await page.keyboard.press('Escape'); await page.waitForTimeout(400); } };
  if (!button) { const wasShown = await shown(); await closeNav(); return wasShown ? false : null; }
  await button.click(); await page.waitForLoadState('networkidle');
  await closeNav();
  return true;
}
// Clavier : aucun élément ne doit recevoir le focus hors de l'écran (menu fermé, panneaux cachés).
async function focusOffscreen(page, where, report) {
  await page.locator('body').click({ position: { x: 1, y: 1 } }).catch(() => {});
  const lost = [];
  for (let i = 0; i < 40; i++) {
    await page.keyboard.press('Tab');
    const r = await page.evaluate(() => {
      const e = document.activeElement; if (!e || e === document.body) return null;
      const b = e.getBoundingClientRect();
      const off = b.right <= 0 || b.bottom <= 0 || b.left >= innerWidth || b.top >= innerHeight || b.width === 0;
      return off ? (e.id ? '#' + e.id : e.tagName.toLowerCase() + (e.dataset.view ? `[data-view=${e.dataset.view}]` : '') + ' « ' + (e.textContent || e.getAttribute('aria-label') || '').trim().slice(0, 30) + ' »') : null;
    });
    if (r && !lost.includes(r)) lost.push(r);
  }
  if (lost.length) report.push(`${where} | focus clavier hors de l'écran ×${lost.length} | ${lost.slice(0, 4).join(' ; ')}`);
}
async function closeDialogs(page) {
  for (let i = 0; i < 3; i++) { await page.waitForTimeout(400); if (await page.locator('dialog[open]').count()) await page.keyboard.press('Escape'); }
}

test('Accessibilité (axe, WCAG 2.2 AA) et petits écrans, pour les trois rôles', { timeout: 10 * 60 * 1000 }, async t => {
  const fixture = await makeFixture();
  let server, browser;
  t.after(async () => { await browser?.close(); await server?.stop(); fixture.cleanup(); });
  server = await start(fixture);
  browser = await chromium.launch({ headless: true, ...(process.env.CHARLY_CHROMIUM ? { executablePath: process.env.CHARLY_CHROMIUM } : {}) });
  const report = [];
  for (const [vp, viewport] of Object.entries(VIEWPORTS)) {
    // Page de connexion.
    const anon = await browser.newContext({ viewport, bypassCSP: true });
    const login = await anon.newPage();
    await login.goto(server.origin + '/');
    await login.getByRole('button', { name: 'Admin', exact: true }).waitFor();
    if (vp === 'bureau') await audit(login, 'connexion', report);
    await overflow(login, `${vp} connexion`, report);
    await login.getByRole('button', { name: 'Admin', exact: true }).click();
    if (vp === 'bureau') await audit(login, 'connexion (secret)', report);
    // Aide (9.2), lisible sans connexion : accueil avec une recherche, et une page longue.
    for (const [url, name] of [['/aide?q=sauvegarde', 'aide'], ['/aide/guide', 'aide › guide'], ['/aide/configuration', 'aide › configuration']]) {
      await login.goto(server.origin + url);
      if (url.includes('?q=')) await login.locator('#aideResults li').first().waitFor();
      if (vp === 'bureau') await audit(login, name, report);
      await overflow(login, `${vp} ${name}`, report);
    }
    await anon.close();

    for (const [name, value] of [['Jeune', pin], ['Adulte', secret], ['Admin', secret]]) {
      const context = await browser.newContext({ viewport, bypassCSP: true });
      const page = await context.newPage();
      page.setDefaultTimeout(8000);
      try {
      await page.goto(server.origin + '/');
      await page.getByRole('button', { name, exact: true }).click();
      await page.getByLabel('Mot de passe ou PIN').fill(value);
      await Promise.all([page.waitForURL(server.origin + '/'), page.getByRole('button', { name: 'Connexion', exact: true }).click()]);
      await page.waitForLoadState('networkidle');
      await page.waitForTimeout(800);
      if (vp === 'bureau' && await page.locator('dialog[open]').count()) await audit(page, `${name} fenêtre d'accueil`, report);
      await closeDialogs(page);
      await focusOffscreen(page, `${vp} ${name} accueil`, report);
      for (const view of VIEWS) {
        if (!(await page.locator(`[data-view="${view}"]`).count())) continue;
        const reached = await goView(page, view);
        if (reached === null) continue;
        if (!reached) { report.push(`${vp} ${name} ${view} | vue inaccessible (aucun bouton à l'écran)`); continue; }
        if (vp === 'bureau') await audit(page, `${name} ${view}`, report);
        await overflow(page, `${vp} ${name} ${view}`, report);
      }
      // Ambiances sombre et sépia (contraste des jetons de couleur).
      if (vp === 'bureau' && name === 'Adulte') {
        for (const theme of ['sombre', 'sepia']) {
          await page.evaluate(t => { document.documentElement.dataset.charlytheme = t; }, theme);
          for (const view of ['accueil', 'livre']) { if (await goView(page, view)) await audit(page, `${name} ${view} (${theme})`, report); }
        }
        await page.evaluate(() => { delete document.documentElement.dataset.charlytheme; });
      }
      // Fiche d'un livre.
      await goView(page, 'livre');
      const book = page.getByText('Aventure visible', { exact: true }).filter({ visible: true }).first();
      if (await book.count()) {
        await book.click(); await page.waitForTimeout(500);
        if (vp === 'bureau') await audit(page, `${name} fiche`, report);
        await overflow(page, `${vp} ${name} fiche`, report);
        await page.keyboard.press('Escape');
      }
      // (9.1, K-04) Écrans de la Gestion : chaque page, sur les trois largeurs.
      if (name === 'Admin') {
        // Ouverture par l'interface de la Gestion, une fois la page et le statut d'administrateur chargés.
        await page.goto(server.origin + '/'); await page.waitForLoadState('networkidle');
        await closeDialogs(page);
        await page.waitForFunction(() => typeof window.CharlyAdmin?.open === 'function' && document.body.classList.contains('v81-admin'), null, { timeout: 20000 });
        await page.evaluate(() => window.CharlyAdmin.open('books'));
        await page.locator('#v81Gestion.v81-open .v81-nav').waitFor({ timeout: 10000 });
        for (const label of ['Tous les livres', 'Tri rapide', 'Unifier les auteurs', 'Catégories par auteur', 'Titres de séries', 'Vérifier les métadonnées', 'Âges, genres et thèmes', 'Compléter depuis Internet', 'Suivi de la famille', 'Préférences des enfants', 'Synchroniser avec Calibre', 'Journal', 'Outils']) {
          const b = page.locator('.v81-nav-btn', { hasText: label }).first();
          if (!(await b.count())) { report.push(`${vp} Gestion | entrée « ${label} » absente`); continue; }
          await b.scrollIntoViewIfNeeded(); await b.click();
          await page.waitForLoadState('networkidle'); await page.waitForTimeout(600);
          if (vp === 'bureau') await audit(page, `Gestion ${label}`, report);
          await overflow(page, `${vp} Gestion ${label}`, report);
        }
        await page.goto(server.origin + '/'); await page.waitForLoadState('networkidle');
      }
      await page.goto(server.origin + '/videos.html');
      await page.waitForLoadState('networkidle');
      if (vp === 'bureau') await audit(page, `${name} vidéos`, report);
      await overflow(page, `${vp} ${name} vidéos`, report);
      } catch (error) { report.push(`${vp} ${name} | parcours interrompu | ${error.message.split('\n').filter((l, i) => i < 2 || /intercepts|not visible|outside/.test(l)).slice(0, 4).join(' ')}`); }
      await context.close();
    }
  }
  if (report.length) console.log('AUDIT ACCESSIBILITE\n' + report.join('\n'));
  assert.deepEqual(report, []);
});
