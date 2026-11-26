#!/usr/bin/env node
'use strict';
// Capture de l'accueil pour le README, sur la démonstration fictive (aucune donnée réelle).
// Usage : node scripts/dev/capture.js [sortie.png] [--base64]
// --base64 affiche aussi l'image encodée entre deux marqueurs (récupération depuis le journal de CI).
const fs = require('node:fs');
const crypto = require('node:crypto');
const { chromium } = require('playwright');
const { start } = require('../demo');

const path = require('node:path');
const sharp = require('sharp');

// Couvertures fictives illustrées (dégradé, titre, auteur) pour tous les livres de la
// démonstration, puis réindexation : la capture montre une bibliothèque vivante.
const PALETTE = [['#264653', '#2a9d8f'], ['#6d2e46', '#a26769'], ['#1d3557', '#457b9d'], ['#3d405b', '#81b29a'], ['#7f5539', '#b08968'], ['#5f0f40', '#9a031e'], ['#283618', '#606c38'], ['#22223b', '#4a4e69'], ['#9c6644', '#ddb892'], ['#0b525b', '#144552']];
const xml = s => s.replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
function lines(text, max) { const out = []; let cur = ''; for (const w of text.split(/\s+/)) { if ((cur + ' ' + w).trim().length > max && cur) { out.push(cur); cur = w; } else cur = (cur + ' ' + w).trim(); } if (cur) out.push(cur); return out.slice(0, 4); }
async function covers(demo) {
  const lib = path.join(demo.root, 'Calibre Library');
  let n = 0;
  for (const author of fs.readdirSync(lib, { withFileTypes: true }).filter(e => e.isDirectory())) {
    for (const book of fs.readdirSync(path.join(lib, author.name), { withFileTypes: true }).filter(e => e.isDirectory())) {
      const dir = path.join(lib, author.name, book.name);
      const opf = fs.existsSync(path.join(dir, 'metadata.opf')) ? fs.readFileSync(path.join(dir, 'metadata.opf'), 'utf8') : '';
      const title = (/<dc:title>([^<]*)/.exec(opf)?.[1] || book.name).replace(/&amp;/g, '&');
      const creator = (/<dc:creator[^>]*>([^<]*)/.exec(opf)?.[1] || author.name).replace(/&amp;/g, '&');
      const h = [...title].reduce((a, c) => (a * 31 + c.charCodeAt(0)) >>> 0, 7);
      const [c1, c2] = PALETTE[h % PALETTE.length];
      const t = lines(title, 13).map((l, i) => `<text x="30" y="${150 + i * 44}" font-family="Georgia, serif" font-size="36" font-weight="700" fill="#fff">${xml(l)}</text>`).join('');
      const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="300" height="450"><defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="${c1}"/><stop offset="1" stop-color="${c2}"/></linearGradient></defs>
        <rect width="300" height="450" fill="url(#g)"/><rect x="18" y="18" width="264" height="414" fill="none" stroke="#ffffff55" stroke-width="2"/>
        <circle cx="${60 + h % 180}" cy="${330 + h % 40}" r="${40 + h % 30}" fill="#ffffff22"/>${t}
        <text x="30" y="405" font-family="Helvetica, Arial, sans-serif" font-size="20" fill="#ffffffdd">${xml(creator)}</text></svg>`;
      fs.writeFileSync(path.join(dir, 'cover.jpg'), await sharp(Buffer.from(svg)).jpeg({ quality: 82 }).toBuffer());
      n++;
    }
  }
  const base = demo.url.replace(/\/$/, '');
  const accounts = (await (await fetch(base + '/auth/avatars')).json()).accounts;
  const admin = demo.family.find(f => f.role === 'admin');
  const login = await fetch(base + '/auth/login', { method: 'POST', redirect: 'manual', headers: { Origin: base }, body: new URLSearchParams({ id: accounts.find(a => a.name === admin.name).id, secret: admin.secret }) });
  const cookie = login.headers.get('set-cookie').split(';')[0];
  const scan = await fetch(base + '/api/scan', { method: 'POST', headers: { Cookie: cookie, Origin: base, 'Content-Type': 'application/json' }, body: '{}' });
  console.log(`Couvertures fictives : ${n} ; réindexation : HTTP ${scan.status}`);
}

(async () => {
  const out = process.argv[2] && !process.argv[2].startsWith('--') ? process.argv[2] : 'docs/images/accueil.png';
  const demo = await start({ livres: 400, videos: 60 });
  await covers(demo);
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
    const small = await sharp(png).png({ palette: true, quality: 90, compressionLevel: 9 }).toBuffer();
    fs.writeFileSync(out, small);
    const digest = crypto.createHash('sha256').update(small).digest('hex');
    console.log(`Capture : ${out} (${small.length} octets, SHA-256 ${digest})`);
    if (process.argv.includes('--base64')) console.log('---DEBUT-CAPTURE---\n' + small.toString('base64').replace(/.{1,76}/g, '$&\n') + '---FIN-CAPTURE---');
  } finally { await browser.close(); await demo.stop(); }
})().catch(e => { console.error(e); process.exit(1); });
