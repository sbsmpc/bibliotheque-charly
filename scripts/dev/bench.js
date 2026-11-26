#!/usr/bin/env node
'use strict';
// Lot 3g — mesures de performances sur des bibliothèques synthétiques (aucune donnée réelle).
// Pour chaque taille : génération, indexation au démarrage, réindexation, analyse vidéo,
// mémoire du serveur, taille des bases, temps de réponse (médiane et 95e centile) et taille
// des réponses des routes les plus utilisées, pour un adulte et pour un enfant (filtres).
//
// Usage : node scripts/dev/bench.js [--tailles 1000,7000,20000,50000] [--sortie bench.json] [--repetitions 15]
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { build } = require('./build-dataset');
const { startDataset } = require('../../tests/fixtures/dataset-server');

const arg = (name, fallback) => { const i = process.argv.indexOf('--' + name); return i > 0 ? process.argv[i + 1] : fallback; };
const SIZES = arg('tailles', '1000,7000,20000,50000').split(',').map(Number);
const REPEAT = Number(arg('repetitions', '15'));
const OUT = arg('sortie', 'bench.json');
const VIDEOS = n => Math.min(Math.round(n * 0.15), 7000); // 50 000 livres → 7 000 vidéos (au-delà de l'ancienne coupure à 5 000)

const quantile = (sorted, q) => sorted[Math.min(sorted.length - 1, Math.floor(q * sorted.length))];
const rss = pid => { try { return Number(/VmRSS:\s+(\d+)/.exec(fs.readFileSync(`/proc/${pid}/status`, 'utf8'))[1]) * 1024; } catch { return null; } };
const size = file => { try { return fs.statSync(file).size; } catch { return 0; } };

async function measure(client, url, method = 'get', body) {
  const times = []; let bytes = 0, status = 0, total = null;
  for (let i = 0; i < REPEAT; i++) {
    const t = process.hrtime.bigint();
    const r = method === 'get' ? await client.get(url) : await client[method](url, body);
    times.push(Number(process.hrtime.bigint() - t) / 1e6);
    status = r.status; bytes = Buffer.byteLength(JSON.stringify(r.data ?? ''));
    total = r.data?.total ?? r.data?.items?.length ?? null;
  }
  times.sort((a, b) => a - b);
  return { status, medianMs: +quantile(times, 0.5).toFixed(1), p95Ms: +quantile(times, 0.95).toFixed(1), bytes, total };
}

async function bench(livres) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), `charly-bench-${livres}-`));
  try {
    const videos = VIDEOS(livres);
    const ds = await build({ livres, videos, sortie: root, graine: 7 });
    const s = await startDataset(ds);
    try {
      const startRss = rss(s.pid);
      const papa = await s.as('Papa'), tom = await s.as('Tom'), admin = await s.as('Admin');
      const lib = path.join(ds.dataDir, 'library.sqlite');
      const routes = {};
      for (const [who, c, profile] of [['adulte', papa, 'Papa'], ['enfant', tom, 'Tom']]) {
        const p = encodeURIComponent(profile);
        routes[`${who} · catalogue (250 premiers)`] = await measure(c, `/api/books?profile=${p}`);
        routes[`${who} · catalogue page 20`] = await measure(c, `/api/books?profile=${p}&offset=5000&limit=250`);
        routes[`${who} · recherche « dragon »`] = await measure(c, `/api/books?profile=${p}&q=dragon`);
        routes[`${who} · non lus`] = await measure(c, `/api/books?profile=${p}&readFilter=unread`);
        routes[`${who} · accueil`] = await measure(c, `/api/home?profile=${p}`);
        routes[`${who} · séries`] = await measure(c, `/api/discovery?profile=${p}&mode=series`);
        routes[`${who} · auteurs`] = await measure(c, `/api/discovery?profile=${p}&mode=authors`);
        routes[`${who} · vidéos (première page)`] = await measure(c, '/api/videos?limit=2000');
      }
      const t = Date.now();
      const rescan = await admin.post('/api/scan', {});
      const reindexMs = Date.now() - t;
      const peakRss = rss(s.pid);
      return {
        livres, videos, timings: { ...ds.timings, reindexMs, reindexStatus: rescan.status },
        memory: { afterStartBytes: startRss, afterRequestsBytes: peakRss },
        databases: { librarySqliteBytes: size(lib) + size(lib + '-wal'), videosSqliteBytes: size(path.join(ds.dataDir, 'videos.sqlite')) },
        counts: ds.counts, routes
      };
    } finally { await s.stop(); }
  } finally { fs.rmSync(root, { recursive: true, force: true }); }
}

function markdown(results) {
  const mb = b => b == null ? '—' : (b / 1048576).toFixed(1) + ' Mo';
  const sec = ms => (ms / 1000).toFixed(1) + ' s';
  let md = '| Livres | Vidéos | Génération | Indexation au démarrage | Réindexation | Analyse vidéo | Mémoire (démarrage → après requêtes) | Base livres |\n|---|---|---|---|---|---|---|---|\n';
  for (const r of results) md += `| ${r.livres} | ${r.videos} | ${sec(r.timings.generationMs)} | ${sec(r.timings.indexationMs)} | ${sec(r.timings.reindexMs)} | ${sec(r.timings.videoScanMs)} | ${mb(r.memory.afterStartBytes)} → ${mb(r.memory.afterRequestsBytes)} | ${mb(r.databases.librarySqliteBytes)} |\n`;
  md += '\nTemps de réponse : médiane / 95e centile (taille de la réponse).\n\n| Route | ' + results.map(r => r.livres).join(' | ') + ' |\n|---|' + results.map(() => '---').join('|') + '|\n';
  for (const route of Object.keys(results[0].routes))
    md += `| ${route} | ` + results.map(r => { const x = r.routes[route]; return x.status === 200 ? `${x.medianMs} / ${x.p95Ms} ms (${(x.bytes / 1024).toFixed(0)} Ko)` : `HTTP ${x.status}`; }).join(' | ') + ' |\n';
  return md;
}

(async () => {
  const results = [];
  for (const n of SIZES) {
    console.error(`Mesure : ${n} livres…`);
    results.push(await bench(n));
    fs.writeFileSync(OUT, JSON.stringify({ date: new Date().toISOString(), node: process.version, cpus: os.cpus().length, cpu: os.cpus()[0]?.model, memoryBytes: os.totalmem(), repetitions: REPEAT, results }, null, 2));
  }
  const md = markdown(results);
  fs.writeFileSync(OUT.replace(/\.json$/, '') + '.md', md);
  console.log(md);
})().catch(e => { console.error(e); process.exit(1); });
