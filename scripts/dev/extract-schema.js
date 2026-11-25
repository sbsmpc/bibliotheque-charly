#!/usr/bin/env node
'use strict';
// Outil de développement : extrait, depuis le code source d'une version de Charly,
// la liste des tables et colonnes que cette version crée (CREATE TABLE + ALTER TABLE ADD COLUMN).
// Il ne lit aucune base de données et n'exécute aucun code de la version analysée.
//
// Usage : node scripts/dev/extract-schema.js <dossier-source>
// Sortie : JSON { library: {table: [colonnes]}, videos: {table: [colonnes]} }
const fs = require('node:fs');
const path = require('node:path');

const CONSTRAINT = /^(PRIMARY|UNIQUE|FOREIGN|CHECK|CONSTRAINT)\b/i;

function sourceFiles(root) {
  const out = [];
  const walk = dir => {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      if (['node_modules', 'tests', 'public', '.git', 'dev'].includes(entry.name)) continue;
      // diagnostic.js crée une base d'essai temporaire (table « essai ») qui ne fait pas partie du schéma.
      if (entry.name === 'diagnostic.js') continue;
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) walk(full);
      else if (entry.isFile() && entry.name.endsWith('.js')) out.push(full);
    }
  };
  walk(root);
  return out.sort();
}

function splitTopLevel(body) {
  const parts = [];
  let depth = 0, current = '';
  for (const ch of body) {
    if (ch === '(') depth++;
    if (ch === ')') depth--;
    if (ch === ',' && depth === 0) { parts.push(current); current = ''; } else current += ch;
  }
  if (current.trim()) parts.push(current);
  return parts;
}

function createdTables(text) {
  const tables = {};
  const re = /CREATE TABLE (?:IF NOT EXISTS )?["`]?([A-Za-z_][A-Za-z0-9_]*)["`]?\s*\(/g;
  let m;
  while ((m = re.exec(text))) {
    let depth = 1, i = re.lastIndex;
    for (; i < text.length && depth; i++) {
      if (text[i] === '(') depth++;
      else if (text[i] === ')') depth--;
    }
    const cols = splitTopLevel(text.slice(re.lastIndex, i - 1))
      .map(item => item.trim().replace(/^\\n/, '').trim())
      .filter(item => item && !CONSTRAINT.test(item))
      .map(item => item.split(/\s+/)[0].replace(/["`]/g, ''))
      .filter(name => /^[A-Za-z_][A-Za-z0-9_]*$/.test(name));
    tables[m[1]] = [...new Set([...(tables[m[1]] || []), ...cols])];
  }
  return tables;
}

function addedColumns(text) {
  const added = [];
  for (const m of text.matchAll(/ALTER TABLE ([A-Za-z_][A-Za-z0-9_]*) ADD COLUMN ([A-Za-z_][A-Za-z0-9_]*)/g)) added.push([m[1], m[2]]);
  // Forme générée : for (const [x,y] of Object.entries({col:'TYPE',...})) ... ALTER TABLE t ADD COLUMN ${x}
  for (const line of text.split('\n')) {
    const alter = /ALTER TABLE ([A-Za-z_][A-Za-z0-9_]*) ADD COLUMN \$\{/.exec(line);
    const entries = /Object\.entries\(\{([^}]*)\}\)/.exec(line);
    if (alter && entries) for (const k of entries[1].matchAll(/([A-Za-z_][A-Za-z0-9_]*)\s*:/g)) added.push([alter[1], k[1]]);
  }
  return added;
}

function extract(root) {
  const all = {};
  const alters = [];
  for (const file of sourceFiles(root)) {
    const text = fs.readFileSync(file, 'utf8');
    for (const [t, cols] of Object.entries(createdTables(text))) all[t] = [...new Set([...(all[t] || []), ...cols])];
    alters.push(...addedColumns(text));
  }
  for (const [t, c] of alters) if (all[t] && !all[t].includes(c)) all[t].push(c);
  const result = { library: {}, videos: {} };
  for (const t of Object.keys(all).sort()) {
    const kind = /^(video|charly_video)/.test(t) ? 'videos' : 'library';
    result[kind][t] = all[t].slice().sort();
  }
  return result;
}

module.exports = { extract, createdTables, addedColumns };
if (require.main === module) {
  if (!process.argv[2]) { console.error('Usage : extract-schema.js <dossier-source>'); process.exit(2); }
  process.stdout.write(JSON.stringify(extract(process.argv[2]), null, 1) + '\n');
}
