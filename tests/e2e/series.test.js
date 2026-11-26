'use strict';
// Panneau d'une série (« Toutes les séries », puis une série ; ou « Voir toute la série » depuis une
// fiche) : il doit lister les tomes. Régression signalée le 26/11/2026 : « Impossible de charger
// cette série » pour toutes les séries (appel à une fonction inexistante, depuis la v8.4).
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { chromium } = require('playwright');
const { start } = require('../../scripts/demo');

test('Chromium : panneau d\'une série ouvert depuis « Toutes les séries »', { timeout: 5 * 60 * 1000 }, async t => {
  const demo = await start({ livres: 80, videos: 4 });
  let browser;
  t.after(async () => { await browser?.close(); await demo.stop(); });
  browser = await chromium.launch({ headless: true, ...(process.env.CHARLY_CHROMIUM ? { executablePath: process.env.CHARLY_CHROMIUM } : {}) });
  const page = await (await browser.newContext()).newPage();
  page.setDefaultTimeout(10000);
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  // Les erreurs de chargement sont relevées avec leur adresse (le message de la console ne la donne pas).
  page.on('console', m => { if (m.type() === 'error' && !/^Failed to load resource/.test(m.text())) errors.push(m.text()); });
  // Une couverture absente répond 404 et l'interface affiche une icône à la place : c'est attendu
  // (la démo n'a de couverture que pour un livre sur cinq). Toute autre erreur HTTP est relevée.
  page.on('response', r => { const p = new URL(r.url()).pathname; if (r.status() >= 400 && !(r.status() === 404 && p.startsWith('/cover/'))) errors.push(`${r.status()} ${p}`); });
  const papa = demo.family.find(f => f.name === 'Papa');
  await page.goto(demo.url);
  await page.getByRole('button', { name: 'Papa', exact: true }).click();
  await page.getByLabel('Mot de passe ou PIN').fill(papa.secret);
  await Promise.all([page.waitForURL(demo.url), page.getByRole('button', { name: 'Connexion', exact: true }).click()]);
  await page.waitForLoadState('networkidle');
  for (let i = 0; i < 3; i++) { await page.waitForTimeout(500); if (await page.locator('dialog[open]').count()) await page.keyboard.press('Escape'); }

  // Chemin décrit dans le signalement : Toutes les séries → recherche → clic sur la série.
  await page.locator('#v6Series').click();
  const first = page.locator('.v61-shelf-item').first();
  await first.waitFor();
  const name = (await first.locator('strong').textContent()).trim();
  await page.locator('#v61Shelf input[type=search]').fill(name.slice(0, 4));
  await page.locator('.v61-shelf-item', { hasText: name }).first().click();
  await page.waitForFunction(() => !/Chargement des ouvrages/.test(document.querySelector('.suggest-panel.open')?.textContent || ''));
  const text = await page.locator('.suggest-panel.open').textContent();
  assert.doesNotMatch(text, /Impossible de charger cette série/);
  assert.match(text, new RegExp(name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')));
  assert.match(text, /\d+ ouvrages? · \d+ lus?/);
  assert.ok(await page.locator('.suggest-panel.open .suggest-item').count() >= 1, 'au moins un tome listé');
  // Navigation entre les tomes.
  await page.locator('.charly-volume-nav .charly-volume-status').waitFor();
  assert.match(await page.locator('.charly-volume-status').textContent(), /Tome .* · 1\/\d+|Tome .* · \d+\/\d+/);
  assert.deepEqual(errors.filter(e => !/favicon/.test(e)), []);
});
