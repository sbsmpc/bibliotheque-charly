'use strict';
// Interface traduisible (9.2) : en anglais, la connexion et le cadre de Charly sont traduits ; les
// titres et auteurs (données) ne le sont jamais ; retour au français sans résidu.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { chromium } = require('playwright');
const { start } = require('../../scripts/demo');

test('Chromium : interface en anglais, puis retour au français', { timeout: 5 * 60 * 1000 }, async t => {
  const demo = await start({ livres: 40, videos: 0 });
  let browser;
  t.after(async () => { await browser?.close(); await demo.stop(); });
  browser = await chromium.launch({ headless: true, ...(process.env.CHARLY_CHROMIUM ? { executablePath: process.env.CHARLY_CHROMIUM } : {}) });
  const page = await (await browser.newContext({ viewport: { width: 1440, height: 900 } })).newPage();
  page.setDefaultTimeout(10000);
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));

  await page.goto(demo.url);
  await page.evaluate(() => localStorage.setItem('charly-lang', 'en'));
  await page.reload();
  const user = demo.family.find(f => f.role === 'admin');
  await page.getByRole('button', { name: user.name, exact: true }).click();
  await page.getByLabel('Password or PIN').fill(user.secret);
  await Promise.all([page.waitForURL(demo.url), page.getByRole('button', { name: 'Sign in', exact: true }).click()]);
  await page.waitForLoadState('networkidle');
  for (let i = 0; i < 3; i++) { await page.waitForTimeout(400); if (await page.locator('dialog[open]').count()) await page.keyboard.press('Escape'); }

  assert.equal(await page.evaluate(() => document.documentElement.lang), 'en');
  const nav = page.getByRole('navigation', { name: 'Main navigation' });
  await nav.getByText('Books', { exact: true }).first().waitFor();
  assert.ok(await nav.getByText('Comics', { exact: true }).count(), 'menu traduit');
  // Texte ajouté après coup par les scripts (nombre d'ouvrages) : traduit lui aussi.
  await page.getByText(/^\d[\d\s ]* works?$/).first().waitFor();
  // Les titres des livres ne passent jamais par la traduction.
  const titles = await page.locator('.charly-book-title').evaluateAll(els => els.map(e => e.getAttribute('translate')));
  assert.ok(titles.length > 0 && titles.every(v => v === 'no'));

  // Retour au français par le menu du profil.
  await page.locator('#cuProfileBtn').click();
  await page.locator('#charly-lang').selectOption('fr');
  await page.waitForLoadState('load');
  await page.getByRole('navigation', { name: 'Navigation principale' }).getByText('Livres', { exact: true }).first().waitFor();
  assert.equal(await page.evaluate(() => document.documentElement.lang), 'fr');
  assert.deepEqual(errors, []);
});
