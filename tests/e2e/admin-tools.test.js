'use strict';
// Outils de la gestion (retours du 27/11/2026) :
// - « Profils lecteurs » ouvrait l'onglet des séries au lieu de la gestion des comptes ;
// - un onglet du panneau d'outils pouvait être écrasé par l'onglet ouvert par défaut, plus lent ;
// - « Vidéothèque » n'est pas un outil et ne figure plus dans la liste.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { chromium } = require('playwright');
const { start } = require('../../scripts/demo');

test('Chromium : outils de la gestion', { timeout: 5 * 60 * 1000 }, async t => {
  const demo = await start({ livres: 80, videos: 4 });
  let browser;
  t.after(async () => { await browser?.close(); await demo.stop(); });
  browser = await chromium.launch({ headless: true, ...(process.env.CHARLY_CHROMIUM ? { executablePath: process.env.CHARLY_CHROMIUM } : {}) });
  const page = await (await browser.newContext({ viewport: { width: 1440, height: 900 } })).newPage();
  page.setDefaultTimeout(10000);
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  page.on('console', m => { if (m.type() === 'error' && !/^Failed to load resource/.test(m.text())) errors.push(m.text()); });
  page.on('response', r => { const p = new URL(r.url()).pathname; if (r.status() >= 400 && !(r.status() === 404 && p.startsWith('/cover/'))) errors.push(`${r.status()} ${p}`); });
  // Ralentit l'onglet ouvert par défaut pour reproduire la course entre les deux réponses.
  await page.route('**/api/charly/series-audit*', async route => { await new Promise(r => setTimeout(r, 1500)); await route.continue(); });

  const admin = demo.family.find(f => f.role === 'admin');
  await page.goto(demo.url);
  await page.getByRole('button', { name: admin.name, exact: true }).click();
  await page.getByLabel('Mot de passe ou PIN').fill(admin.secret);
  await Promise.all([page.waitForURL(demo.url), page.getByRole('button', { name: 'Connexion', exact: true }).click()]);
  await page.waitForLoadState('networkidle');
  for (let i = 0; i < 3; i++) { await page.waitForTimeout(500); if (await page.locator('dialog[open]').count()) await page.keyboard.press('Escape'); }

  const openTools = async () => {
    // L'interrupteur Catalogue / Gestion n'apparaît que dans le catalogue : on passe par l'adresse.
    if (!(await page.locator('#v81Gestion.v81-open .v81-nav').isVisible())) {
      await page.goto(demo.url + '#gestion');
      await page.reload();
      await page.locator('.v81-nav').waitFor();
    }
    await page.locator('.v81-nav-btn', { hasText: 'Outils' }).click();
    await page.locator('.v81-tools').waitFor();
  };
  await openTools();
  assert.equal(await page.locator('.v81-tool', { hasText: 'Vidéothèque' }).count(), 0, 'Vidéothèque retirée des outils');

  // Sauvegardes : état affiché, « Sauvegarder maintenant » fonctionne (démo : automatiques désactivées).
  const backup = page.locator('.v81-backup');
  await backup.locator('p[role=status]', { hasText: /sauvegarde/i }).waitFor();
  assert.match(await backup.textContent(), /désactivées/);
  await backup.getByRole('button', { name: 'Sauvegarder maintenant' }).click();
  await backup.locator('p[role=status]', { hasText: 'Dernière sauvegarde (automatique)' }).waitFor({ timeout: 30000 });

  // Profils lecteurs → gestion des comptes (âges, catégories, styles).
  await page.locator('.v81-tool', { hasText: 'Profils lecteurs' }).click();
  await page.locator('dialog[open]', { hasText: 'Gestion des comptes' }).waitFor();
  await page.keyboard.press('Escape');

  // Harmoniser : les trois outils s'ouvrent dans la page de la Gestion, plus dans une fenêtre.
  for (const [tool, heading] of [['Unifier les auteurs', 'Unifier les auteurs'], ['Catégories par auteur', 'Catégories par auteur'], ['Uniformiser les titres de séries', 'Titres de séries']]) {
    await openTools();
    await page.locator('.v81-tool', { hasText: tool }).click();
    await page.locator('#v81Gestion .v81-main h3', { hasText: heading }).waitFor();
    assert.equal(await page.locator('#charlyTools.open, dialog[open]').count(), 0, tool + ' : pas de fenêtre par-dessus');
    assert.equal(await page.locator('.v81-nav-btn[aria-current="page"]').textContent().then(t => t.includes(heading)), true, tool + ' : entrée de menu active');
  }

  // Titres de séries : application d'une série, puis annulation par le bouton du message.
  await page.locator('.v81-nav-btn', { hasText: 'Titres de séries' }).click();
  await page.locator('.v81-series-row').first().waitFor();
  const total = Number((await page.locator('.v81-main [role=status]').textContent()).match(/[\d\s ]+/)[0].replace(/\D/g, ''));
  await page.getByRole('button', { name: 'Tout décocher' }).click();
  await page.locator('.v81-series-row input').first().check();
  await page.getByRole('button', { name: 'Appliquer' }).click();
  await page.locator('.v81-main [role=status]', { hasText: '✓' }).waitFor();
  const left = Number((await page.locator('.v81-main [role=status]').textContent()).match(/✓ ([\d\s ]+)/)[1].replace(/\D/g, ''));
  assert.ok(left >= 1 && left < total, 'une seule série modifiée');

  // Catégories par auteur : recherche, une catégorie, appliquée aux livres.
  await page.locator('.v81-nav-btn', { hasText: 'Catégories par auteur' }).click();
  await page.locator('.v81-group').first().waitFor();
  const firstAuthor = page.locator('.v81-group').first();
  await firstAuthor.locator('.v81-chip input').first().check();
  await firstAuthor.getByText('Appliquer aussi à ses livres').click();
  await firstAuthor.getByRole('button', { name: 'Enregistrer' }).click();
  await page.locator('.v81-main [role=status]', { hasText: '✓' }).waitFor();

  // Synchroniser avec Calibre : aperçu d'abord, rien d'écrit.
  await page.locator('.v81-nav-btn', { hasText: 'Synchroniser avec Calibre' }).click();
  await page.locator('.v81-main [role=status]', { hasText: 'Dernière synchronisation' }).waitFor();
  await page.getByRole('button', { name: 'Voir ce qui va changer' }).click();
  await page.locator('.v81-main [role=status]', { hasText: 'Aperçu prêt' }).waitFor();
  assert.match(await page.locator('.v81-main').textContent(), /Charly est à jour/);

  // Vérifier les métadonnées : une page de la Gestion avec son bilan.
  await page.locator('.v81-nav-btn', { hasText: 'Vérifier les métadonnées' }).click();
  await page.locator('.v81-main [role=status]', { hasText: 'livres analysés' }).waitFor({ timeout: 20000 });

  // Préférences des enfants : une carte par enfant de la démo.
  await page.locator('.v81-nav-btn', { hasText: 'Préférences des enfants' }).click();
  await page.locator('.v81-main fieldset.v81-group legend', { hasText: 'Tom' }).waitFor();
  const tomBox = page.locator('.v81-main fieldset.v81-group', { hasText: 'Tom' });
  await tomBox.getByRole('button', { name: 'Enregistrer' }).click();
  await page.locator('.v81-main [role=status]', { hasText: 'Préférences de Tom enregistrées' }).waitFor();

  // Suivi de la famille : une carte par enfant, dans la page.
  await page.locator('.v81-nav-btn', { hasText: 'Suivi de la famille' }).click();
  await page.locator('.v81-family-card h4', { hasText: 'Tom' }).waitFor();
  assert.equal(await page.locator('dialog[open]').count(), 0);

  // Compléter depuis Internet (retour du 04/12 : « le bouton ne réagit pas ») : un clic affiche
  // aussitôt la progression. La démo n'a pas Internet : état et recherche simulés.
  await page.route(/\/api\/admin\/summaries\?/, async route => {
    const r = await route.fetch(); const d = await r.json();
    await route.fulfill({ response: r, json: { ...d, internet: { enabled: true, reachable: true }, job: { running: false, batchId: null } } });
  });
  const job = { running: true, total: 3, done: 1, found: 1, missing: 0, errors: 0, stopped: '', batchId: 'e2e', fields: ['summary', 'isbn'], added: { summary: 1, isbn: 0, author: 0 }, changes: [] };
  await page.route('**/api/admin/summaries/fill', route => route.fulfill({ json: { ok: true, job } }));
  await page.route(/\/api\/admin\/summaries\/job/, route => route.fulfill({ json: { ok: true, job } }));
  await openTools();
  await page.locator('.v81-tool', { hasText: 'Compléter depuis Internet' }).click();
  await page.locator('.v81-main [role=status]', { hasText: 'sans résumé' }).waitFor({ timeout: 20000 });
  const firstGroup = page.locator('.v81-main details.v81-group').first();
  await firstGroup.locator('summary').click();
  await firstGroup.getByRole('button', { name: /^Compléter les \d+ livres? de cet auteur$/ }).click();
  await page.locator('.v91-progress', { hasText: 'Recherche en cours : 1 / 3' }).waitFor();
  assert.ok(await page.locator('.v91-progress').isVisible(), 'progression visible après le clic');
  await page.unrouteAll({ behavior: 'ignoreErrors' });

  // Le journal liste les deux opérations.
  await page.locator('.v81-nav-btn', { hasText: 'Journal' }).click();
  await page.locator('.v81-journal-item', { hasText: 'Titres de séries uniformisés' }).waitFor();
  await page.locator('.v81-journal-item', { hasText: 'Catégorie « ' }).waitFor();

  // Raccourcis des autres modules (9.0.0-rc.4) : l'interface de la Gestion n'est plus écrasée au chargement.
  assert.equal(await page.evaluate(() => typeof window.CharlyAdmin?.open), 'function');
  assert.equal(await page.evaluate(() => typeof window.CharlyAdmin?.setMode), 'function');

  // Fenêtres d'édition sorties de charly-app.js (9.1) : la fiche d'édition s'ouvre, remplie, et se ferme.
  await page.goto(demo.url); await page.waitForLoadState('networkidle');
  for (let i = 0; i < 3; i++) { await page.waitForTimeout(400); if (await page.locator('dialog[open]').count()) await page.keyboard.press('Escape'); }
  await page.waitForFunction(() => window.charlyHost?.state?.books?.length > 0);
  const first = await page.evaluate(() => { const b = window.charlyHost.state.books[0]; window.charlyHost.openEdit(b); return b.title; });
  await page.locator('#editDialog[open]').waitFor();
  assert.equal(await page.locator('#editTitle').inputValue(), first);
  await page.keyboard.press('Escape');
  assert.equal(await page.evaluate(() => typeof window.CharlySeriesPanel?.install + typeof window.CharlyEditDialogs?.install + typeof window.CharlyCore?.bookSeries), 'functionfunctionfunction');

  assert.deepEqual(errors.filter(e => !/favicon/.test(e)), []);
});
