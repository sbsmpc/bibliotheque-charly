'use strict';
// Identification du schéma d'une base Charly existante.
//
// Les schémas historiques connus sont décrits dans schema-signatures.json
// (niveau 1 = v7.22.0, niveau 2 = v8.4.0 et v9.0.0-alpha.1, niveau 3 = v9.0.0-alpha.2).
// Les évolutions étant additives, une base est rattachée au niveau le plus élevé
// dont elle contient toutes les tables et colonnes. Toute table ou colonne qui
// n'appartient à aucun niveau connu rend la base « inconnue » : elle est refusée.
//
// Ce module ne fait que lire le catalogue SQLite (sqlite_master, PRAGMA table_info).
// Il accepte toute connexion exposant prepare(sql).all() : better-sqlite3 ou node:sqlite.
const { levels } = require('./schema-signatures.json');

const quote = name => '"' + String(name).replaceAll('"', '""') + '"';

function readSchema(db) {
  const out = {};
  const names = db.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%' ORDER BY name").all();
  for (const { name } of names) out[name] = db.prepare('PRAGMA table_info(' + quote(name) + ')').all().map(r => r.name);
  return out;
}

function known(kind) {
  const union = {};
  for (const level of levels) for (const [t, cols] of Object.entries(level[kind])) union[t] = new Set([...(union[t] || []), ...cols]);
  return union;
}

function missingFrom(actual, expected, optional = []) {
  const missing = [];
  for (const [t, cols] of Object.entries(expected)) {
    if (!actual[t]) { if (!optional.includes(t)) missing.push(t); continue; }
    for (const c of cols) if (!actual[t].includes(c)) missing.push(t + '.' + c);
  }
  return missing;
}

/**
 * @param db connexion SQLite ouverte (lecture seule recommandée)
 * @param {'library'|'videos'} kind
 * @returns {{kind, status:'empty'|'known'|'unknown', schema:number|null, software:string[], unknown:string[], missing:string[], ahead:string[]}}
 */
function detect(db, kind) {
  if (!['library', 'videos'].includes(kind)) throw Error('Type de base invalide : ' + kind);
  const actual = readSchema(db);
  const result = { kind, status: 'unknown', schema: null, software: [], unknown: [], missing: [], ahead: [] };
  if (!Object.keys(actual).length) { result.status = 'empty'; return result; }
  const union = known(kind);
  for (const [t, cols] of Object.entries(actual)) {
    if (!union[t]) { result.unknown.push(t); continue; }
    for (const c of cols) if (!union[t].has(c)) result.unknown.push(t + '.' + c);
  }
  let best = null;
  // Tables créées au démarrage du serveur (et non par la migration) : absence tolérée.
  for (const level of levels) if (!missingFrom(actual, level[kind], level.optional?.[kind]).length) best = level;
  if (!best) { result.missing = missingFrom(actual, levels[0][kind]); return result; }
  result.schema = best.schema;
  result.software = best.software.slice();
  const next = levels.find(l => l.schema === best.schema + 1);
  // Éléments d'un niveau supérieur déjà présents : mise à niveau commencée mais incomplète.
  if (next) result.ahead = Object.keys(next[kind]).filter(t => actual[t] && !best[kind][t])
    .concat(Object.entries(next[kind]).flatMap(([t, cols]) => best[kind][t] && actual[t] ? cols.filter(c => !best[kind][t].includes(c) && actual[t].includes(c)).map(c => t + '.' + c) : []));
  if (!result.unknown.length) result.status = 'known';
  return result;
}

// Combinaisons bibliothèque / vidéothèque cohérentes. Les niveaux 1 et 2 partagent
// le même schéma vidéo ; le niveau 3 (Alpha 2) migre les deux bases ensemble.
// La vidéothèque n'a pas changé entre les schémas 3 et 4 : elle est reconnue au niveau le plus récent (4).
const VIDEO_LEVEL_FOR_LIBRARY = { 1: [1, 2], 2: [1, 2], 3: [3, 4], 4: [3, 4] };

function detectPair(libraryDb, videoDb) {
  const library = detect(libraryDb, 'library');
  const videos = videoDb ? detect(videoDb, 'videos') : null;
  const problems = [];
  if (library.status === 'unknown') problems.push(describe(library));
  if (videos && videos.status === 'unknown') problems.push(describe(videos));
  if (!problems.length && library.status === 'known' && videos && videos.status === 'known' &&
      !VIDEO_LEVEL_FOR_LIBRARY[library.schema].includes(videos.schema))
    problems.push(`Bibliothèque (schéma ${library.schema}) et vidéothèque (schéma ${videos.schema}) ne proviennent pas de la même version : ne jamais mélanger des bases de versions ou de sauvegardes différentes.`);
  return { library, videos, compatible: !problems.length, problems };
}

function describe(r) {
  const label = r.kind === 'library' ? 'La base de la bibliothèque' : 'La base de la vidéothèque';
  if (r.status === 'empty') return `${label} est vide.`;
  if (r.status === 'known') return `${label} utilise le schéma ${r.schema} (Charly ${r.software.join(' / ')})` +
    (r.ahead.length ? `, avec une mise à niveau commencée (${r.ahead.length} élément(s) d'une version suivante).` : '.');
  if (r.unknown.length) return `${label} contient des éléments inconnus (${r.unknown.slice(0, 5).join(', ')}${r.unknown.length > 5 ? '…' : ''}) : elle ne provient pas d'une version de Charly prise en charge, ou a été modifiée à la main. Aucune migration n'est tentée.`;
  return `${label} est trop ancienne ou incomplète (manquent : ${r.missing.slice(0, 5).join(', ')}${r.missing.length > 5 ? '…' : ''}). Seules les versions 7.22.0 et ultérieures sont prises en charge.`;
}

const SUPPORTED = levels.map(l => ({ schema: l.schema, software: l.software.slice() }));
module.exports = { detect, detectPair, describe, readSchema, SUPPORTED };
