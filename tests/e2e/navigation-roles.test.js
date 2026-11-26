'use strict';
// Lot 3a — inventaire fonctionnel : la navigation ordinaire de chaque rôle ne doit provoquer aucun refus (403)
// ni erreur serveur (5xx). Un refus signale un bouton proposé à quelqu'un qui n'y a pas droit, donc une
// fonctionnalité devenue inutilisable pour lui.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { chromium } = require('playwright');
const { makeFixture, start, secret, pin } = require('../fixtures/alpha2-server');

const VIEWS = ['accueil', 'livre', 'bd', 'series', 'unread', 'all', 'kindle'];

test('Chromium : navigation de chaque rôle sans refus ni erreur serveur', async t => {
  const fixture = await makeFixture();
  let server, browser;
  t.after(async () => { await browser?.close(); await server?.stop(); fixture.cleanup(); });
  server = await start(fixture);
  browser = await chromium.launch({ headless: true, ...(process.env.CHARLY_CHROMIUM ? { executablePath: process.env.CHARLY_CHROMIUM } : {}) });
  const report = {};
  for (const [name, value] of [['Jeune', pin], ['Adulte', secret], ['Admin', secret]]) {
    const context = await browser.newContext();
    const page = await context.newPage();
    page.setDefaultTimeout(8000);
    const problems = [];
    page.on('response', r => {
      const u = new URL(r.url());
      if (u.origin === server.origin && (r.status() === 403 || r.status() >= 500)) problems.push(`${r.request().method()} ${u.pathname} → ${r.status()}`);
    });
    page.on('pageerror', e => problems.push('erreur JavaScript : ' + e.message));
    // RC 1 : la politique de sécurité du contenu ne doit rien bloquer pendant un usage normal.
    page.on('console', m => { if (/Content Security Policy|Refused to (execute|load|apply)/.test(m.text())) problems.push('CSP : ' + m.text().slice(0, 160)); });
    await context.addInitScript(() => document.addEventListener('securitypolicyviolation', e => console.error('Content Security Policy : ' + e.violatedDirective + ' ' + e.blockedURI)));
    await page.goto(server.origin + '/');
    await page.getByRole('button', { name, exact: true }).click();
    await page.getByLabel('Mot de passe ou PIN').fill(value);
    await Promise.all([page.waitForURL(server.origin + '/'), page.getByRole('button', { name: 'Connexion', exact: true }).click()]);
    await page.getByRole('navigation', { name: 'Session Charly' }).getByText(name).waitFor();
    // Fermer les fenêtres d'accueil (assistant de l'administrateur, « Mon année de lecture »).
    for (let i = 0; i < 3; i++) { await page.waitForTimeout(500); if (await page.locator('dialog[open]').count()) await page.keyboard.press('Escape'); }
    for (const view of VIEWS) {
      const button = page.locator(`[data-view="${view}"]`).first();
      if (await button.count() && await button.isVisible()) { await button.click(); await page.waitForLoadState('networkidle'); }
    }
    const book = page.getByText('Aventure visible', { exact: true }).filter({ visible: true }).first();
    await page.locator('[data-view="livre"]').first().click();
    if (await book.count()) { await book.click(); await page.waitForLoadState('networkidle'); await page.keyboard.press('Escape'); }
    await page.goto(server.origin + '/videos.html');
    await page.waitForLoadState('networkidle');
    report[name] = problems;
    await context.close();
  }
  assert.deepEqual(report, { Jeune: [], Adulte: [], Admin: [] });
});
