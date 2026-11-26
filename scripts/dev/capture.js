#!/usr/bin/env node
'use strict';
// Capture de l'accueil pour le README, sur la démonstration fictive (aucune donnée réelle).
// Usage : node scripts/dev/capture.js [sortie.png] [--base64]
// --base64 affiche aussi l'image encodée entre deux marqueurs (récupération depuis le journal de CI).
const fs = require('node:fs');
const crypto = require('node:crypto');
const { chromium } = require('playwright');
const { start } = require('../demo');

(async () => {
  const out = process.argv[2] && !process.argv[2].startsWith('--') ? process.argv[2] : 'docs/images/accueil.png';
  const demo = await start({ livres: 400, videos: 60 });
  const browser = await chromium.launch({ headless: true });
  try {
    const context = await browser.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1, locale: 'fr-FR', colorScheme: 'light' });
    const page = await context.newPage();
    const papa = demo.family.find(f => f.name === 'Papa');
    await page.goto(demo.url);
    await page.getByRole('button', { name: 'Papa', exact: true }).click();
    await page.getByLabel('Mot de passe ou PIN').fill(papa.secret);
    await Promise.all([page.waitForURL(demo.url), page.getByRole('button', { name: 'Connexion', exact: true }).click()]);
    await page.waitForLoadState('networkidle');
    for (let i = 0; i < 4; i++) { await page.waitForTimeout(600); if (await page.locator('dialog[open]').count()) await page.keyboard.press('Escape'); }
    await page.locator('[data-view="accueil"]').first().click();
    await page.waitForLoadState('networkidle');
    await page.waitForTimeout(1500);
    // Barre de session et notifications passagères hors du cadre.
    await page.addStyleTag({ content: '.charly-session,.cu-toasts,.v8-toast{display:none!important}' });
    const png = await page.screenshot({ type: 'png' });
    const small = await require('sharp')(png).png({ palette: true, quality: 90, compressionLevel: 9 }).toBuffer();
    fs.writeFileSync(out, small);
    const digest = crypto.createHash('sha256').update(small).digest('hex');
    console.log(`Capture : ${out} (${small.length} octets, SHA-256 ${digest})`);
    if (process.argv.includes('--base64')) console.log('---DEBUT-CAPTURE---\n' + small.toString('base64').replace(/.{1,76}/g, '$&\n') + '---FIN-CAPTURE---');
  } finally { await browser.close(); await demo.stop(); }
})().catch(e => { console.error(e); process.exit(1); });
