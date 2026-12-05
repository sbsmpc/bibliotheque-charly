const express = require("express");
const fileUpload = require("express-fileupload");
const fs = require("fs");
const path = require("path");
const os = require("os");
const { spawn, spawnSync } = require("child_process");
const Database = require("./sqlite");
const { XMLParser } = require("fast-xml-parser");

// v8.3.1 : réglages par variables d'environnement (fichier charly.env d'une installation autonome).
// Valeurs génériques pour une installation neuve.
const envList = (name, fallback) => { const v = String(process.env[name] || '').split(',').map(x => x.trim()).filter(Boolean); return v.length ? v : fallback; };
// v9 Alpha 3 : configuration centralisée (config.js) — défauts < fichier de configuration < variables d'environnement.
let CONFIG;
try { CONFIG = require("./config").current(); }
catch (error) {
  if (error.name !== "ConfigError") throw error;
  console.error("Configuration invalide : " + error.message + (error.solution ? "\nQue faire : " + error.solution : ""));
  process.exit(78);
}
if (!process.argv.includes("--init-db")) require("./logger").apply(CONFIG.logLevel);
// Une promesse rejetée hors d'une route est consignée sans arrêter le serveur (lot 3h).
process.on("unhandledRejection", error => console.error("[erreur] promesse rejetée non traitée :", error));
const PORT = CONFIG.port;
const CALIBRE_ROOT = CONFIG.calibreRoot;
const EXPORT_ROOT = CONFIG.exportRoot;
const DATA_DIR = CONFIG.dataDir;
const DB_PATH = path.join(DATA_DIR, "library.sqlite");
const initializing = process.argv.includes("--init-db");
const migrated = require("./migrations/a21-startup-guard")(DATA_DIR, Database, { initializing });

let PROFILES = envList("CHARLY_PROFILES", []);
const ADMIN_PROFILE = (process.env.CHARLY_ADMIN || "Admin").trim();
if (!PROFILES.includes(ADMIN_PROFILE)) PROFILES.push(ADMIN_PROFILE);
const DEFAULT_CHILDREN = envList("CHARLY_CHILDREN", []);
const DEFAULT_CATEGORIES = ["enfants", "ado", "adultes", "tout public"];
const TYPES = ["livre", "bd"];
const BD_STYLES = ["humour", "aventure", "sorcellerie", "fantastique", "policier", "science fiction", "éducatif", "historique", "autre"];
let ADULT_RESTRICTED_PROFILES = [];
let CHILD_CONFIGURABLE_PROFILES = [...DEFAULT_CHILDREN];

const BOOK_EXTS = new Set(["epub", "mobi", "pdf", "cbz", "cbr"]);
const BD_EXTS = new Set(["pdf", "cbz", "cbr"]);
const BOOK_ONLY_EXTS = new Set(["epub", "mobi"]);
const COVER_NAMES = new Set(["cover.jpg", "cover.jpeg", "folder.jpg", "front.jpg", "cover.png"]);
const EXPORTABLE_EXTS = new Set(["pdf", "cbz", "cbr"]);

fs.mkdirSync(DATA_DIR, { recursive: true });

const media = require('./file-safety');
const httpErrors = require('./http-errors');
// v9 Beta 1 (3d) : toutes les requêtes vers Internet passent par external-net.js.
const externalNet = require('./external-net').create({ enabled: () => CONFIG.externalMetadata !== false });
const BOOK_SERVICES = ['www.googleapis.com', 'openlibrary.org', 'covers.openlibrary.org'];
// Les couvertures Open Library sont servies depuis archive.org après redirection.
const COVER_IMAGE_HOSTS = ['books.google.com', 'books.googleusercontent.com', 'covers.openlibrary.org', '*.archive.org'];
const coversDir = path.resolve(DATA_DIR,'custom-covers');
const db = new Database(DB_PATH);
db.pragma("journal_mode = WAL");

db.exec(`
CREATE TABLE IF NOT EXISTS books (
  id TEXT PRIMARY KEY,
  title TEXT NOT NULL,
  author TEXT NOT NULL,
  series TEXT DEFAULT '',
  series_index TEXT DEFAULT '',
  type TEXT DEFAULT 'livre',
  category TEXT DEFAULT 'tout public',
  bd_style TEXT DEFAULT 'autre',
  book_style TEXT DEFAULT '',
  formats TEXT DEFAULT '[]',
  files TEXT DEFAULT '[]',
  cover_path TEXT DEFAULT '',
  folder_path TEXT NOT NULL,
  search_key TEXT NOT NULL,
  hidden INTEGER DEFAULT 0,
  added_at TEXT DEFAULT NULL,
  updated_at TEXT DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS ratings (
  profile TEXT NOT NULL,
  book_id TEXT NOT NULL,
  read INTEGER DEFAULT 0,
  rating INTEGER DEFAULT 0,
  updated_at TEXT DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (profile, book_id)
);

CREATE TABLE IF NOT EXISTS profile_settings (
  profile TEXT PRIMARY KEY,
  preferred_category TEXT DEFAULT '',
  preferred_bd_style TEXT DEFAULT '',
  recommended_series TEXT DEFAULT '[]',
  updated_at TEXT DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS categories (
  name TEXT PRIMARY KEY,
  sort_order INTEGER DEFAULT 0,
  created_at TEXT DEFAULT CURRENT_TIMESTAMP,
  updated_at TEXT DEFAULT CURRENT_TIMESTAMP
);
`);

for (const [index, name] of DEFAULT_CATEGORIES.entries()) {
  db.prepare(`INSERT OR IGNORE INTO categories(name, sort_order) VALUES (?, ?)`).run(name, index);
}

function getCategories() {
  return db.prepare(`SELECT name FROM categories ORDER BY sort_order ASC, name COLLATE NOCASE ASC`).all().map(r => r.name);
}

function categoryName(value) {
  return safe(value).replace(/\s+/g, ' ').trim().slice(0, 80);
}

function columnExists(table, column) {
  const rows = db.prepare(`PRAGMA table_info(${table})`).all();
  return rows.some(row => row.name === column);
}

if (!columnExists("books", "hidden")) db.exec("ALTER TABLE books ADD COLUMN hidden INTEGER DEFAULT 0");
if (!columnExists("books", "category")) db.exec("ALTER TABLE books ADD COLUMN category TEXT DEFAULT 'tout public'");
if (!columnExists("books", "bd_style")) db.exec("ALTER TABLE books ADD COLUMN bd_style TEXT DEFAULT 'autre'");
if (!columnExists("books", "book_style")) db.exec("ALTER TABLE books ADD COLUMN book_style TEXT DEFAULT ''");
if (!columnExists("books", "added_at")) db.exec("ALTER TABLE books ADD COLUMN added_at TEXT DEFAULT NULL");


db.exec(`
UPDATE books
SET type = CASE
  WHEN type IN ('bd', 'mixed') THEN 'bd'
  WHEN type = 'book' THEN 'livre'
  WHEN type = 'livre' THEN 'livre'
  ELSE 'livre'
END
WHERE type NOT IN ('livre', 'bd');

UPDATE books
SET category = 'tout public'
WHERE category IS NULL OR category = '';

UPDATE books
SET bd_style = 'autre'
WHERE bd_style IS NULL OR bd_style = '';
`);

const parser = new XMLParser({
  ignoreAttributes: false,
  attributeNamePrefix: "@_",
  textNodeName: "#text"
});

function safe(value) {
  return value == null ? "" : String(value);
}

function normalize(value) {
  return safe(value)
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .trim();
}

function getExt(fileName) {
  const i = fileName.lastIndexOf(".");
  return i >= 0 ? fileName.slice(i + 1).toLowerCase() : "";
}

function stableId(folderPath) {
  return Buffer.from(folderPath).toString("base64url");
}

function arr(value) {
  if (!value) return [];
  return Array.isArray(value) ? value : [value];
}

function textOf(value) {
  if (!value) return "";
  if (typeof value === "string") return value;
  if (typeof value === "number") return String(value);
  if (typeof value === "object") return safe(value["#text"] || value["@_content"] || "");
  return "";
}

function findMeta(metadata, name) {
  const metas = arr(metadata?.meta);
  const meta = metas.find(m => safe(m?.["@_name"]).toLowerCase() === name.toLowerCase());
  return safe(meta?.["@_content"]).trim();
}

function parseOpf(opfPath) {
  try {
    const xml = fs.readFileSync(opfPath, "utf8");
    const parsed = parser.parse(xml);
    const metadata = parsed?.package?.metadata || parsed?.metadata || {};
    const rawIdentifiers = arr(metadata["dc:identifier"] || metadata.identifier);
    const identifiers = rawIdentifiers.map(value => {
      if (typeof value === "string") return value.trim();
      return safe(value?.["#text"] || value?.["@_content"] || value?.["@_id"] || "").trim();
    }).filter(Boolean);
    const isbnCandidates = rawIdentifiers.filter(value => typeof value === 'object' && /isbn/i.test(safe(value?.['@_opf:scheme'] || value?.['@_scheme'] || ''))).map(value => safe(value?.['#text'] || ''));
    const isbn = [...isbnCandidates, ...identifiers]
      .map(v => v.replace(/^urn:isbn:/i, "").replace(/[^0-9Xx]/g, ""))
      .find(v => /^(?:97[89])?[0-9]{9}[0-9Xx]$/.test(v)) || "";
    return {
      title: textOf(metadata["dc:title"] || metadata.title),
      author: textOf(metadata["dc:creator"] || metadata.creator),
      series: findMeta(metadata, "calibre:series"),
      seriesIndex: findMeta(metadata, "calibre:series_index"),
      isbn
    };
  } catch {
    return {};
  }
}

function inferType(formats) {
  const set = new Set(formats);
  const hasBd = [...BD_EXTS].some(ext => set.has(ext));
  const hasBook = [...BOOK_ONLY_EXTS].some(ext => set.has(ext));
  if (hasBd && !hasBook) return "bd";
  return "livre";
}

function cleanType(value) {
  const v = normalize(value);
  if (v === "bd" || v === "bande dessinee" || v === "bandes dessinees") return "bd";
  return "livre";
}

function cleanCategory(value) {
  const raw = categoryName(value);
  const v = normalize(raw);
  if (v === "enfant" || v === "enfants") return "enfants";
  if (v === "ado" || v === "ados" || v === "adolescent" || v === "adolescents") return "ado";
  if (v === "adulte" || v === "adultes") return "adultes";
  const found = getCategories().find(name => normalize(name) === v);
  return found || "tout public";
}

function cleanBdStyle(value) {
  if (BD_STYLES.includes(String(value || ""))) return String(value);   // (v9.1) liste unifiée des genres
  const v = normalize(value).replace(/-/g, " ");
  if (v === "humour") return "humour";
  if (v === "aventure") return "aventure";
  if (v === "sorcellerie") return "sorcellerie";
  if (v === "fantastique") return "fantastique";
  if (v === "policier") return "policier";
  if (v === "science fiction" || v === "sciencefiction" || v === "sf") return "science fiction";
  if (v === "educatif" || v === "educative" || v === "éducatif" || v === "éducative") return "éducatif";
  if (v === "historique" || v === "histoire") return "historique";
  return "autre";
}

function buildSearchKey(book) {
  return normalize([
    book.title,
    book.author,
    book.series,
    book.series_index,
    book.type,
    book.category,
    book.bd_style,
    book.book_style,
    book.folder_path,
    ...(JSON.parse(book.formats || "[]")),
    ...(JSON.parse(book.files || "[]")),
    ...(book.id ? themesOf(book.id) : [])   // (v9.1) thèmes
  ].join(" "));
}

function loadCalibreAddedDates() {
  const result = new Map();
  const metadataPath = path.join(CALIBRE_ROOT, "metadata.db");
  if (!fs.existsSync(metadataPath)) return result;
  let calibreDb;
  try {
    calibreDb = new Database(metadataPath, { readonly: true, fileMustExist: true });
    const rows = calibreDb.prepare("SELECT path, timestamp FROM books WHERE path IS NOT NULL").all();
    for (const row of rows) {
      if (row.timestamp) {
        const raw = safe(row.timestamp).trim();
        const parsed = new Date(raw);
        result.set(normalizePathKey(row.path), Number.isNaN(parsed.getTime()) ? raw : parsed.toISOString());
      }
    }
  } catch (err) {
    console.warn("Lecture de la date d'ajout Calibre impossible:", err.message);
  } finally {
    try { calibreDb?.close(); } catch {}
  }
  return result;
}

function normalizePathKey(value) {
  return safe(value).replace(/\\/g, "/").replace(/^\/+|\/+$/g, "").toLowerCase();
}

function getBookAddedAt(workPath, fallback) {
  const relative = path.relative(CALIBRE_ROOT, workPath);
  // Calibre stores the library-relative folder as Author/Title in metadata.db.
  const key = normalizePathKey(relative);
  const calibreDate = calibreAddedDates.get(key);
  if (calibreDate) return calibreDate;
  try {
    const stat = fs.statSync(workPath);
    return new Date(stat.birthtimeMs || stat.mtimeMs).toISOString();
  } catch {
    return fallback || null;
  }
}

const calibreAddedDates = loadCalibreAddedDates();
function calibreBookMap() {
  const result = new Map();
  const metadataPath = path.join(CALIBRE_ROOT, 'metadata.db');
  if (!fs.existsSync(metadataPath)) return result;
  let source;
  try {
    source = new Database(metadataPath, { readonly: true, fileMustExist: true });
    for (const row of source.prepare('SELECT id, path FROM books WHERE path IS NOT NULL').all()) {
      result.set(normalizePathKey(row.path), Number(row.id));
    }
  } catch (e) { console.warn('Identifiants Calibre indisponibles:', e.message); }
  finally { try { source?.close(); } catch {} }
  return result;
}
if (!columnExists('books', 'stale_calibre')) db.exec('ALTER TABLE books ADD COLUMN stale_calibre INTEGER NOT NULL DEFAULT 0');
if (!columnExists('books', 'calibre_id')) db.exec('ALTER TABLE books ADD COLUMN calibre_id INTEGER DEFAULT NULL');
if (!columnExists('books', 'isbn')) db.exec("ALTER TABLE books ADD COLUMN isbn TEXT NOT NULL DEFAULT ''");
db.exec('CREATE INDEX IF NOT EXISTS idx_charly_isbn ON books(isbn)');
db.exec('CREATE UNIQUE INDEX IF NOT EXISTS idx_charly_calibre_id ON books(calibre_id) WHERE calibre_id IS NOT NULL');
function calibreIdFromFolder(workPath, mapping) {
  const key = normalizePathKey(path.relative(CALIBRE_ROOT, workPath));
  return mapping.get(key) ?? null;
}


// (v9.0.0-rc.3) scanLibrary({ dryRun }) rend un bilan : nouveaux livres, livres revenus, livres
// à masquer (dossier disparu), fichiers ou couvertures changés. En aperçu (dryRun), rien n'est écrit.
function scanLibrary({ dryRun = false } = {}) {
  if (!fs.existsSync(CALIBRE_ROOT)) throw Object.assign(new Error(`Dossier introuvable : ${CALIBRE_ROOT}`), { status: 409 });
  // v9 Beta 1 : un point de montage resté vide (disque démonté) ne doit pas masquer tout le catalogue.
  if (!fs.existsSync(path.join(CALIBRE_ROOT, 'metadata.db')) && !fs.readdirSync(CALIBRE_ROOT, { withFileTypes: true }).some(d => d.isDirectory()))
    throw Object.assign(new Error(`Bibliothèque vide ou disque absent : « ${CALIBRE_ROOT} » ne contient ni metadata.db ni dossier d'auteur. Le catalogue est conservé ; rebranchez le disque puis relancez l'indexation.`), { status: 409 });

  const calibreMapping = calibreBookMap();
  const isbnMapping = calibreIsbnMap();
  const existing = db.prepare("SELECT id, calibre_id, folder_path, hidden, added_at, title, author, series, series_index, type, category, bd_style, book_style, formats, files, cover_path, stale_calibre FROM books").all()
    .reduce((acc, row) => {
      acc[row.id] = row;
      return acc;
    }, {});

  const existingByCalibre = new Map(Object.values(existing).filter(b => b.calibre_id != null).map(b => [b.calibre_id,b]));
  // First scan after upgrade: reconcile old path-based rows with Calibre's stable numeric ID.
  for (const b of Object.values(existing)) {
    const cid = calibreIdFromFolder(b.folder_path, calibreMapping);
    if (cid != null && !existingByCalibre.has(cid)) existingByCalibre.set(cid, b);
  }
  const seenIds = new Set();
  const upsert = db.prepare(`
    INSERT INTO books (
      id, title, author, series, series_index, type, category, bd_style, formats, files, cover_path, folder_path, search_key, hidden, added_at, calibre_id, isbn, updated_at
    ) VALUES (
      @id, @title, @author, @series, @series_index, @type, @category, @bd_style, @formats, @files, @cover_path, @folder_path, @search_key, @hidden, @added_at, @calibre_id, @isbn, CURRENT_TIMESTAMP
    )
    ON CONFLICT(id) DO UPDATE SET
      type = books.type,
      category = books.category,
      bd_style = books.bd_style,
      formats = excluded.formats,
      files = excluded.files,
      cover_path = CASE WHEN instr(books.cover_path,@customCoverPrefix)=1 THEN books.cover_path WHEN excluded.cover_path != '' THEN excluded.cover_path ELSE books.cover_path END,
      folder_path = excluded.folder_path,
      calibre_id = COALESCE(excluded.calibre_id,books.calibre_id),
      isbn = CASE WHEN excluded.isbn != '' THEN excluded.isbn ELSE books.isbn END,
      search_key = excluded.search_key,
      added_at = excluded.added_at,
      hidden = CASE WHEN books.stale_calibre = 1 THEN 0 ELSE books.hidden END,
      stale_calibre = 0,
      updated_at = CURRENT_TIMESTAMP
  `);

  let count = 0;
  const authors = fs.readdirSync(CALIBRE_ROOT, { withFileTypes: true }).filter(d => d.isDirectory());
  const SAMPLE = 30, report = { dryRun, count: 0, added: { n: 0, sample: [] }, reappeared: { n: 0, sample: [] },
    updated: { n: 0, sample: [] }, hidden: { n: 0, sample: [] }, massiveVanish: false, unchanged: 0 };
  const note = (bucket, b) => { bucket.n++; if (bucket.sample.length < SAMPLE) bucket.sample.push({ title: b.title, author: b.author }); };

  const tx = db.transaction(() => {
    for (const authorDir of authors) {
      const authorName = authorDir.name;
      const authorPath = path.join(CALIBRE_ROOT, authorName);
      const works = fs.readdirSync(authorPath, { withFileTypes: true }).filter(d => d.isDirectory());

      for (const workDir of works) {
        const workName = workDir.name;
        const workPath = path.join(authorPath, workName);
        const entries = fs.readdirSync(workPath, { withFileTypes: true });

        const formats = [];
        const files = [];
        let coverPath = "";
        let opfPath = "";

        for (const entry of entries) {
          if (!entry.isFile()) continue;
          const fileName = entry.name;
          const ext = getExt(fileName);
          const lower = fileName.toLowerCase();
          const fullPath = path.join(workPath, fileName);

          if (BOOK_EXTS.has(ext)) {
            formats.push(ext);
            files.push(fileName);
          }
          if (COVER_NAMES.has(lower)) coverPath = fullPath;
          if (lower.endsWith(".opf")) opfPath = fullPath;
        }

        if (!formats.length && !opfPath && !coverPath) continue;

        const opf = opfPath ? parseOpf(opfPath) : {};
        const calibre_id = calibreIdFromFolder(workPath, calibreMapping);
        const previous = (calibre_id != null ? existingByCalibre.get(calibre_id) : null) || existing[stableId(workPath)];
        const id = previous?.id || stableId(workPath);

        const book = {
          id, calibre_id, isbn: isbnMapping.get(calibre_id) || (validIsbn(opf.isbn) ? normalizeIsbn(opf.isbn) : ''),
          title: previous?.title || opf.title || workName,
          author: previous?.author || opf.author || authorName,
          series: previous?.series || opf.series || "",
          series_index: previous?.series_index || opf.seriesIndex || "",
          type: previous?.type ? cleanType(previous.type) : inferType(formats),
          category: previous?.category ? cleanCategory(previous.category) : "tout public",
          bd_style: previous?.bd_style ? cleanBdStyle(previous.bd_style) : "autre",
          book_style: previous?.book_style || "",
          formats: JSON.stringify([...new Set(formats)]),
          files: JSON.stringify(files),
          customCoverPrefix: coversDir+path.sep,
          cover_path: coverPath || (previous && fs.existsSync(path.join(workPath, 'cover.jpg')) ? path.join(workPath, 'cover.jpg') : ''),
          folder_path: workPath,
          hidden: previous?.hidden || 0,
          added_at: getBookAddedAt(workPath, previous?.added_at || null)
        };
        book.search_key = buildSearchKey(book);

        const custom = previous?.cover_path && previous.cover_path.startsWith(coversDir + path.sep);
        if (!previous) note(report.added, book);
        else if (previous.stale_calibre) note(report.reappeared, book);
        else if (previous.formats !== book.formats || previous.files !== book.files || (!custom && (previous.cover_path || '') !== (book.cover_path || previous.cover_path || ''))) note(report.updated, book);
        else report.unchanged++;
        if (!dryRun) upsert.run(book);
        seenIds.add(id);
        count++;
      }
    }
  });

  tx();   // en aperçu, la transaction ne fait que lire
  // Masquer uniquement les anciennes entrées dont le dossier n'existe plus.
  // On conserve leurs métadonnées locales et leurs notes pour une éventuelle réapparition.
  const markStale = db.prepare('UPDATE books SET hidden=1, stale_calibre=1 WHERE id=? AND stale_calibre=0');
  const vanished = Object.values(existing).filter(old => !seenIds.has(old.id) && !fs.existsSync(old.folder_path));
  const known = Object.values(existing).filter(b => !b.hidden).length;
  // Disparition massive (disque partiellement monté, dossier renommé) : on ne masque rien et on le signale.
  const toHide = vanished.filter(old => !old.stale_calibre);
  if (vanished.length >= 20 && vanished.length > known / 2) {
    report.massiveVanish = true; report.hidden.n = toHide.length;
    if (!dryRun) console.warn(`Indexation : ${vanished.length} livres introuvables sur ${known} — disparition massive ignorée (disque débranché ou dossier déplacé ?). Aucun livre masqué.`);
  } else {
    for (const old of toHide) note(report.hidden, old);
    if (!dryRun) db.transaction(() => { for (const old of vanished) markStale.run(old.id); })();
  }
  report.count = count;
  if (dryRun) return report;
  // v8.1 : la clé de recherche venant de Calibre ignorait les corrections faites dans Charly
  // (titre, auteur, série, genre…). On la recalcule depuis la fiche Charly.
  const keyRows = db.prepare('SELECT * FROM books').all();
  const setKey = db.prepare('UPDATE books SET search_key=? WHERE id=? AND search_key!=?');
  db.transaction(() => { for (const row of keyRows) { const k = buildSearchKey(row); setKey.run(k, row.id, k); } })();
  return report;
}


function parseJsonArray(value) {
  try { return JSON.parse(value || "[]"); }
  catch { return []; }
}

function sanitizeName(value) {
  return safe(value)
    .replace(/[\\/:*?"<>|]/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 140) || "Sans titre";
}

function ensureDir(dirPath) {
  fs.mkdirSync(dirPath, { recursive: true });
}

function copyExportableFiles(book, targetRoot) {
  const copied=[], skipped=[];
  const folder=[sanitizeName(book.author || "Auteur inconnu"),sanitizeName(book.title || "Sans titre")];
  for (const fileName of parseJsonArray(book.files)) {
    if (typeof fileName !== 'string' || path.basename(fileName)!==fileName || !EXPORTABLE_EXTS.has(getExt(fileName))) continue;
    try {
      const name=sanitizeName(fileName);
      media.copyExclusive(CALIBRE_ROOT,path.join(book.folder_path,fileName),targetRoot,folder,name);
      copied.push(name);
    } catch (error) { skipped.push({fileName,reason:error.code==='EEXIST'?'Déjà présent':error.code==='ENOSPC'?'Espace disque insuffisant':error.code==='EROFS'||error.code==='EACCES'?'Dossier d\u2019export en lecture seule':'Fichier indisponible'}); }
  }
  return {copied,skipped};
}
function accountFor(profile) {
  return migrated ? db.prepare('SELECT a.*,p.birth_date,p.styles,p.categories FROM charly_accounts a LEFT JOIN charly_profiles p ON p.name=a.legacy_key WHERE a.legacy_key=? AND a.enabled=1 AND a.tombstone=0').get(profile) : undefined;
}
// (v9.1) « À éviter » : une fois appliqué, un compte enfant ne se règle plus par une liste de styles
// autorisés mais par quelques genres et thèmes à éviter (charly_meta, clé avoid_v91:<profil>).
const AVOID_META = 'avoid_v91';
function avoidApplied() { return !!db.prepare('SELECT 1 FROM charly_meta WHERE key=?').get(AVOID_META); }
function avoidOf(profile) {
  try { const v = JSON.parse(db.prepare('SELECT value FROM charly_meta WHERE key=?').get('avoid_v91:' + profile)?.value || '{}'); return { genres: Array.isArray(v.genres) ? v.genres : [], themes: Array.isArray(v.themes) ? v.themes : [] }; }
  catch { return { genres: [], themes: [] }; }
}
function profileVisibility(profile) {
  const row = accountFor(profile);
  const out = {admin:row?.role==='admin', child:row?.role==='child', active:!!row,
    styles:parseJsonArray(row?.styles), categories:parseJsonArray(row?.categories)};
  if (out.child && avoidApplied()) {
    out.avoid = avoidOf(profile);
    // Genres permis = tous, sauf ceux à éviter ; « sans genre » = '' (livres) et 'autre' (BD).
    const all = [...BD_STYLES, ''];
    out.styles = all.filter(g => !out.avoid.genres.includes(g === 'autre' ? '' : g));
  }
  return out;
}
// Prédicat de visibilité calculé une fois pour un profil (listes : une requête SQL
// au lieu d'une par livre — lot 3g). Mêmes règles que isVisibleToProfile.
function visibilityFor(profile) {
  const visibility=profileVisibility(profile);
  const styles=new Set(visibility.styles), categories=new Set(visibility.categories);
  return book => {
    if (!book) return false;
    if (visibility.admin) return true;
    if (!visibility.active || book.hidden) return false;
    if (!visibility.child) return true;
    const style=book.type==='bd'?book.bd_style:book.book_style;
    if (visibility.avoid) return categories.has(book.category) && styles.has(style || '') && !avoided().has(book.id);
    return styles.has(style) && categories.has(book.category);
  };
  // Livres portant un thème à éviter, calculés une fois et seulement si besoin.
  function avoided() {
    if (avoided.set) return avoided.set;
    const t = visibility.avoid?.themes || [];
    avoided.set = new Set(t.length && hasThemes() ? db.prepare('SELECT DISTINCT book_id FROM charly_book_themes WHERE theme IN (SELECT value FROM json_each(?))').all(JSON.stringify(t)).map(r => r.book_id) : []);
    return avoided.set;
  }
}
function isVisibleToProfile(book, profile) {
  return visibilityFor(profile)(book);
}
function isAdminProfile(profile) {
  return accountFor(profile)?.role==='admin';
}
const activeProfiles = () => migrated ? db.prepare('SELECT legacy_key FROM charly_accounts WHERE enabled=1 AND tombstone=0').all().map(r=>r.legacy_key) : PROFILES;
const isChildProfile = profile => accountFor(profile)?.role==='child';
function addBookVisibility(where,params,profile,alias='b') {
  const visibility=profileVisibility(profile);
  if (!visibility.active) where.push('1=0');
  if (!visibility.child) return;
  where.push(`EXISTS(SELECT 1 FROM json_each(@visibleCategories) WHERE value=${alias}.category)`);
  const styleExpr=`CASE WHEN ${alias}.type='bd' THEN ${alias}.bd_style ELSE ${alias}.book_style END`;
  where.push(`EXISTS(SELECT 1 FROM json_each(@visibleStyles) WHERE value=${visibility.avoid?`COALESCE(${styleExpr},'')`:styleExpr})`);
  params.visibleCategories=JSON.stringify(visibility.categories);
  params.visibleStyles=JSON.stringify(visibility.styles);
  if (visibility.avoid?.themes.length && hasThemes()) {
    where.push(`NOT EXISTS(SELECT 1 FROM charly_book_themes at WHERE at.book_id=${alias}.id AND at.theme IN (SELECT value FROM json_each(@avoidThemes)))`);
    params.avoidThemes=JSON.stringify(visibility.avoid.themes);
  }
}
function assertAdmin(profile) {
  if (!isAdminProfile(profile)) {
    const err = new Error("Action réservée à un profil administrateur");
    err.status = 403;
    throw err;
  }
}

function rebuildBookSearchKey(bookId) {
  const row = db.prepare("SELECT * FROM books WHERE id = ?").get(bookId);
  if (!row) return;
  const searchKey = buildSearchKey(row);
  db.prepare("UPDATE books SET search_key = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?").run(searchKey, bookId);
}


// Charly 5.1: additive migrations, no deletion of existing books or ratings.
db.exec(`CREATE TABLE IF NOT EXISTS charly_profiles(name TEXT PRIMARY KEY,birth_date TEXT DEFAULT '',categories TEXT DEFAULT '[]',styles TEXT DEFAULT '[]');
CREATE TABLE IF NOT EXISTS charly_author_categories(author TEXT,category TEXT,PRIMARY KEY(author,category));
CREATE TABLE IF NOT EXISTS charly_series_expected(series TEXT PRIMARY KEY,expected_volumes INTEGER NOT NULL);
CREATE INDEX IF NOT EXISTS idx_charly_series ON books(series);
CREATE INDEX IF NOT EXISTS idx_charly_author ON books(author);`);
if (!columnExists('charly_profiles','is_admin')) db.exec('ALTER TABLE charly_profiles ADD COLUMN is_admin INTEGER NOT NULL DEFAULT 0');
if (!migrated) for(const n of PROFILES)db.prepare('INSERT OR IGNORE INTO charly_profiles(name) VALUES(?)').run(n);
if (!migrated) db.prepare('UPDATE charly_profiles SET is_admin=1 WHERE name=?').run(ADMIN_PROFILE);
function ageGroup(birth){
 if(!birth)return null;
 if(!/^\d{4}-\d{2}-\d{2}$/.test(birth))throw Error('Date invalide');
 const date=new Date(birth+'T12:00:00Z');if(Number.isNaN(date.getTime())||date.toISOString().slice(0,10)!==birth)throw Error('Date invalide');
 const now=new Date();let age=now.getFullYear()-date.getUTCFullYear();
 if(now.getMonth()<date.getUTCMonth()||(now.getMonth()===date.getUTCMonth()&&now.getDate()<date.getUTCDate()))age--;
 if(age<0)throw Error('Date future');return age<10?'enfant':age<16?'ado':'adulte';
}
function refreshProfiles(){
 const rows=db.prepare('SELECT name,birth_date FROM charly_profiles ORDER BY name COLLATE NOCASE').all();
 PROFILES=rows.map(r=>r.name);
 ADULT_RESTRICTED_PROFILES=rows.filter(r=>r.birth_date?ageGroup(r.birth_date)!=='adulte':DEFAULT_CHILDREN.includes(r.name)).map(r=>r.name);
 CHILD_CONFIGURABLE_PROFILES=PROFILES.filter(n=>!isAdminProfile(n));
}
if (!migrated) refreshProfiles();
// v8.0 : suivi de lecture unifié (migration unique et non destructive des tables ratings / charly_shelf).
const readingCore = require('./reading-core');
readingCore.installSchema(db);
// v8.3 : une fois, recalcul de toutes les clés de recherche à partir des fiches Charly.
// Un serveur v7 réinstallé entre-temps (synchronisation Calibre) a pu les reconstruire à partir de Calibre,
// ce qui rendait introuvables les titres, auteurs ou séries corrigés dans Charly (bug corrigé en v8.1).
if (!db.prepare("SELECT 1 FROM charly_meta WHERE key='search_keys_rebuilt_v83'").get()) {
  const ids = db.prepare('SELECT id FROM books').all().map(r => r.id);
  const getBook = db.prepare('SELECT * FROM books WHERE id=?'), setKey = db.prepare('UPDATE books SET search_key=? WHERE id=?');
  db.transaction(() => { for (const id of ids) { const row = getBook.get(id); if (row) setKey.run(buildSearchKey(row), id); } db.prepare("INSERT INTO charly_meta(key,value) VALUES('search_keys_rebuilt_v83',?)").run(String(ids.length)); })();
  console.log(`Charly v8.3 : ${ids.length} clés de recherche recalculées`);
}
function allowedArray(input,allowed){return [...new Set((Array.isArray(input)?input:[]).map(x=>String(x).trim()).filter(x=>allowed.includes(x)))];}
function allStyles(){return [...new Set([...BD_STYLES,...db.prepare("SELECT DISTINCT book_style FROM books WHERE trim(COALESCE(book_style,''))!=''").all().map(x=>x.book_style)])];}

const app = express();
app.enable("case sensitive routing");
// (9.2) Code d'arrêt propre, écrit dans charly.json (lisible seulement par ce compte) : voir auth-gate.js.
const STOP_TOKEN = require('node:crypto').randomBytes(32).toString('hex');
const gate = initializing ? null : require('./auth-gate').installGate(app,db,PORT,Date.now,{ sessionFile: path.join(CONFIG.cacheDir, 'sessions.json'), stopToken: STOP_TOKEN, onStop: () => shutdown('arrêt demandé') });
const validatePolicy = initializing ? () => {} : require('./permissions').installPolicy(app,db);
app.use(express.json({ limit: "2mb" }));
// Relevé anonyme des erreurs 500 (méthode, forme de route, heure) pour le diagnostic de l'administration.
app.use(require("./recent-errors").middleware);
app.use('/api/upload-cover',(req,res,next)=>req.actor?.role==='admin'?next():res.sendStatus(403),
  fileUpload({limits:{fileSize:8*1024*1024},abortOnLimit:true}));
app.use(express.static(path.join(__dirname, "public")));
require("./video-module").installVideoModule(app, DATA_DIR, { isAdminProfile, accountFor, initializing, externalNet });

// Réglages visuels persistants et partagés entre livres et vidéos.
db.exec(`CREATE TABLE IF NOT EXISTS ui_preferences (
  profile TEXT PRIMARY KEY, theme TEXT NOT NULL DEFAULT 'clair',
  density TEXT NOT NULL DEFAULT 'confort', text_size TEXT NOT NULL DEFAULT 'normal',
  updated_at TEXT DEFAULT CURRENT_TIMESTAMP
)`);
const UI_OPTIONS = { theme: ['clair','sombre','sepia'], density: ['confort','compact'], textSize: ['normal','grand','tres-grand'] };
app.get('/api/ui-preferences', (req,res) => {
  const profile = safe(req.query.profile || '');
  if (!activeProfiles().includes(profile)) return res.status(400).json({ok:false,error:'Profil inconnu'});
  const row=db.prepare('SELECT theme,density,text_size FROM ui_preferences WHERE profile=?').get(profile);
  res.json({ok:true,profile,preferences:{theme:row?.theme||'clair',density:row?.density||'confort',textSize:row?.text_size||'normal'}});
});
app.post('/api/ui-preferences',(req,res)=>{
  const profile=safe(req.body?.profile||'');
  const p=req.body?.preferences;
  if(!activeProfiles().includes(profile)||!p||typeof p!=='object'||Object.keys(UI_OPTIONS).some(k=>!UI_OPTIONS[k].includes(p[k])))
    return res.status(400).json({ok:false,error:'Préférences ou profil invalides'});
  db.prepare(`INSERT INTO ui_preferences(profile,theme,density,text_size) VALUES(?,?,?,?)
    ON CONFLICT(profile) DO UPDATE SET theme=excluded.theme,density=excluded.density,text_size=excluded.text_size,updated_at=CURRENT_TIMESTAMP`)
    .run(profile,p.theme,p.density,p.textSize);
  res.json({ok:true});
});


// v9 Alpha 3 : assistant de premier démarrage et diagnostic (administrateur uniquement).
let setupVideoDb = null;
if (gate) require('./setup-routes')(app, db, { config: { ...CONFIG, installDir: __dirname },
  videoDb: () => (setupVideoDb ||= new Database(path.join(DATA_DIR, 'videos.sqlite'), { readonly: true, fileMustExist: true })) });
if (gate) require('./account-routes')(app,db,gate,actor => {
  const visible = profileVisibility(actor.legacy_key);
  return {categories:visible.child ? visible.categories : getCategories(),styles:visible.child ? visible.styles : allStyles(),validateBirth:ageGroup,
    ageLevels:{applied:ageApplied(),labels:require('./age-levels').LABELS},avoidApplied:avoidApplied()};
});
app.get('/api/charly/authors',(req,res)=>{const q=safe(req.query.q||'').trim();const rows=db.prepare(`SELECT author,COUNT(*) total FROM books WHERE trim(author)!='' ${q?'AND author LIKE ?':''} GROUP BY author ORDER BY total DESC,author COLLATE NOCASE LIMIT 300`).all(...(q?['%'+q+'%']:[]));const cats=db.prepare('SELECT category FROM charly_author_categories WHERE author=?');res.json({authors:rows.map(r=>({...r,categories:cats.all(r.author).map(x=>x.category)})),categories:getCategories()});});
app.post('/api/charly/authors',(req,res)=>{try{assertAdmin(safe(req.body.profile||''));const author=safe(req.body.author||'').trim();
 if(!db.prepare('SELECT 1 FROM books WHERE author=?').get(author))return res.status(404).json({error:'Auteur introuvable'});
 const cats=allowedArray(req.body.categories,getCategories());db.transaction(()=>{db.prepare('DELETE FROM charly_author_categories WHERE author=?').run(author);const ins=db.prepare('INSERT INTO charly_author_categories(author,category) VALUES(?,?)');cats.forEach(cat=>ins.run(author,cat));if(req.body.applyToBooks===true&&cats.length===1){/* (v9.0.0-rc.3) journalisé, donc annulable */const batchId=require('crypto').randomUUID(),label=`Catégorie « ${cats[0]} » pour les livres de ${author}`.slice(0,200),log=db.prepare('INSERT INTO charly_admin_journal(batch_id,profile,label,book_id,field,old_value,new_value) VALUES(?,?,?,?,?,?,?)');for(const b of db.prepare('SELECT id,category FROM books WHERE author=? AND category IS NOT ?').all(author,cats[0]))log.run(batchId,safe(req.body.profile),label,b.id,'category',b.category??'',cats[0]);db.prepare('UPDATE books SET category=?,updated_at=CURRENT_TIMESTAMP WHERE author=?').run(cats[0],author);}})();res.json({ok:true});
 }catch(e){httpErrors.send(res, e);}});
app.get('/api/charly/series-audit',(req,res)=>{const q=safe(req.query.q||'').trim();const rows=db.prepare(`SELECT id,title,series,series_index,type FROM books WHERE hidden=0 AND trim(series)!='' ${q?'AND series LIKE ?':''} ORDER BY series COLLATE NOCASE`).all(...(q?['%'+q+'%']:[]));const grouped=new Map();for(const b of rows){if(!grouped.has(b.series))grouped.set(b.series,[]);grouped.get(b.series).push(b);}const expected=new Map(db.prepare('SELECT series,expected_volumes FROM charly_series_expected').all().map(r=>[r.series,r.expected_volumes]));const series=[...grouped].map(([name,items])=>{const nums=items.map(b=>Number(String(b.series_index||'').replace(',','.'))).filter(n=>Number.isInteger(n)&&n>0&&n<=1000);const owned=[...new Set(nums)].sort((a,b)=>a-b);const max=expected.get(name)??Math.max(0,...owned);const missing=Array.from({length:max},(_,i)=>i+1).filter(n=>!owned.includes(n));return {name,total:items.length,owned,missing,duplicates:owned.filter(n=>nums.filter(v=>v===n).length>1),expected:expected.get(name)??null,complete:expected.has(name)&&!missing.length,unnumbered:items.length-nums.length,items};});res.json({series,total:series.length});});
app.post('/api/charly/series-audit/volume',(req,res)=>{try{
 assertAdmin(safe(req.body.profile||''));
 const id=safe(req.body.id||''),volume=String(req.body.volume??'').trim().replace(',','.');
 if(!/^\d+(?:\.\d+)?$/.test(volume)||Number(volume)<=0||Number(volume)>1000)throw Error('Numéro de tome invalide');
 const row=db.prepare('SELECT id FROM books WHERE id=?').get(id);
 if(!row)return res.status(404).json({error:'Livre introuvable'});
 db.prepare('UPDATE books SET series_index=?,updated_at=CURRENT_TIMESTAMP WHERE id=?').run(volume,id);
 res.json({ok:true});
 }catch(e){httpErrors.send(res, e);}});
app.post('/api/charly/series-audit/expected',(req,res)=>{try{assertAdmin(safe(req.body.profile||''));const name=safe(req.body.series||'').trim(),n=Number(req.body.expected);if(!name||!Number.isInteger(n)||n<0||n>1000)throw Error('Nombre de tomes invalide');db.prepare('INSERT INTO charly_series_expected(series,expected_volumes) VALUES(?,?) ON CONFLICT(series) DO UPDATE SET expected_volumes=excluded.expected_volumes').run(name,n);res.json({ok:true});}catch(e){httpErrors.send(res, e);}});


function authorSignature(name) {
  return normalize(name).replace(/[^a-z0-9\s-]/g,' ').split(/\s+/).filter(Boolean).sort().join(' ');
}
app.get('/api/charly/author-unification',(req,res)=>{
  const rows=db.prepare("SELECT author, COUNT(*) AS total FROM books WHERE trim(author) != '' GROUP BY author ORDER BY author COLLATE NOCASE").all();
  const groups=new Map();
  for(const row of rows){const key=authorSignature(row.author);if(!groups.has(key))groups.set(key,[]);groups.get(key).push(row);}
  res.json({groups:[...groups.values()].filter(g=>g.length>1).sort((a,b)=>b.reduce((n,r)=>n+r.total,0)-a.reduce((n,r)=>n+r.total,0)),totalAuthors:rows.length});
});
app.post('/api/charly/author-unification',(req,res)=>{
  try {
    assertAdmin(safe(req.body.profile));
    const target=safe(req.body.target).trim(),sources=[...new Set(Array.isArray(req.body.sources)?req.body.sources:[])].map(x=>safe(x).trim()).filter(x=>x&&x!==target);
    if(!target||target.length>200||!sources.length)throw Error('Choisir un nom canonique et au moins une variante');
    // (v9.0.0-rc.3) Inscrit dans le journal de la Gestion : la fusion s'annule de là, livre par livre.
    const batchId=require('crypto').randomUUID(),label=`Auteurs unifiés : ${sources.join(', ')} → ${target}`.slice(0,200);
    const log=db.prepare('INSERT INTO charly_admin_journal(batch_id,profile,label,book_id,field,old_value,new_value) VALUES(?,?,?,?,?,?,?)');
    const tx=db.transaction(()=>{
      const stmt=db.prepare('UPDATE books SET author=?,updated_at=CURRENT_TIMESTAMP WHERE author=?');
      const updateKey=db.prepare('UPDATE books SET search_key=? WHERE id=?');
      let changed=0;
      for(const source of sources){
        for(const b of db.prepare('SELECT id FROM books WHERE author=?').all(source))log.run(batchId,safe(req.body.profile),label,b.id,'author',source,target);
        changed+=stmt.run(target,source).changes;
        const tags=db.prepare('SELECT category FROM charly_author_categories WHERE author=?').all(source);
        for(const t of tags)db.prepare('INSERT OR IGNORE INTO charly_author_categories(author,category) VALUES(?,?)').run(target,t.category);
        db.prepare('DELETE FROM charly_author_categories WHERE author=?').run(source);
      }
      for(const b of db.prepare('SELECT * FROM books WHERE author=?').all(target))updateKey.run(buildSearchKey(b),b.id);
      return changed;
    });
    const changed=tx();res.json({ok:true,changed,batchId:changed?batchId:null,label});
  } catch(e){httpErrors.send(res, e);}
});
app.get('/api/charly/sync-status',(req,res)=>{
 const rows=db.prepare('SELECT id,folder_path,cover_path,calibre_id FROM books').all();
 res.json({total:rows.length,staleCalibre:db.prepare('SELECT count(*) AS n FROM books WHERE stale_calibre=1').get().n,missingFolders:rows.filter(b=>!fs.existsSync(b.folder_path)).length,missingCovers:rows.filter(b=>!b.cover_path||!fs.existsSync(b.cover_path)).length,linkedCalibre:rows.filter(b=>b.calibre_id!=null).length,calibreRoot:CALIBRE_ROOT,last:lastSync});
});
app.get("/api/config", (req, res) => {
  const profile = req.actor.legacy_key;
  const visible = profileVisibility(profile);
  res.json({ profiles:[profile],adminProfile:visible.admin?profile:null,adminProfiles:visible.admin?[profile]:[],
    categories:visible.child?visible.categories:getCategories(),types:TYPES,
    bdStyles:visible.child?BD_STYLES.filter(x=>visible.styles.includes(x)):BD_STYLES,
    bookStyles:visible.child?visible.styles:allStyles(),
    adultRestrictedProfiles:visible.child?[profile]:[],childConfigurableProfiles:visible.admin?activeProfiles().filter(isChildProfile):[],
    // (v9.1) libellés des âges, genre unique, thèmes présents dans ce que le profil peut voir
    ageLevels:{applied:ageApplied(),labels:require('./age-levels').LABELS},
    genres:{applied:genresApplied(),list:genres.GENRES.map(g=>({key:g,label:genres.label(g)}))},
    themes:themesFor(profile) });

});

// (v9.0.0-rc.3) Dernière synchronisation (automatique ou manuelle), pour le bilan de la Gestion.
let lastSync = null;
function runSync(source) {
  const report = scanLibrary();
  lastSync = { at: new Date().toISOString(), source, report };
  return report;
}
app.post("/api/scan", (req, res) => {
  try {
    if (req.body?.preview === true) return res.json({ ok: true, ...scanLibrary({ dryRun: true }), calibreRoot: CALIBRE_ROOT });
    const report = runSync('manuelle');
    res.json({ ok: true, ...report, at: lastSync.at });
  } catch (err) {
    httpErrors.send(res, err);
  }
});


// Gestion des catégories : création, renommage et affectation de livres/séries.
app.get("/api/admin/categories", (req, res) => {
  try {
    assertAdmin(safe(req.query.profile || ""));
    const rows = db.prepare(`
      SELECT c.name, c.sort_order, COUNT(b.id) AS count
      FROM categories c
      LEFT JOIN books b ON b.category = c.name
      GROUP BY c.name, c.sort_order
      ORDER BY c.sort_order ASC, c.name COLLATE NOCASE ASC
    `).all();
    res.json({ categories: rows });
  } catch (err) {
    httpErrors.send(res, err);
  }
});

app.post("/api/admin/categories", (req, res) => {
  try {
    assertAdmin(safe(req.body.profile || ""));
    const name = categoryName(req.body.name);
    if (!name || name.length < 2) return res.status(400).json({ ok:false, error:"Nom de catégorie invalide" });
    if (getCategories().some(c => normalize(c) === normalize(name))) return res.status(409).json({ ok:false, error:"Cette catégorie existe déjà" });
    const max = db.prepare("SELECT COALESCE(MAX(sort_order), -1) AS n FROM categories").get().n;
    db.prepare("INSERT INTO categories(name, sort_order) VALUES (?, ?)").run(name, Number(max)+1);
    res.json({ ok:true, categories:getCategories() });
  } catch (err) {
    httpErrors.send(res, err);
  }
});

app.patch("/api/admin/categories", (req, res) => {
  try {
    assertAdmin(safe(req.body.profile || ""));
    const oldName = categoryName(req.body.oldName);
    const newName = categoryName(req.body.newName);
    if (!oldName || !newName) return res.status(400).json({ok:false,error:"Nom de catégorie obligatoire"});
    if (normalize(oldName) === normalize(newName)) return res.json({ok:true, categories:getCategories()});
    if (!db.prepare("SELECT 1 FROM categories WHERE name = ?").get(oldName)) return res.status(404).json({ok:false,error:"Catégorie introuvable"});
    if (getCategories().some(c => normalize(c) === normalize(newName))) return res.status(409).json({ok:false,error:"Cette catégorie existe déjà"});
    const tx = db.transaction(() => {
      db.prepare("UPDATE categories SET name = ?, updated_at = CURRENT_TIMESTAMP WHERE name = ?").run(newName, oldName);
      db.prepare("UPDATE books SET category = ?, updated_at = CURRENT_TIMESTAMP WHERE category = ?").run(newName, oldName);
    });
    tx();
    res.json({ok:true,categories:getCategories()});
  } catch (err) {
    httpErrors.send(res, err);
  }
});

app.get("/api/admin/category-items", (req, res) => {
  try {
    assertAdmin(safe(req.query.profile || ""));
    const q = normalize(req.query.q || "");
    const limit = Math.min(Math.max(parseInt(req.query.limit || "40",10),1),100);
    const params = { limit };
    const where = [];
    if (q) { where.push("b.search_key LIKE @q"); params.q = `%${q}%`; }
    const books = db.prepare(`
      SELECT id,title,author,series,series_index,type,category
      FROM books b ${where.length ? "WHERE "+where.join(" AND ") : ""}
      ORDER BY title COLLATE NOCASE ASC LIMIT @limit
    `).all(params);
    const series = db.prepare(`
      SELECT series, COUNT(*) AS count, MAX(category) AS category
      FROM books WHERE trim(series) != ''
      GROUP BY series ORDER BY series COLLATE NOCASE ASC
    `).all();
    res.json({books,series});
  } catch (err) {
    httpErrors.send(res, err);
  }
});

app.post("/api/admin/category-assign", (req, res) => {
  try {
    assertAdmin(safe(req.body.profile || ""));
    const category = categoryName(req.body.category);
    const canonical = getCategories().find(c => normalize(c) === normalize(category));
    if (!canonical) return res.status(400).json({ok:false,error:"Catégorie inconnue"});
    const bookIds = Array.isArray(req.body.bookIds) ? req.body.bookIds.map(String).filter(Boolean) : [];
    const seriesNames = Array.isArray(req.body.seriesNames) ? req.body.seriesNames.map(categoryName).filter(Boolean) : [];
    const updateBook = db.prepare("UPDATE books SET category = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?");
    const updateSeries = db.prepare("UPDATE books SET category = ?, updated_at = CURRENT_TIMESTAMP WHERE series = ?");
    const tx = db.transaction(() => {
      for (const id of bookIds) updateBook.run(canonical,id);
      for (const series of seriesNames) updateSeries.run(canonical,series);
    });
    tx();
    res.json({ok:true,category:canonical,updatedBooks:bookIds.length,updatedSeries:seriesNames.length});
  } catch (err) {
    httpErrors.send(res, err);
  }
});



// Modification groupée d'une série : catégorie, type et style livre/BD.
app.post("/api/admin/book-series-style", (req, res) => {
  try {
    assertAdmin(safe(req.body.profile || ""));
    const seriesName = safe(req.body.series || "").trim();
    if (!seriesName) return res.status(400).json({ ok: false, error: "Série obligatoire" });
    const category = req.body.category ? cleanCategory(req.body.category) : "";
    const type = req.body.type ? cleanType(req.body.type) : "";
    const bdStyle = req.body.bdStyle ? cleanBdStyle(req.body.bdStyle) : "";
    const bookStyle = safe(req.body.bookStyle || "").trim();
    if (bookStyle && (bookStyle.length > 80 || !/^[\p{L}\p{N}][\p{L}\p{N} .&'’+\-()/:]*$/u.test(bookStyle))) {
      return res.status(400).json({ ok: false, error: "Style livre invalide" });
    }
    if (!category && !type && !bdStyle && !bookStyle) return res.status(400).json({ ok: false, error: "Aucune modification demandée" });

    const sets = [];
    const params = { series: seriesName };
    if (category) { sets.push("category = @category"); params.category = category; }
    if (type) { sets.push("type = @type"); params.type = type; }
    if (bdStyle) { sets.push("bd_style = @bdStyle"); params.bdStyle = bdStyle; }
    if (bookStyle) { sets.push("book_style = @bookStyle"); params.bookStyle = bookStyle; }
    sets.push("updated_at = CURRENT_TIMESTAMP");
    const result = db.prepare(`UPDATE books SET ${sets.join(", ")} WHERE series = @series`).run(params);
    const rows = db.prepare("SELECT id FROM books WHERE series = ?").all(seriesName);
    const tx = db.transaction(() => rows.forEach(row => rebuildBookSearchKey(row.id)));
    tx();
    res.json({ ok: true, updated: result.changes, series: seriesName });
  } catch (err) {
    console.error(err);
    httpErrors.send(res, err);
  }
});

app.post("/api/admin/book-author-style", (req, res) => {
  try {
    const profile = safe(req.body.profile || "");
    if (!isAdminProfile(profile)) {
      return res.status(403).json({ ok: false, error: "Seul l'admin peut modifier le style" });
    }

    const author = safe(req.body.author || "").trim();
    const style = safe(req.body.style || "").trim();

    if (style.length > 80 || !/^[\p{L}\p{N}][\p{L}\p{N} .&'’+\-()/:]*$/u.test(style)) {
      return res.status(400).json({ ok: false, error: "Style invalide" });
    }

    if (!author) {
      return res.status(400).json({ ok: false, error: "Auteur manquant" });
    }

    const result = db.prepare(`
      UPDATE books
      SET book_style = ?, updated_at = CURRENT_TIMESTAMP
      WHERE author = ? AND type = 'livre'
    `).run(style, author);

    const rows = db.prepare("SELECT id FROM books WHERE author = ? AND type = 'livre'").all(author);
    for (const row of rows) rebuildBookSearchKey(row.id);

    res.json({ ok: true, updated: result.changes, author, style });
  } catch (err) {
    console.error(err);
    httpErrors.send(res, err);
  }
});


function titleTokens(value) {
  return normalize(value)
    .replace(/[^a-z0-9àâäçéèêëîïôöùûüÿñæœ ]/gi, " ")
    .split(/\s+/)
    .filter(t => t.length > 2 && !["tome", "vol", "volume", "edition", "édition", "ebook", "french", "version"].includes(t));
}

function similarity(a, b) {
  const aa = new Set(titleTokens(a));
  const bb = new Set(titleTokens(b));
  if (!aa.size || !bb.size) return 0;
  let hit = 0;
  for (const t of aa) if (bb.has(t)) hit++;
  return hit / Math.max(aa.size, bb.size);
}

function normalizeAuthor(value) {
  const tokens = normalize(value || "")
    .replace(/[,;]+/g, " ")
    .split(/\s+/)
    .filter(Boolean);
  return [...new Set(tokens)].sort().join(" ");
}

function authorSimilarity(a, b) {
  const aa = new Set(normalizeAuthor(a).split(/\s+/).filter(Boolean));
  const bb = new Set(normalizeAuthor(b).split(/\s+/).filter(Boolean));
  if (!aa.size || !bb.size) return 0;
  let hit = 0;
  for (const t of aa) if (bb.has(t)) hit++;
  return hit / Math.max(aa.size, bb.size);
}

function getBookIsbn(book) {
  try {
    const entries = fs.readdirSync(book.folder_path, { withFileTypes: true });
    const opfEntry = entries.find(e => e.isFile() && e.name.toLowerCase().endsWith(".opf"));
    if (!opfEntry) return "";
    return parseOpf(path.join(book.folder_path, opfEntry.name)).isbn || "";
  } catch {
    return "";
  }
}

function normalizeIsbn(value) {
  return safe(value || "").replace(/^urn:isbn:/i, "").replace(/[^0-9Xx]/g, "").toUpperCase();
}

// Identifiants Calibre (source prioritaire) : l'ISBN peut ne pas être exporté dans metadata.opf.
function calibreIsbnMap() {
  const result = new Map();
  const file = path.join(CALIBRE_ROOT, 'metadata.db');
  if (!fs.existsSync(file)) return result;
  let source;
  try {
    source = new Database(file, { readonly: true, fileMustExist: true });
    const tables = source.prepare("SELECT name FROM sqlite_master WHERE type='table'").all().map(r => r.name);
    if (!tables.includes('identifiers')) return result;
    for (const r of source.prepare("SELECT book, val FROM identifiers WHERE lower(type)='isbn'").all()) {
      const value = normalizeIsbn(r.val);
      if (validIsbn(value)) result.set(Number(r.book), value);
    }
  } catch (e) { console.warn('Lecture ISBN Calibre:', e.message); }
  finally { try { source?.close(); } catch {} }
  return result;
}
function validIsbn(value) {
  const s = normalizeIsbn(value);
  if (/^[0-9]{13}$/.test(s)) return [...s].reduce((sum, c, i) => sum + Number(c) * (i % 2 ? 3 : 1), 0) % 10 === 0;
  if (/^[0-9]{9}[0-9X]$/.test(s)) return [...s].reduce((sum, c, i) => sum + (10-i) * (c === 'X' ? 10 : Number(c)), 0) % 11 === 0;
  return false;
}
function getBookIsbnReliable(book, isbnMapping = null) {
  const stored = normalizeIsbn(book.isbn);
  if (validIsbn(stored)) return stored;
  if (book.calibre_id != null) {
    const found = (isbnMapping || calibreIsbnMap()).get(Number(book.calibre_id));
    if (found) return found;
  }
  const opf = normalizeIsbn(getBookIsbn(book));
  return validIsbn(opf) ? opf : '';
}

function coverScore(book, title, authors) {
  const wanted = normalize(book.title || "");
  const candidate = normalize(title || "");
  const titleScore = similarity(book.title, title);
  const authorScore = authorSimilarity(book.author, authors);
  let score = titleScore * 70 + authorScore * 30;
  if (candidate === wanted) score += 35;
  else if (candidate.includes(wanted) || wanted.includes(candidate)) score += 18;
  if (authorScore >= 0.5) score += 15;
  return Math.min(100, Math.round(score));
}

function cleanGoogleImageUrl(url) {
  if (!url) return "";
  return String(url).replace(/^http:\/\//, "https://").replace(/&amp;/g, "&");
}

async function searchOnlineCovers(book) {
  externalNet.assertEnabled();
  const isbn = getBookIsbnReliable(book);
  if (!isbn) return { candidates: [], diagnostics: [{ error: "ISBN absent des métadonnées Calibre : recherche de couverture impossible." }] };
  // Recherche exclusivement par ISBN : pas de correspondances approximatives par titre.
  const urls = [
    `https://www.googleapis.com/books/v1/volumes?q=isbn:${encodeURIComponent(isbn)}&maxResults=10&printType=books`,
    `https://openlibrary.org/isbn/${encodeURIComponent(isbn)}.json`
  ];
  const candidates = [];
  const diagnostics = [];
  const addCandidate = (candidate) => {
    if (!candidate.imageUrl) return;
    candidates.push(candidate);
  };

  for (const url of urls) {
    try {
      const response = await externalNet.fetchJson(url, { allowed: BOOK_SERVICES, timeout: 8000 });
      diagnostics.push({ url, status: response.status, ok: response.ok });
      if (!response.ok) continue;
      const data = response.data;

      if (url.includes("googleapis.com")) {
        for (const item of data.items || []) {
          const info = item.volumeInfo || {};
          const image = cleanGoogleImageUrl(info.imageLinks?.extraLarge || info.imageLinks?.large || info.imageLinks?.medium || info.imageLinks?.thumbnail);
          if (!image) continue;
          const authors = Array.isArray(info.authors) ? info.authors.join(" ") : "";
          const candidateIsbns = (info.industryIdentifiers || []).map(x => normalizeIsbn(x.identifier));
          if (!candidateIsbns.includes(isbn)) continue;
          const candidateIsbn = isbn;
          const score = 100;
          addCandidate({ source: "Google Books", title: info.title || "", author: authors, imageUrl: image, score, isbn: candidateIsbn });
        }
      } else if (url.includes("openlibrary.org/isbn/")) {
        const doc = data || {};
        const title = doc.title || "";
        const authors = Array.isArray(doc.authors) ? doc.authors.map(a => a.name || "").filter(Boolean).join(" ") : "";
        const coverId = doc.covers?.[0];
        if (coverId) addCandidate({ source: "Open Library", title, author: authors, imageUrl: `https://covers.openlibrary.org/b/id/${coverId}-L.jpg`, score: 100, isbn });
      } else {
        for (const doc of (data.docs || []).slice(0, 20)) {
          if (!doc.cover_i) continue;
          const authors = Array.isArray(doc.author_name) ? doc.author_name.join(" ") : "";
          const docIsbn = normalizeIsbn((doc.isbn || []).find(Boolean) || "");
          let score = coverScore(book, doc.title || "", authors);
          if (isbn && docIsbn === isbn) score = 100;
          addCandidate({ source: "Open Library", title: doc.title || "", author: authors, imageUrl: `https://covers.openlibrary.org/b/id/${doc.cover_i}-L.jpg`, score, isbn: docIsbn });
        }
      }
    } catch (err) {
      diagnostics.push({ url, status: 0, ok: false, error: err.message });
      console.warn("Cover search:", url, err.message);
    }
  }

  // Open Library propose aussi un accès direct par ISBN, même sans fiche /isbn/{isbn}.json.
  // default=false évite l'image générique « couverture absente ».
  if (!candidates.length) {
    const direct = `https://covers.openlibrary.org/b/isbn/${encodeURIComponent(isbn)}-L.jpg?default=false`;
    try {
      const r = await externalNet.probe(direct, { allowed: COVER_IMAGE_HOSTS, timeout: 8000 });
      diagnostics.push({ url: direct, status: r.status, ok: r.ok });
      if (r.ok && (!r.bytes || r.bytes >= 5000) && r.type.startsWith('image/'))
        addCandidate({source:'Open Library ISBN',title:book.title,author:book.author,imageUrl:direct,score:100,isbn});
    } catch(e) { diagnostics.push({url:direct,error:e.message}); }
  }
  const seen = new Set();
  const result = candidates
    .filter(c => c.imageUrl && !seen.has(c.imageUrl) && seen.add(c.imageUrl))
    .sort((a, b) => b.score - a.score)
    .slice(0, 10);
  return { candidates: result, diagnostics };
}

async function downloadCoverToBook(book, imageUrl) {
  const buffer = await externalNet.fetchImage(imageUrl, COVER_IMAGE_HOSTS);
  const destPath = await media.saveImage(coversDir,buffer);
  db.prepare("UPDATE books SET cover_path = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?").run(destPath, book.id);
  return destPath;
}

app.get("/api/books/:id/cover-search", async (req, res) => {
  try {
    const book = db.prepare("SELECT * FROM books WHERE id = ?").get(req.params.id);
    if (!book) return res.status(404).json({ ok: false, error: "Ouvrage introuvable" });
    const profile = safe(req.query.profile || "");
    assertAdmin(profile);
    const result = await searchOnlineCovers(book);
    res.json({ ok: true, candidates: result.candidates, diagnostics: result.diagnostics });
  } catch (err) {
    httpErrors.send(res, err);
  }
});

app.post("/api/books/:id/cover-auto", async (req, res) => {
  try {
    const profile = safe(req.body.profile || "");
    assertAdmin(profile);
    const book = db.prepare("SELECT * FROM books WHERE id = ?").get(req.params.id);
    if (!book) return res.status(404).json({ ok: false, error: "Ouvrage introuvable" });
    const coverResult = await searchOnlineCovers(book);
    const candidates = coverResult.candidates;
    const best = candidates[0];
    if (!best || best.score < 55) {
      return res.json({ ok: false, found: false, candidates, diagnostics: coverResult.diagnostics || [], message: candidates.length ? "Aucune correspondance suffisamment fiable." : "Aucune couverture candidate reçue des services en ligne." });
    }
    await downloadCoverToBook(book, best.imageUrl);
    res.json({ ok: true, found: true, candidate: best, coverUrl: `/cover/${encodeURIComponent(book.id)}?v=${Date.now()}` });
  } catch (err) {
    httpErrors.send(res, err);
  }
});

app.get('/api/charly/missing-covers',(req,res)=>{
 const q=safe(req.query.q||'').trim().toLowerCase();
 const isbnMapping=calibreIsbnMap();
 const rows=db.prepare('SELECT id,title,author,series,series_index,cover_path,folder_path,isbn,calibre_id FROM books WHERE hidden=0 ORDER BY title COLLATE NOCASE').all()
 .filter(b=>(!b.cover_path||!fs.existsSync(b.cover_path))&&(!q||[b.title,b.author,b.series].some(v=>String(v||'').toLowerCase().includes(q))));
 res.json({total:rows.length,books:rows.slice(0,300).map(b=>({id:b.id,title:b.title,author:b.author,series:b.series,series_index:b.series_index,isbn:getBookIsbnReliable(b,isbnMapping)}))});
});
app.post("/api/admin/covers-auto", async (req, res) => {
  try {
    assertAdmin(safe(req.body.profile || ""));
    externalNet.assertEnabled();
    const limit = Math.min(Math.max(parseInt(req.body.limit || "50", 10), 1), 200);
    const isbnMapping = calibreIsbnMap();
    const books = db.prepare("SELECT * FROM books WHERE hidden=0 ORDER BY title COLLATE NOCASE").all().filter(b=>(!b.cover_path||!fs.existsSync(b.cover_path)) && !!getBookIsbnReliable(b,isbnMapping)).slice(0,limit);
    const results = [];
    for (const book of books) {
      try {
        const coverResult = await searchOnlineCovers(book);
        const candidates = coverResult.candidates;
        const best = candidates[0];
        if (!best || best.score < 55) {
          results.push({ id: book.id, title: book.title, isbn:getBookIsbnReliable(book), found: false, score: best?.score || 0, diagnostics:coverResult.diagnostics });
          continue;
        }
        await downloadCoverToBook(book, best.imageUrl);
        results.push({ id: book.id, title: book.title, found: true, score: best.score, source: best.source });
      } catch (err) {
        results.push({ id: book.id, title: book.title, isbn:getBookIsbnReliable(book), found: false, error: err.message });
      }
    }
    res.json({ ok: true, total: books.length, results });
  } catch (err) {
    httpErrors.send(res, err);
  }
});

app.post("/api/upload-cover", async (req, res) => {
  try {
    const profile = safe(req.body.profile || "");
    const bookId = safe(req.body.bookId || "");

    if (!isAdminProfile(profile)) {
      return res.status(403).json({ ok: false, error: "Seul un profil administrateur peut modifier les couvertures" });
    }

    if (!bookId) {
      return res.status(400).json({ ok: false, error: "bookId manquant" });
    }

    if (!req.files || !req.files.cover) {
      return res.status(400).json({ ok: false, error: "Fichier cover manquant" });
    }

    const cover = req.files.cover;
    const ext = path.extname(cover.name || "").toLowerCase();
    const allowedExts = new Set([".jpg", ".jpeg", ".png", ".webp"]);

    if (!allowedExts.has(ext)) {
      return res.status(400).json({ ok: false, error: "Format accepté : jpg, jpeg, png ou webp" });
    }

    if (!/^image\//.test(cover.mimetype || "")) {
      return res.status(400).json({ ok: false, error: "Le fichier doit être une image" });
    }

    const book = db.prepare("SELECT id, folder_path FROM books WHERE id = ?").get(bookId);
    if (!book) {
      return res.status(404).json({ ok: false, error: "Ouvrage introuvable" });
    }

    const destPath = await media.saveImage(coversDir,cover.data);

    db.prepare("UPDATE books SET cover_path = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?").run(destPath, bookId);

    res.json({ ok: true, coverUrl: `/cover/${encodeURIComponent(bookId)}?v=${Date.now()}` });
  } catch (err) {
    console.error(err);
    httpErrors.send(res, err);
  }
});


// v5.3 — résumé en lecture seule, extraction OPF/EPUB à la demande et cache SQLite.
db.exec(`CREATE TABLE IF NOT EXISTS charly_book_summaries (
 book_id TEXT PRIMARY KEY, source TEXT NOT NULL DEFAULT '', stamp TEXT NOT NULL DEFAULT '',
 summary TEXT NOT NULL DEFAULT '', updated_at TEXT DEFAULT CURRENT_TIMESTAMP
)`);
app.get('/api/books/:id/summary',(req,res)=>{
 try {
  const book=db.prepare('SELECT id,folder_path,files,category,type,bd_style,book_style,hidden FROM books WHERE id=?').get(req.params.id);
  if(!book)return res.status(404).json({error:'Livre introuvable'});
  const profile=safe(req.query.profile);
  if(!activeProfiles().includes(profile))return res.status(403).json({error:'Profil inconnu'});
  if(!isVisibleToProfile(book,profile))return res.sendStatus(404);
  // (v9.1) Résumé trouvé sur Internet : gardé tel quel (la lecture locale ne l'écrase pas).
  const web=db.prepare("SELECT summary,source FROM charly_book_summaries WHERE book_id=? AND source LIKE 'internet:%' AND trim(summary)!=''").get(book.id);
  if(web)return res.json({summary:web.summary,available:true,source:web.source.slice(9)});
  const folder=book.folder_path;
  const candidates=[path.join(folder,'metadata.opf'),...parseJsonArray(book.files).filter(f=>String(f).toLowerCase().endsWith('.epub')).map(f=>path.isAbsolute(f)?f:path.join(folder,f))];
  let summary='',source='';
  for(const file of candidates){
   try {
    const {fd,stat}=media.openRegular(CALIBRE_ROOT,file);
    try {
    const stamp=`${stat.size}:${stat.mtimeMs}`;
    const cached=db.prepare('SELECT summary FROM charly_book_summaries WHERE book_id=? AND source=? AND stamp=?').get(book.id,file,stamp);
    if(cached){summary=cached.summary;source=file;}
    else {
     summary=require('./book-summary').summaryFromFile(fd,stat.size,path.extname(file)).trim();
     db.prepare(`INSERT INTO charly_book_summaries(book_id,source,stamp,summary) VALUES(?,?,?,?)
      ON CONFLICT(book_id) DO UPDATE SET source=excluded.source,stamp=excluded.stamp,summary=excluded.summary,updated_at=CURRENT_TIMESTAMP`).run(book.id,file,stamp,summary);
     source=file;
    }
    if(summary)break;
    } finally { fs.closeSync(fd); }
   } catch(e){ console.warn('Résumé non disponible',path.basename(file),e.message); }
  }
  res.json({summary,available:!!summary,source:source.toLowerCase().endsWith('.epub')?'EPUB':source?'Calibre OPF':null});
 }catch(e){res.status(500).json({error:'Lecture du résumé impossible'});}
});


// v7.2 : outils de qualité éditoriale (aucune modification sans confirmation).
// (v9.0.0-rc.3) Titres complets « Série - 02 - Sous-titre » : voir series-titles.js.
const { fullSeriesTitle: charlySeriesTitle } = require('./series-titles');
app.get('/api/admin/quality/missing-summaries',(req,res)=>{
 try{assertAdmin(safe(req.query.profile||''));
 const page=Math.max(0,Math.min(100000,Number(req.query.page)||0));const size=100;
 const books=db.prepare('SELECT id,title,author,series,series_index,folder_path FROM books WHERE hidden=0 ORDER BY title COLLATE NOCASE').all();
 const missing=[];let inspected=0;
 for(const b of books){
  const cached=db.prepare('SELECT summary FROM charly_book_summaries WHERE book_id=?').get(b.id);
  if(cached?.summary?.trim())continue;
  let hasOpf=false;
  try{const opf=path.join(b.folder_path,'metadata.opf');const stat=fs.statSync(opf);
   if(stat.size<4000000){const xml=fs.readFileSync(opf,'utf8');hasOpf=/<(?:dc:)?description\b[^>]*>\s*(?!<\/(?:dc:)?description>)[\s\S]+?<\/(?:dc:)?description>/i.test(xml)&&!/<(?:dc:)?description\b[^>]*>\s*<\/(?:dc:)?description>/i.test(xml);}
  }catch(e){}
  inspected++;
  if(!hasOpf)missing.push({id:b.id,title:b.title,author:b.author,series:b.series,series_index:b.series_index});
 }
 res.json({ok:true,total:missing.length,inspected,page,pageSize:size,items:missing.slice(page*size,(page+1)*size),note:'Livres sans résumé détecté dans le cache ou metadata.opf. Un résumé présent uniquement dans un EPUB peut ne pas être détecté.'});
 }catch(e){httpErrors.send(res, e);}
});
// Aperçu regroupé par série : toute la bibliothèque, sans plafond (l'ancien plafond de 500 livres
// laissait croire que l'outil ne faisait rien). L'application est enregistrée dans le journal de la
// Gestion et s'annule de là, comme une modification groupée.
function charlySeriesTitlePlan(only) {
  const rows=db.prepare("SELECT id,title,series,series_index FROM books WHERE hidden=0 AND trim(series)!='' AND trim(series_index)!='' ORDER BY series COLLATE NOCASE,CAST(REPLACE(series_index,',','.') AS REAL)").all();
  return rows.filter(b=>!only||only.has(b.series)).map(b=>({...b,proposed:charlySeriesTitle(b)})).filter(b=>b.proposed&&b.proposed!==b.title);
}
app.get('/api/admin/quality/series-titles',(req,res)=>{
 try{assertAdmin(safe(req.query.profile||''));
 const groups=new Map();
 for(const b of charlySeriesTitlePlan()){let g=groups.get(b.series);if(!g)groups.set(b.series,g={series:b.series,count:0,examples:[]});g.count++;if(g.examples.length<2)g.examples.push({from:b.title,to:b.proposed});}
 const list=[...groups.values()];
 res.json({ok:true,total:list.reduce((n,g)=>n+g.count,0),series:list});
 }catch(e){httpErrors.send(res, e);}
});
app.post('/api/admin/quality/series-titles/apply',(req,res)=>{
 try{const profile=safe(req.body.profile||'');assertAdmin(profile);const names=req.body.series;
 if(!Array.isArray(names)||!names.length||names.length>20000||names.some(n=>typeof n!=='string'))return res.status(400).json({error:'Sélection de séries invalide'});
 const plan=charlySeriesTitlePlan(new Set(names));
 const batchId=require('crypto').randomUUID();
 const label=`Titres de séries uniformisés : ${plan.length} livre${plan.length>1?'s':''}, ${new Set(plan.map(b=>b.series)).size} série(s)`;
 const update=db.prepare('UPDATE books SET title=?,updated_at=CURRENT_TIMESTAMP WHERE id=? AND title=?');
 const log=db.prepare('INSERT INTO charly_admin_journal(batch_id,profile,label,book_id,field,old_value,new_value) VALUES(?,?,?,?,?,?,?)');
 const changed=db.transaction(()=>{let count=0;for(const b of plan){if(update.run(b.proposed,b.id,b.title).changes){log.run(batchId,profile,label,b.id,'title',b.title,b.proposed);rebuildBookSearchKey(b.id);count++;}}return count;})();
 res.json({ok:true,changed,batchId:changed?batchId:null,label});
 }catch(e){httpErrors.send(res, e);}
});

// Kindle USB (stockage de masse) : transfert direct MOBI, sans Calibre lancé.
const KINDLE_MOUNT_PREFIXES = CONFIG.kindleMountPrefixes;
const kindle = require('./kindle');
function kindleMounts() {
  try { return kindle.detect(KINDLE_MOUNT_PREFIXES); }
  catch (e) { console.error('Kindle detection:', e.code || e.message); return []; }
}
function kindleDevice() { return kindleMounts()[0] || null; }
function kindleBookSource(book) {
  const mobi=parseJsonArray(book.files).find(f=>typeof f==='string' && path.basename(f)===f && /\.mobi$/i.test(f));
  return mobi ? media.confined(CALIBRE_ROOT,path.join(book.folder_path,mobi)) : null;
}
// Inventaire en lecture seule (kindle.js) : jamais les .sdr, ni les fichiers système.
const kindleNormalize = kindle.normalize;
const kindleInventory = device => kindle.inventory(device, { confined: media.confined });
app.get('/api/kindle/books', (req,res)=>{
  const profile=safe(req.query.profile || '');
  if(!accountFor(profile)) return res.status(403).json({error:'Profil inconnu'});
  const device=kindleDevice();
  if(!device) return res.json({connected:false,items:[],count:0});
  try {
    const books=db.prepare('SELECT * FROM books WHERE hidden=0').all().filter(visibilityFor(profile));
    const byFile=new Map(),byTitle=new Map();
    for(const b of books) {
      for(const f of parseJsonArray(b.files)) {
        const k=kindleNormalize(f);
        if(k && !byFile.has(k)) byFile.set(k,b);
      }
      const k=kindleNormalize(b.title);
      if(k) {if(!byTitle.has(k))byTitle.set(k,[]);byTitle.get(k).push(b);}
    }
    const items=kindleInventory(device).map(f=>{
      const k=kindleNormalize(f.name);
      let b=byFile.get(k),match=b?'fichier identique':null;
      if(!b) {
        const candidates=byTitle.get(k)||[];
        if(candidates.length===1) {b=candidates[0];match='titre identique';}
      }
      return {...f,bookId:b?.id||null,libraryTitle:b?.title||null,libraryAuthor:b?.author||null,match};
    }).filter(item=>item.bookId).sort((a,b)=>a.title.localeCompare(b.title,'fr'));
    res.json({connected:true,name:device.name,count:items.length,matched:items.filter(x=>x.bookId).length,items});
  } catch(e) {console.error('Inventaire Kindle',e);res.status(500).json({error:'Lecture du Kindle impossible'});}
});
app.get('/api/kindle/status', (req, res) => {
  const device = kindleDevice();
  if (!device) return res.json({connected:false, message:'Aucun Kindle USB monté'});
  try {
    const stat = fs.statfsSync(device.destination);
    res.json({connected:true, name:device.name, freeBytes:stat.bavail * stat.bsize, writable: !device.readOnly && (()=>{try{fs.accessSync(device.destination,fs.constants.W_OK);return true;}catch{return false;}})()});
  } catch(e) {console.error('État Kindle', e.code || e.message);res.status(500).json({connected:false,error:'Lecture de la liseuse impossible'});}
});
app.post('/api/kindle/send', (req,res) => {
  const profile = safe(req.body?.profile || '');
  const ids = Array.isArray(req.body?.bookIds) ? req.body.bookIds : [req.body?.bookId];
  if (!accountFor(profile)) return res.status(403).json({error:'Profil inconnu'});
  if (ids.length < 1 || ids.length > 100 || ids.some(id => typeof id !== 'string' || id.length > 300)) return res.status(400).json({error:'Sélection invalide (100 livres maximum)'});
  const books=[...new Set(ids)].map(id=>db.prepare('SELECT * FROM books WHERE id=?').get(id));
  if (books.some(book=>!isVisibleToProfile(book,profile))) return res.sendStatus(404);
  const device = kindleDevice();
  if (!device) return res.status(409).json({error:'Aucun Kindle USB monté'});
  if (device.readOnly) return res.status(409).json({error:'Liseuse montée en lecture seule'});
  const results=[];
  for (const book of books) {
    const id=book.id;
    try {
      const source=kindleBookSource(book);
      if (!source) {results.push({id,status:'unsupported',message:'Pas de fichier MOBI pour ce livre'});continue;}
      const name=kindle.fatName(path.basename(source));
      const author=kindle.fatName(sanitizeName(book.author || 'Auteur inconnu').slice(0,100),'Auteur inconnu');
      const size=fs.statSync(source).size;
      const space=fs.statfsSync(media.confined(device.mount,device.destination));
      if (space.bavail * space.bsize < size + 1048576) throw Error('Espace libre insuffisant');
      const bytes=media.copyExclusive(CALIBRE_ROOT,source,device.mount,['documents',author],name);
      results.push({id,status:'sent',file:name,bytes});
    } catch(e) {if(e.code!=='EEXIST')console.error('Envoi Kindle',e.code||e.message);results.push({id,status:e.code==='EEXIST'?'exists':'error',message:kindle.errorMessage(e)});}
  }
  res.json({ok:true,results});
});

// Index global des séries/auteurs : indépendant de la pagination du catalogue.
app.get('/api/discovery', (req, res) => {
  try {
    const profile = safe(req.query.profile);
    const mode = safe(req.query.mode || 'series');
    if (!['series','authors'].includes(mode)) return res.status(400).json({error:'Mode invalide'});
    const type = safe(req.query.type || '');
    if (type && !['livre','bd'].includes(type)) return res.status(400).json({error:'Type invalide'});
    const column = mode === 'series' ? 'b.series' : 'b.author';
    const where = ['b.hidden=0',`trim(coalesce(${column},'')) != ''`];
    const params={profile};
    addBookVisibility(where,params,profile);
    if (type) {where.push('b.type=@type');params.type=type;}
    const rows=db.prepare(`SELECT ${column} AS name, COUNT(*) AS count,
      SUM(CASE WHEN coalesce(r.read,0)=0 THEN 1 ELSE 0 END) AS unread
      FROM books b LEFT JOIN charly_reading_stars r ON r.book_id=b.id AND r.profile=@profile
      WHERE ${where.join(' AND ')} GROUP BY ${column}
      ORDER BY ${column} COLLATE NOCASE ASC LIMIT 5000`).all(params);
    res.json({items:rows});
  }catch(e){httpErrors.send(res, e);}
});

app.get("/api/books", (req, res) => {
  const q = normalize(req.query.q || "");
  const type = cleanType(req.query.type || "");
  const rawType = safe(req.query.type || "");
  const category = cleanCategory(req.query.category || "");
  const rawCategory = safe(req.query.category || "");
  const bdStyle = cleanBdStyle(req.query.bdStyle || "");
  const rawBdStyle = safe(req.query.bdStyle || "");
  const profile = safe(req.query.profile);
  const readFilter = safe(req.query.readFilter || "");
  const duplicateFilter = req.query.duplicates === "1";
  const fileFormat = safe(req.query.fileFormat || "").toLowerCase();
  const showHidden = req.query.showHidden === "1" && isAdminProfile(profile);
  let sort = safe(req.query.sort || "title");
  if (rawType === "bd" && sort === "title") sort = "series";
  const limit = Math.max(1,Math.min(parseInt(req.query.limit,10)||250,1000));
  const offset = Math.max(parseInt(req.query.offset,10)||0,0);

  const where = [];
  const params = { profile, limit, offset };

  if (!showHidden) where.push("b.hidden = 0");
  addBookVisibility(where,params,profile);
  const visibilityRestricted=profileVisibility(profile).child;

  if (q) {
    where.push("b.search_key LIKE @q");
    params.q = `%${q}%`;
  }
  if (rawType) {
    where.push("b.type = @type");
    params.type = type;
  }
  if (rawCategory) {
    where.push("b.category = @category");
    params.category = category;
  }
  const theme = safe(req.query.theme || "").trim();
  if (theme && hasThemes()) { where.push("EXISTS (SELECT 1 FROM charly_book_themes t WHERE t.book_id=b.id AND t.theme=@theme)"); params.theme = theme; }
  if (rawBdStyle && !rawType && genresApplied()) {
    // (v9.1) genre unique : la même valeur pour les livres et les BD.
    where.push("(CASE WHEN b.type='bd' THEN b.bd_style ELSE b.book_style END) = @genre");
    params.genre = rawBdStyle;
  } else if (rawBdStyle) {

    if (rawType === "livre") {
      where.push("b.book_style = @bookStyle");
      params.bookStyle = rawBdStyle;
    } else {
      where.push("b.bd_style = @bdStyle");
      params.bdStyle = bdStyle;
    }

  }
  if (['epub','mobi','pdf'].includes(fileFormat)) {
    where.push("EXISTS (SELECT 1 FROM json_each(b.formats) f WHERE lower(f.value)=@fileFormat)");
    params.fileFormat=fileFormat;
  } else if(fileFormat==='autres') {
    where.push("EXISTS (SELECT 1 FROM json_each(b.formats) f WHERE lower(f.value) NOT IN ('epub','mobi','pdf'))");
  }
  if (readFilter === "read") where.push("COALESCE(r.read, 0) = 1");
  if (readFilter === "unread") where.push("COALESCE(r.read, 0) = 0");
  if (readFilter === "wish") where.push("r.status = 'envie'");
  if (readFilter === "reading") where.push("r.status = 'en_cours'");
  if (readFilter === "loved") where.push("r.appreciation = 'adore'");
  if (!visibilityRestricted && !duplicateFilter) {
    // ISBN identique = une seule fiche visible, sans supprimer les fichiers ni les notes.
    // Privilégier une fiche ayant une couverture valide et un identifiant Calibre.
    where.push(`(COALESCE(b.isbn,'') = '' OR b.id = (
      SELECT d.id FROM books d
      WHERE d.isbn = b.isbn AND d.hidden = 0
      ORDER BY CASE WHEN COALESCE(d.cover_path,'') != '' THEN 0 ELSE 1 END,
               CASE WHEN d.calibre_id IS NOT NULL THEN 0 ELSE 1 END, d.id
      LIMIT 1))`);
  }
  if (duplicateFilter && !visibilityRestricted) {
    where.push(`EXISTS (
      SELECT 1 FROM books d
      WHERE d.id != b.id AND d.hidden=0
        AND ((COALESCE(b.isbn,'') != '' AND d.isbn=b.isbn) OR (COALESCE(b.isbn,'') = '' AND d.type = b.type
        AND lower(trim(d.title)) = lower(trim(b.title))
        AND lower(trim(d.author)) = lower(trim(b.author))
        AND lower(trim(d.series)) = lower(trim(b.series))
        AND lower(trim(d.series_index)) = lower(trim(b.series_index))))
    )`);
  }

  const orderMap = {
    title: "b.title COLLATE NOCASE ASC",
    category: "b.category COLLATE NOCASE ASC, b.title COLLATE NOCASE ASC",
    type: "b.type COLLATE NOCASE ASC, b.title COLLATE NOCASE ASC",
    author: "b.author COLLATE NOCASE ASC, b.title COLLATE NOCASE ASC",
    series: "b.series COLLATE NOCASE ASC, CASE WHEN b.series_index IS NULL OR b.series_index = '' THEN 999999 ELSE CAST(REPLACE(b.series_index, ',', '.') AS REAL) END ASC, b.title COLLATE NOCASE ASC",
    rating: "COALESCE(r.rating, 0) DESC, b.title COLLATE NOCASE ASC",
    added_desc: "CASE WHEN b.added_at IS NULL OR b.added_at = '' THEN 1 ELSE 0 END ASC, b.added_at DESC, b.title COLLATE NOCASE ASC",
    added_asc: "CASE WHEN b.added_at IS NULL OR b.added_at = '' THEN 1 ELSE 0 END ASC, b.added_at ASC, b.title COLLATE NOCASE ASC"
  };
  // Object.hasOwn : « constructor » ou « __proto__ » ne doivent pas atteindre le SQL (audit RC 1).
  const orderBy = Object.hasOwn(orderMap, sort) ? orderMap[sort] : "b.title COLLATE NOCASE ASC";

  const whereSql = where.length ? `WHERE ${where.join(" AND ")}` : "";

  // Every series stays contiguous, and its volumes stay ascending for ALL sort modes,
  // including across pagination boundaries. The series position is its first item in the requested sort.
  const rows = db.prepare(`
WITH ranked AS (
 SELECT b.id,b.title,b.author,b.series,b.series_index,b.type,b.category,b.bd_style,b.book_style,
 b.formats,b.files,b.cover_path,b.folder_path,b.hidden,b.added_at,
 COALESCE(r.read,0) AS read,COALESCE(r.rating,0) AS rating,
 r.status AS reading_status,r.appreciation,r.finished_at AS reading_finished_at,
 ROW_NUMBER() OVER (ORDER BY ${orderBy},b.id) AS requested_position
 FROM books b LEFT JOIN charly_reading_stars r ON r.book_id=b.id AND r.profile=@profile
 ${whereSql}
), grouped AS (
 SELECT *, MIN(requested_position) OVER (
 PARTITION BY CASE WHEN trim(COALESCE(series,''))!='' THEN 'series:'||lower(trim(series)) ELSE 'book:'||id END
 ) AS group_position FROM ranked
)
SELECT id,title,author,series,series_index,type,category,bd_style,book_style,formats,files,
 cover_path,folder_path,hidden,added_at,read,rating,reading_status,appreciation,reading_finished_at FROM grouped
ORDER BY group_position,
 CASE WHEN trim(COALESCE(series,''))!='' THEN CASE WHEN trim(COALESCE(series_index,''))='' THEN 1 ELSE 0 END ELSE 0 END,
 CASE WHEN trim(COALESCE(series,''))!='' THEN CAST(REPLACE(series_index,',','.') AS REAL) END ASC,
 requested_position ASC
LIMIT @limit OFFSET @offset
  `).all(params);

  const total = db.prepare(`
    SELECT COUNT(*) AS c
    FROM books b
    LEFT JOIN charly_reading_stars r ON r.book_id = b.id AND r.profile = @profile
    ${whereSql}
  `).get(params).c;

  res.json({
    total,
    items: rows.map(row => ({
      id: row.id,
      title: row.title,
      author: row.author,
      series: row.series,
      series_index: row.series_index,
      type: row.type,
      category: row.category,
      bd_style: row.bd_style || "autre",
      book_style: row.book_style || "",
      formats: parseJsonArray(row.formats),
      hasCover: Boolean(row.cover_path),
      hidden: row.hidden,
      added_at: row.added_at,
      read: row.read,
      rating: row.rating,
      reading: { status: row.reading_status || null, appreciation: row.appreciation || null, finishedAt: row.reading_finished_at || null },
      coverUrl: row.cover_path ? `/cover/${encodeURIComponent(row.id)}` : ""
    }))
  });
});




app.post("/api/export", (req, res) => {
  try {
    const profile = safe(req.body.profile || "");
    const ids = Array.isArray(req.body.bookIds) ? req.body.bookIds.map(safe).filter(Boolean) : [];

    if (!activeProfiles().includes(profile)) {
      res.status(400).json({ ok: false, error: "Profil invalide" });
      return;
    }

    if (!ids.length || ids.length>100) return res.sendStatus(400);
    const getBook=db.prepare('SELECT * FROM books WHERE id=?');
    const books=[...new Set(ids)].map(id=>getBook.get(id));
    if (books.some(book=>!isVisibleToProfile(book,profile))) return res.sendStatus(404);
    ensureDir(EXPORT_ROOT);
    let copiedCount=0, skippedCount=0;
    const exported=[];
    for (const book of books) {
      const result = copyExportableFiles(book, EXPORT_ROOT);
      copiedCount += result.copied.length;
      skippedCount += result.skipped.length;

      if (result.copied.length) {
        exported.push({ id: book.id, title: book.title, author: book.author, files: result.copied });
      }
    }

    res.json({ ok: true, copiedCount, skippedCount, exported });
  } catch (err) {
    httpErrors.send(res, err);
  }
});

app.get("/api/profile-settings", (req, res) => {
  const profile = req.actor.legacy_key;
  const row = db.prepare('SELECT * FROM profile_settings WHERE profile=?').get(profile);
  res.json({profiles:[{profile,preferredCategory:row?.preferred_category || '',
    preferredBdStyle:row?.preferred_bd_style || '',recommendedSeries:parseJsonArray(row?.recommended_series)}]});
});

app.post("/api/profile-settings", (req, res) => {
  try {
    const targetProfile = req.actor.legacy_key;
    if (req.body.targetProfile !== undefined && req.body.targetProfile !== targetProfile) return res.sendStatus(403);
    const preferredCategory = req.body.preferredCategory ? cleanCategory(req.body.preferredCategory) : "";
    const preferredBdStyle = req.body.preferredBdStyle ? cleanBdStyle(req.body.preferredBdStyle) : "";
    let recommendedSeries = Array.isArray(req.body.recommendedSeries) ? req.body.recommendedSeries : [];
    recommendedSeries = [...new Set(recommendedSeries.map(s => safe(s).trim()).filter(Boolean))].slice(0, 30);

    db.prepare(`
      INSERT INTO profile_settings (profile, preferred_category, preferred_bd_style, recommended_series, updated_at)
      VALUES (?, ?, ?, ?, CURRENT_TIMESTAMP)
      ON CONFLICT(profile) DO UPDATE SET
        preferred_category = excluded.preferred_category,
        preferred_bd_style = excluded.preferred_bd_style,
        recommended_series = excluded.recommended_series,
        updated_at = CURRENT_TIMESTAMP
    `).run(targetProfile, preferredCategory, preferredBdStyle, JSON.stringify(recommendedSeries));

    res.json({ ok: true });
  } catch (err) {
    httpErrors.send(res, err);
  }
});


// (v9.1) Âge conseillé : aperçu puis application du passage des catégories à une échelle d'âges
// (age-levels.js). L'ancien état est gardé dans charly_meta : l'application s'annule.
const ageLevels = require('./age-levels');
const AGE_META = 'age_levels_v91', AGE_BEFORE = 'age_levels_v91_before';
function ageApplied() { return !!db.prepare('SELECT 1 FROM charly_meta WHERE key=?').get(AGE_META); }
function childVisibleCount(categories, styles) {
  return db.prepare(`SELECT COUNT(*) n FROM books b WHERE b.hidden=0
    AND EXISTS(SELECT 1 FROM json_each(@c) WHERE value=b.category)
    AND EXISTS(SELECT 1 FROM json_each(@s) WHERE value=CASE WHEN b.type='bd' THEN b.bd_style ELSE b.book_style END)`)
    .get({ c: JSON.stringify(categories), s: JSON.stringify(styles) }).n;
}
function agePlan() {
  const order = ageLevels.ordered(getCategories());
  const counts = Object.fromEntries(db.prepare('SELECT category, COUNT(*) n FROM books WHERE hidden=0 GROUP BY category').all().map(r => [r.category, r.n]));
  const children = activeProfiles().filter(isChildProfile).map(profile => {
    const row = db.prepare('SELECT birth_date,categories,styles FROM charly_profiles WHERE name=?').get(profile) || {};
    const before = parseJsonArray(row.categories), styles = parseJsonArray(row.styles), after = ageLevels.expand(before, order);
    let group = null; try { group = row.birth_date ? ageGroup(row.birth_date) : null; } catch {}
    return { profile, level: ageLevels.levelOf(before, order), suggested: group ? ageLevels.SUGGEST[group] : null,
      before: { categories: before, visible: childVisibleCount(before, styles) },
      after: { categories: after, visible: childVisibleCount(after, styles) }, stylesCount: styles.length };
  });
  return { applied: ageApplied(), levels: order.map(name => ({ name, label: ageLevels.label(name), hint: ageLevels.HINTS[name] || '', known: ageLevels.CANONICAL.includes(name), count: counts[name] || 0 })), children };
}
app.get("/api/admin/age-levels", (req, res) => {
  try { assertAdmin(safe(req.query.profile || "")); res.json({ ok: true, ...agePlan() }); }
  catch (e) { httpErrors.send(res, e); }
});
app.post("/api/admin/age-levels/apply", (req, res) => {
  try {
    assertAdmin(safe(req.body.profile || ""));
    if (ageApplied()) return res.status(409).json({ error: "Le classement par âge est déjà appliqué." });
    const plan = agePlan();
    const before = { order: db.prepare('SELECT name,sort_order FROM categories').all(),
      profiles: db.prepare('SELECT name,categories FROM charly_profiles').all() };
    db.transaction(() => {
      const setOrder = db.prepare('UPDATE categories SET sort_order=? WHERE name=?');
      plan.levels.forEach((l, i) => setOrder.run(i, l.name));
      const setCats = db.prepare('UPDATE charly_profiles SET categories=? WHERE name=?');
      for (const c of plan.children) setCats.run(JSON.stringify(c.after.categories), c.profile);
      db.prepare('INSERT INTO charly_meta(key,value) VALUES(?,?)').run(AGE_BEFORE, JSON.stringify(before));
      db.prepare('INSERT INTO charly_meta(key,value) VALUES(?,?)').run(AGE_META, new Date().toISOString());
    })();
    res.json({ ok: true, ...agePlan() });
  } catch (e) { httpErrors.send(res, e); }
});
app.post("/api/admin/age-levels/undo", (req, res) => {
  try {
    assertAdmin(safe(req.body.profile || ""));
    const saved = db.prepare('SELECT value FROM charly_meta WHERE key=?').get(AGE_BEFORE);
    if (!ageApplied() || !saved) return res.status(409).json({ error: "Rien à annuler." });
    const before = JSON.parse(saved.value);
    db.transaction(() => {
      const setOrder = db.prepare('UPDATE categories SET sort_order=? WHERE name=?');
      for (const r of before.order) setOrder.run(r.sort_order, r.name);
      const setCats = db.prepare('UPDATE charly_profiles SET categories=? WHERE name=?');
      for (const r of before.profiles) setCats.run(r.categories, r.name);
      db.prepare('DELETE FROM charly_meta WHERE key IN (?,?)').run(AGE_META, AGE_BEFORE);
    })();
    res.json({ ok: true, ...agePlan() });
  } catch (e) { httpErrors.send(res, e); }
});

// (v9.1) Genre unique et thèmes : aperçu, application, annulation (genres.js).
const genres = require('./genres');
const GENRE_META = 'genres_v91', GENRE_BEFORE = 'genres_v91_before';
// La table des thèmes n'est créée qu'à l'application : une base qui n'a jamais appliqué le genre unique
// garde exactement le schéma connu des outils de migration (migrations/schema-signatures.json).
function ensureThemes() {
  db.exec('CREATE TABLE IF NOT EXISTS charly_book_themes(book_id TEXT NOT NULL, theme TEXT NOT NULL, PRIMARY KEY(book_id, theme))');
  db.exec('CREATE INDEX IF NOT EXISTS idx_charly_book_themes ON charly_book_themes(theme)');
}
function hasThemes() { return !!db.prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name='charly_book_themes'").get(); }
function themesFor(profile) {
  if (!hasThemes()) return [];
  const can = visibilityFor(profile);
  const counts = new Map();
  for (const r of db.prepare('SELECT t.theme, b.* FROM charly_book_themes t JOIN books b ON b.id=t.book_id WHERE b.hidden=0').all())
    if (can(r)) counts.set(r.theme, (counts.get(r.theme) || 0) + 1);
  return [...counts].sort((a, b) => b[1] - a[1]).map(([theme, n]) => ({ theme, n }));
}
function themesOf(bookId) { return hasThemes() ? db.prepare('SELECT theme FROM charly_book_themes WHERE book_id=? ORDER BY theme').all(bookId).map(r => r.theme) : []; }
function genresApplied() { return !!db.prepare('SELECT 1 FROM charly_meta WHERE key=?').get(GENRE_META); }
if (genresApplied()) BD_STYLES.splice(0, BD_STYLES.length, ...genres.GENRES, 'autre');
const oldStyle = b => (b.type === 'bd' ? b.bd_style : b.book_style) || '';
function genrePlan(overrides = {}) {
  const books = db.prepare('SELECT id,type,category,book_style,bd_style FROM books WHERE hidden=0').all();
  const rows = new Map();
  for (const b of books) {
    const v = oldStyle(b);
    if (!rows.has(v)) rows.set(v, { old: v, livres: 0, bd: 0, ...genres.propose(v) });
    rows.get(v)[b.type === 'bd' ? 'bd' : 'livres']++;
  }
  for (const [k, o] of Object.entries(overrides)) if (rows.has(k)) Object.assign(rows.get(k), o);
  const mapping = Object.fromEntries([...rows.values()].map(r => [r.old, { genre: r.genre, theme: r.theme }]));
  const children = activeProfiles().filter(isChildProfile).map(profile => {
    const row = db.prepare('SELECT categories,styles FROM charly_profiles WHERE name=?').get(profile) || {};
    const cats = parseJsonArray(row.categories), styles = parseJsonArray(row.styles);
    const after = genres.mapAllowed(styles, mapping);
    // Visibles après : catégorie autorisée et genre (nouveau) autorisé.
    const visibleAfter = books.filter(b => { const m = mapping[oldStyle(b)]; const g = m ? (m.genre || (b.type === 'bd' ? 'autre' : '')) : oldStyle(b); return after.includes(g); })
      .filter(b => cats.includes(b.category)).length;
    return { profile, before: { styles, visible: childVisibleCount(cats, styles) }, after: { styles: after, visible: visibleAfter } };
  });
  const list = [...rows.values()].sort((a, b) => (b.livres + b.bd) - (a.livres + a.bd));
  return { applied: genresApplied(), genres: genres.GENRES.map(g => ({ key: g, label: genres.label(g) })), rows: list, mapping, children,
    themes: hasThemes() ? db.prepare('SELECT theme, COUNT(*) n FROM charly_book_themes GROUP BY theme ORDER BY n DESC').all() : [] };
}
function validOverrides(input) {
  const out = {};
  if (!input || typeof input !== 'object' || Array.isArray(input)) return out;
  for (const [k, v] of Object.entries(input)) {
    if (!v || typeof v !== 'object') continue;
    const genre = String(v.genre ?? '');
    if (genre && !genres.GENRES.includes(genre)) throw Object.assign(new Error('Genre inconnu : ' + genre), { status: 400 });
    out[safe(k)] = { genre, theme: genres.cleanTheme(v.theme) };
  }
  return out;
}
app.get("/api/books/:id/themes", (req, res) => {
  const b = db.prepare('SELECT * FROM books WHERE id=?').get(req.params.id);
  if (!b || !isVisibleToProfile(b, req.actor.legacy_key)) return res.sendStatus(404);
  res.json({ ok: true, themes: themesOf(b.id) });
});
app.post("/api/admin/books/:id/themes", (req, res) => {
  try {
    assertAdmin(safe(req.body.profile || ""));
    const b = db.prepare('SELECT id FROM books WHERE id=?').get(req.params.id);
    if (!b) return res.status(404).json({ error: "Livre introuvable" });
    const list = Array.isArray(req.body.themes) ? req.body.themes : null;
    if (!list || list.length > 20) return res.status(400).json({ error: "Thèmes invalides (20 au plus)" });
    const seen = new Set(), themes = list.map(genres.cleanTheme).filter(t => t && !seen.has(t.toLowerCase()) && seen.add(t.toLowerCase()));
    ensureThemes();
    db.transaction(() => {
      db.prepare('DELETE FROM charly_book_themes WHERE book_id=?').run(b.id);
      const add = db.prepare('INSERT INTO charly_book_themes(book_id,theme) VALUES(?,?)');
      for (const t of themes) add.run(b.id, t);
    })();
    rebuildBookSearchKey(b.id);
    res.json({ ok: true, themes: themesOf(b.id) });
  } catch (e) { httpErrors.send(res, e); }
});

app.get("/api/admin/genres", (req, res) => {
  try { assertAdmin(safe(req.query.profile || "")); res.json({ ok: true, ...genrePlan() }); }
  catch (e) { httpErrors.send(res, e); }
});
app.post("/api/admin/genres/preview", (req, res) => {
  try { assertAdmin(safe(req.body.profile || "")); res.json({ ok: true, ...genrePlan(validOverrides(req.body.mapping)) }); }
  catch (e) { httpErrors.send(res, e); }
});
app.post("/api/admin/genres/apply", async (req, res) => {
  try {
    assertAdmin(safe(req.body.profile || ""));
    if (genresApplied()) return res.status(409).json({ error: "Le genre unique est déjà appliqué." });
    // Sauvegarde vérifiée avant de toucher aux genres de tous les livres (gardée par la rotation : étiquette distincte).
    const backup = await require("./backup").createBackup({ dataDir: DATA_DIR, backupDir: CONFIG.backupDir, label: "avant-mise-a-jour", port: PORT });
    const plan = genrePlan(validOverrides(req.body.mapping));
    const all = db.prepare('SELECT id,type,book_style,bd_style FROM books').all();
    const before = { books: all, profiles: db.prepare('SELECT name,styles FROM charly_profiles').all(), themes: [], mapping: plan.mapping };
    ensureThemes();
    db.transaction(() => {
      const setLivre = db.prepare('UPDATE books SET book_style=? WHERE id=?'), setBd = db.prepare('UPDATE books SET bd_style=? WHERE id=?');
      const addTheme = db.prepare('INSERT OR IGNORE INTO charly_book_themes(book_id,theme) VALUES(?,?)');
      for (const b of all) {
        const m = plan.mapping[oldStyle(b)] || genres.propose(oldStyle(b));
        if (b.type === 'bd') setBd.run(m.genre || 'autre', b.id); else setLivre.run(m.genre || '', b.id);
        if (m.theme && addTheme.run(b.id, m.theme).changes) before.themes.push([b.id, m.theme]);
      }
      const setStyles = db.prepare('UPDATE charly_profiles SET styles=? WHERE name=?');
      for (const c of plan.children) setStyles.run(JSON.stringify(c.after.styles), c.profile);
      db.prepare('INSERT INTO charly_meta(key,value) VALUES(?,?)').run(GENRE_BEFORE, JSON.stringify(before));
      db.prepare('INSERT INTO charly_meta(key,value) VALUES(?,?)').run(GENRE_META, new Date().toISOString());
    })();
    BD_STYLES.splice(0, BD_STYLES.length, ...genres.GENRES, 'autre');
    db.transaction(() => { for (const b of all) rebuildBookSearchKey(b.id); })();
    res.json({ ok: true, backup: require('path').basename(backup.path), ...genrePlan() });
  } catch (e) { httpErrors.send(res, e); }
});
app.post("/api/admin/genres/undo", (req, res) => {
  try {
    assertAdmin(safe(req.body.profile || ""));
    const saved = db.prepare('SELECT value FROM charly_meta WHERE key=?').get(GENRE_BEFORE);
    if (!genresApplied() || !saved) return res.status(409).json({ error: "Rien à annuler." });
    if (avoidApplied()) return res.status(409).json({ error: "Annulez d'abord « À éviter » (section 4)." });
    const before = JSON.parse(saved.value);
    db.transaction(() => {
      const set = db.prepare('UPDATE books SET book_style=?, bd_style=? WHERE id=?');
      for (const b of before.books) set.run(b.book_style, b.bd_style, b.id);
      ensureThemes();
      const del = db.prepare('DELETE FROM charly_book_themes WHERE book_id=? AND theme=?');
      for (const [id, t] of before.themes) del.run(id, t);
      // Plus aucun thème : la table est retirée, la base revient au schéma 3 (lisible par la 9.0).
      if (!db.prepare('SELECT 1 FROM charly_book_themes LIMIT 1').get()) db.exec('DROP TABLE charly_book_themes');
      const setStyles = db.prepare('UPDATE charly_profiles SET styles=? WHERE name=?');
      for (const p of before.profiles) setStyles.run(p.styles, p.name);
      db.prepare('DELETE FROM charly_meta WHERE key IN (?,?)').run(GENRE_META, GENRE_BEFORE);
    })();
    BD_STYLES.splice(0, BD_STYLES.length, "humour", "aventure", "sorcellerie", "fantastique", "policier", "science fiction", "éducatif", "historique", "autre");
    db.transaction(() => { for (const b of before.books) rebuildBookSearchKey(b.id); })();
    res.json({ ok: true, ...genrePlan() });
  } catch (e) { httpErrors.send(res, e); }
});

// (v9.1) « À éviter » : aperçu, application, réglage par enfant, annulation. Prérequis : genre unique.
function avoidCount(categories, avoid) {
  const allowed = [...BD_STYLES, ''].filter(g => !avoid.genres.includes(g === 'autre' ? '' : g));
  const themeClause = avoid.themes.length && hasThemes() ? 'AND NOT EXISTS(SELECT 1 FROM charly_book_themes t WHERE t.book_id=b.id AND t.theme IN (SELECT value FROM json_each(@t)))' : '';
  return db.prepare(`SELECT COUNT(*) n FROM books b WHERE b.hidden=0 AND EXISTS(SELECT 1 FROM json_each(@c) WHERE value=b.category)
    AND EXISTS(SELECT 1 FROM json_each(@g) WHERE value=COALESCE(CASE WHEN b.type='bd' THEN b.bd_style ELSE b.book_style END,'')) ${themeClause}`)
    .get({ c: JSON.stringify(categories), g: JSON.stringify(allowed), ...(themeClause ? { t: JSON.stringify(avoid.themes) } : {}) }).n;
}
function cleanAvoid(v, themesKnown) {
  const g = Array.isArray(v?.genres) ? v.genres.map(String).filter(x => x === '' || genres.GENRES.includes(x)) : [];
  const t = Array.isArray(v?.themes) ? v.themes.map(genres.cleanTheme).filter(x => themesKnown.includes(x)) : [];
  return { genres: [...new Set(g)], themes: [...new Set(t)] };
}
function avoidPlan(overrides = {}) {
  if (!genresApplied()) return { ready: false, applied: false };
  const saved = JSON.parse(db.prepare('SELECT value FROM charly_meta WHERE key=?').get(GENRE_BEFORE)?.value || '{}');
  const mapping = saved.mapping || {};
  const themesKnown = hasThemes() ? db.prepare('SELECT DISTINCT theme FROM charly_book_themes ORDER BY theme').all().map(r => r.theme) : [];
  const applied = avoidApplied();
  const children = activeProfiles().filter(isChildProfile).map(profile => {
    const row = db.prepare('SELECT categories,styles FROM charly_profiles WHERE name=?').get(profile) || {};
    const cats = parseJsonArray(row.categories), allowedNow = parseJsonArray(row.styles);
    const original = parseJsonArray((saved.profiles || []).find(p => p.name === profile)?.styles);
    // Proposition : ce que le compte n'avait pas le droit de voir reste à éviter.
    const suggested = {
      genres: ['', ...genres.GENRES].filter(g => !allowedNow.includes(g)),
      themes: themesKnown.filter(t => Object.entries(mapping).some(([old, m]) => m.theme === t && !original.includes(old)))
    };
    const avoid = overrides[profile] ? cleanAvoid(overrides[profile], themesKnown) : applied ? avoidOf(profile) : suggested;
    return { profile, avoid, suggested, before: { visible: childVisibleCount(cats, allowedNow) }, after: { visible: avoidCount(cats, avoid) } };
  });
  return { ready: true, applied, genres: [{ key: '', label: 'Sans genre' }, ...genres.GENRES.map(g => ({ key: g, label: genres.label(g) }))], themes: themesKnown, children };
}
const avoidOverrides = body => (body && typeof body.children === 'object' && !Array.isArray(body.children)) ? body.children : {};
app.get("/api/admin/avoid", (req, res) => {
  try { assertAdmin(safe(req.query.profile || "")); res.json({ ok: true, ...avoidPlan() }); } catch (e) { httpErrors.send(res, e); }
});
app.post("/api/admin/avoid/preview", (req, res) => {
  try { assertAdmin(safe(req.body.profile || "")); res.json({ ok: true, ...avoidPlan(avoidOverrides(req.body)) }); } catch (e) { httpErrors.send(res, e); }
});
app.post("/api/admin/avoid/apply", (req, res) => {
  try {
    assertAdmin(safe(req.body.profile || ""));
    if (!genresApplied()) return res.status(409).json({ error: "Appliquez d'abord le genre unique." });
    if (avoidApplied()) return res.status(409).json({ error: "Déjà appliqué." });
    const plan = avoidPlan(avoidOverrides(req.body));
    db.transaction(() => {
      const put = db.prepare('INSERT INTO charly_meta(key,value) VALUES(?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value');
      for (const c of plan.children) put.run('avoid_v91:' + c.profile, JSON.stringify(c.avoid));
      put.run(AVOID_META, new Date().toISOString());
    })();
    res.json({ ok: true, ...avoidPlan() });
  } catch (e) { httpErrors.send(res, e); }
});
app.post("/api/admin/avoid/child", (req, res) => {
  try {
    assertAdmin(safe(req.body.profile || ""));
    if (!avoidApplied()) return res.status(409).json({ error: "« À éviter » n'est pas encore appliqué." });
    const child = safe(req.body.child || "");
    if (!isChildProfile(child)) return res.status(404).json({ error: "Compte enfant introuvable" });
    const themesKnown = hasThemes() ? db.prepare('SELECT DISTINCT theme FROM charly_book_themes').all().map(r => r.theme) : [];
    db.prepare('INSERT INTO charly_meta(key,value) VALUES(?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value').run('avoid_v91:' + child, JSON.stringify(cleanAvoid(req.body, themesKnown)));
    res.json({ ok: true, ...avoidPlan() });
  } catch (e) { httpErrors.send(res, e); }
});
app.post("/api/admin/avoid/undo", (req, res) => {
  try {
    assertAdmin(safe(req.body.profile || ""));
    if (!avoidApplied()) return res.status(409).json({ error: "Rien à annuler." });
    db.prepare("DELETE FROM charly_meta WHERE key=? OR key LIKE 'avoid_v91:%'").run(AVOID_META);
    res.json({ ok: true, ...avoidPlan() });
  } catch (e) { httpErrors.send(res, e); }
});

// (v9.1) Résumés manquants complétés depuis Internet (summaries.js) ; (9.2) élargi à l'ISBN et à
// l'auteur manquant (enrich.js) : « Compléter depuis Internet ». En tâche de fond, par lots, avec
// progression ; un lot s'annule en une fois (résumés retirés, ISBN et auteurs remis via le journal).
// Rien n'est envoyé si externalMetadata=false.
const enrich = require('./enrich');
const ENRICH_FIELDS = ['summary', 'isbn', 'author'];
const ENRICH_LABEL = 'Compléter depuis Internet';
let summaryAbort = null;   // interrompt les requêtes en cours quand l'administrateur arrête la recherche
const summaryJob = { running: false, total: 0, done: 0, found: 0, missing: 0, errors: 0, stopped: '', batchId: null, startedAt: null,
  fields: ['summary'], added: { summary: 0, isbn: 0, author: 0 }, changes: [], misses: [], note: '' };
function hasOpfSummary(b) {
  try {
    const opf = path.join(b.folder_path, 'metadata.opf'); const st = fs.statSync(opf);
    if (st.size < 4000000) { const xml = fs.readFileSync(opf, 'utf8'); if (/<(?:dc:)?description\b[^>]*>\s*[^<\s][\s\S]*?<\/(?:dc:)?description>/i.test(xml)) return true; }
  } catch {}
  return false;
}
// Livres visibles à qui il manque au moins un champ ; m = lettres des champs manquants (s, i, a).
function incompleteBooks() {
  const books = db.prepare("SELECT id,title,author,series,series_index,isbn,folder_path FROM books WHERE hidden=0 ORDER BY author COLLATE NOCASE,series COLLATE NOCASE,CAST(REPLACE(series_index,',','.') AS REAL),title COLLATE NOCASE").all();
  const cached = new Set(db.prepare("SELECT book_id FROM charly_book_summaries WHERE trim(summary)!=''").all().map(r => r.book_id));
  const out = [];
  for (const b of books) {
    const w = enrich.wantedFields(b, ENRICH_FIELDS, { hasSummary: cached.has(b.id) || hasOpfSummary(b) });
    const m = (w.summary ? 's' : '') + (w.isbn ? 'i' : '') + (w.author ? 'a' : '');
    if (m) out.push({ ...b, m });
  }
  return out;
}
async function internetStatus() {
  if (!externalNet.enabled()) return { enabled: false, reachable: false, message: require('./external-net').DISABLED_MESSAGE };
  try {
    const r = await externalNet.fetchJson('https://www.googleapis.com/books/v1/volumes?q=isbn:9782070612758&maxResults=1', { allowed: BOOK_SERVICES, timeout: 10000 });
    // 429/403 : quota des requêtes anonymes épuisé ; Open Library prend le relais.
    if (r.status === 429 || r.status === 403) return { enabled: true, reachable: true, google: false, note: 'Google Books refuse pour le moment les requêtes sans clé (quota épuisé) : Open Library sera utilisée.' };
    return r.status < 500 ? { enabled: true, reachable: true, google: true } : { enabled: true, reachable: false, message: `Google Books répond « erreur ${r.status} »` };
  }
  catch (e) { return { enabled: true, reachable: false, message: 'Internet ne répond pas : ' + e.message }; }
}
app.get("/api/admin/summaries", async (req, res) => {
  try {
    assertAdmin(safe(req.query.profile || ""));
    const books = incompleteBooks(), groups = new Map();
    const counts = { summary: 0, isbn: 0, author: 0 };
    for (const b of books) {
      if (b.m.includes('s')) counts.summary++; if (b.m.includes('i')) counts.isbn++; if (b.m.includes('a')) counts.author++;
      const a = enrich.authorMissing(b.author) ? '(auteur inconnu)' : b.author;
      if (!groups.has(a)) groups.set(a, []); groups.get(a).push({ id: b.id, title: b.title, m: b.m });
    }
    const lastBatch = db.prepare("SELECT stamp, COUNT(*) n FROM charly_book_summaries WHERE source LIKE 'internet:%' GROUP BY stamp ORDER BY MAX(updated_at) DESC LIMIT 1").get();
    res.json({ ok: true, internet: await internetStatus(), total: counts.summary, counts, incomplete: books.length,
      authors: [...groups].map(([author, list]) => ({ author, count: list.length, books: list })).sort((a, b) => b.count - a.count),
      job: summaryJob, lastBatch: lastBatch ? { batchId: lastBatch.stamp.replace(/^lot:/, ''), count: lastBatch.n } : null });
  } catch (e) { httpErrors.send(res, e); }
});
app.get("/api/admin/summaries/job", (req, res) => { try { assertAdmin(safe(req.query.profile || "")); res.json({ ok: true, job: summaryJob }); } catch (e) { httpErrors.send(res, e); } });
app.post("/api/admin/summaries/fill", (req, res) => {
  try {
    const profile = safe(req.body.profile || ""); assertAdmin(profile);
    if (!externalNet.enabled()) return res.status(503).json({ error: require('./external-net').DISABLED_MESSAGE });
    if (summaryJob.running) return res.status(409).json({ error: "Une recherche est déjà en cours." });
    const ids = Array.isArray(req.body.ids) ? [...new Set(req.body.ids.filter(x => typeof x === 'string'))] : [];
    if (!ids.length || ids.length > 500) return res.status(400).json({ error: "Choisissez de 1 à 500 livres." });
    const fields = req.body.fields === undefined ? ['summary'] : Array.isArray(req.body.fields) ? [...new Set(req.body.fields)] : null;
    if (!fields || !fields.length || fields.some(f => !ENRICH_FIELDS.includes(f))) return res.status(400).json({ error: "Champs à compléter invalides (résumé, ISBN, auteur)." });
    const get = db.prepare('SELECT id,title,author,series,series_index,isbn FROM books WHERE id=? AND hidden=0');
    const books = ids.map(id => get.get(id)).filter(Boolean);
    const batchId = require('crypto').randomUUID();
    Object.assign(summaryJob, { running: true, total: books.length, done: 0, found: 0, missing: 0, errors: 0, stopped: '', batchId, startedAt: new Date().toISOString(),
      fields, added: { summary: 0, isbn: 0, author: 0 }, changes: [], misses: [], note: '' });
    const sources = {};   // { googleOff } partagé par toute la recherche
    const save = db.prepare(`INSERT INTO charly_book_summaries(book_id,source,stamp,summary) VALUES(?,?,?,?)
      ON CONFLICT(book_id) DO UPDATE SET source=excluded.source,stamp=excluded.stamp,summary=excluded.summary,updated_at=CURRENT_TIMESTAMP`);
    const has = db.prepare("SELECT 1 FROM charly_book_summaries WHERE book_id=? AND trim(summary)!=''");
    const log = db.prepare("INSERT INTO charly_admin_journal(batch_id,profile,label,book_id,field,old_value,new_value) VALUES(?,?,?,?,?,?,?)");
    const label = `${ENRICH_LABEL} (${new Date().toLocaleDateString('fr-FR')})`;
    // Open Library est souvent lente (recherche : 5 à 15 s) : délai plus long que pour Google.
    summaryAbort = new AbortController();
    const signal = summaryAbort.signal;
    // Une nouvelle tentative après 3 s si Open Library est lente ou surchargée (délai, 5xx).
    const once = url => externalNet.fetchJson(url, { allowed: BOOK_SERVICES, timeout: url.includes('openlibrary.org') ? 25000 : 8000, signal });
    const fetchJson = async url => {
      try { const r = await once(url); if (r.status < 500 || !url.includes('openlibrary.org')) return r; }
      catch (e) { if (signal.aborted || !url.includes('openlibrary.org')) throw e; }
      await new Promise(res => setTimeout(res, 3000)); signal.throwIfAborted();
      return once(url);
    };
    const miss = (b, why) => { if (summaryJob.misses.length < 200) summaryJob.misses.push({ id: b.id, title: b.title, why: String(why).slice(0, 400) }); };
    const note = (b, field, value, source) => { summaryJob.added[field]++; if (summaryJob.changes.length < 500) summaryJob.changes.push({ id: b.id, title: b.title, field, value: field === 'summary' ? value.slice(0, 160) : value, source }); };
    let failures = 0;   // échecs de connexion consécutifs
    (async () => {
      for (const b0 of books) {
        if (summaryJob.stopped) break;
        try {
          const b = get.get(b0.id) || b0;   // valeurs à jour (une autre modification a pu passer)
          const want = enrich.wantedFields(b, fields, { hasSummary: !!has.get(b.id) || hasOpfSummary({ folder_path: db.prepare('SELECT folder_path FROM books WHERE id=?').get(b.id)?.folder_path || '' }) });
          if (want.summary || want.isbn || want.author) {
            const r = await enrich.lookup(b, fetchJson, want, sources);
            if (sources.googleOff && !summaryJob.note) summaryJob.note = 'Google Books refuse les requêtes (quota) : recherche poursuivie avec Open Library.';
            let any = false;
            db.transaction(() => {
              const cur = get.get(b.id); if (!cur) return;
              if (r.summary && !has.get(b.id)) { save.run(b.id, 'internet:' + r.sources.summary, 'lot:' + batchId, r.summary); note(b, 'summary', r.summary, r.sources.summary); any = true; }
              // Écrit seulement si le champ est toujours vide : rien n'est écrasé.
              if (r.isbn && !enrich.normalizeIsbn(cur.isbn)) {
                db.prepare('UPDATE books SET isbn=?,updated_at=CURRENT_TIMESTAMP WHERE id=?').run(r.isbn, b.id);
                log.run(batchId, profile, label, b.id, 'isbn', cur.isbn ?? '', r.isbn); note(b, 'isbn', r.isbn, r.sources.isbn); any = true;
              }
              if (r.author && enrich.authorMissing(cur.author)) {
                db.prepare('UPDATE books SET author=?,updated_at=CURRENT_TIMESTAMP WHERE id=?').run(r.author.slice(0, 200), b.id);
                log.run(batchId, profile, label, b.id, 'author', cur.author ?? '', r.author.slice(0, 200)); rebuildBookSearchKey(b.id); note(b, 'author', r.author, r.sources.author); any = true;
              }
            })();
            if (any) summaryJob.found++; else { summaryJob.missing++; miss(b, r.trace.join(' · ') || 'aucune fiche'); }
          }
          failures = 0;
        } catch (e) {
          if (signal.aborted) { summaryJob.done++; break; }   // arrêt demandé : pas une erreur
          if (e.quota) summaryJob.stopped = e.message + ' Reprenez plus tard : ce qui a déjà été trouvé est gardé.';
          else {
            summaryJob.errors++; miss(b0, 'Erreur de connexion : ' + e.message + (e.cause ? ' (' + (e.cause.code || e.cause.message || e.cause) + ')' : ''));
            if (++failures >= 3) summaryJob.stopped = `Internet ne répond pas (3 échecs de suite : ${String(e.message).slice(0, 160)}). Recherche arrêtée ; ce qui a déjà été trouvé est gardé.`;
          }
        }
        summaryJob.done++;
        await new Promise(r => setTimeout(r, sources.googleOff ? 1000 : 250));   // modération (Open Library demande de la retenue)
      }
      summaryJob.running = false;
    })();
    res.json({ ok: true, job: summaryJob });
  } catch (e) { httpErrors.send(res, e); }
});
app.post("/api/admin/summaries/stop", (req, res) => { try { assertAdmin(safe(req.body.profile || "")); if (summaryJob.running) { summaryJob.stopped = 'Arrêtée à votre demande.'; summaryAbort?.abort(); } res.json({ ok: true, job: summaryJob }); } catch (e) { httpErrors.send(res, e); } });
app.post("/api/admin/summaries/undo", (req, res) => {
  try {
    assertAdmin(safe(req.body.profile || ""));
    if (summaryJob.running) return res.status(409).json({ error: "Attendez la fin de la recherche en cours." });
    const id = safe(req.body.batchId || "");
    let removed = 0, restored = 0, conflicts = 0;
    db.transaction(() => {
      removed = db.prepare("DELETE FROM charly_book_summaries WHERE source LIKE 'internet:%' AND stamp=?").run('lot:' + id).changes;
      // ISBN et auteurs : remis comme avant, sauf si la valeur a changé depuis (elle n'est pas écrasée).
      const rows = db.prepare("SELECT * FROM charly_admin_journal WHERE batch_id=? AND undone_at IS NULL AND field IN ('isbn','author') ORDER BY id DESC").all(id);
      for (const r of rows) {
        const cur = db.prepare(`SELECT ${r.field} v FROM books WHERE id=?`).get(r.book_id);
        if (!cur || String(cur.v ?? '') !== String(r.new_value ?? '')) { conflicts++; continue; }
        db.prepare(`UPDATE books SET ${r.field}=?,updated_at=CURRENT_TIMESTAMP WHERE id=?`).run(r.old_value ?? '', r.book_id);
        if (r.field === 'author') rebuildBookSearchKey(r.book_id);
        restored++;
      }
      if (rows.length) db.prepare("UPDATE charly_admin_journal SET undone_at=CURRENT_TIMESTAMP WHERE batch_id=? AND undone_at IS NULL").run(id);
    })();
    if (!removed && !restored && !conflicts) return res.status(404).json({ error: "Lot introuvable ou déjà annulé." });
    res.json({ ok: true, removed, restored, conflicts });
  } catch (e) { httpErrors.send(res, e); }
});

// (9.2) Mise à jour depuis l'interface : l'administrateur dépose l'archive d'une version, Charly la
// vérifie (empreinte, SHA256SUMS) et montre la simulation ; la mise à jour elle-même est faite par
// scripts/maj-auto.js, lancé à part (systemd-run sous un service), qui arrête Charly, met à jour
// (sauvegarde, préparation, bascule, retour arrière possible) et le redémarre.
const MAJ_DIR = path.join(CONFIG.cacheDir, 'mise-a-jour'), MAJ_STATUS = path.join(MAJ_DIR, 'etat.json');
// Les réglages viennent de config.json et de .env (relus par la mise à jour) : pas des variables du processus.
const majEnv = () => Object.fromEntries(Object.entries(process.env).filter(([k]) => !/^(CHARLY_(?!CONFIG$)|CALIBRE_|VIDEO_|EXPORT_|KINDLE_|PORT$)/.test(k)));
// (9.2) Avec l'AppImage, le programme est le fichier lui-même : on le remplace par le nouveau.
const MAJ_APPIMAGE = "Charly fonctionne depuis une AppImage : pour le mettre à jour, téléchargez la nouvelle AppImage et remplacez l'ancien fichier par celui-ci. Vos données sont gardées, et une sauvegarde est faite au démarrage si elles doivent être converties.";
function majStatus() { try { return JSON.parse(fs.readFileSync(MAJ_STATUS, 'utf8')); } catch { return null; } }
function majPrevious() { try { const r = JSON.parse(fs.readFileSync(path.join(__dirname, require('./update').RECORD), 'utf8')); return fs.existsSync(r.previous) ? { version: r.from, date: r.date, dataChanged: r.schemaBefore != null && r.schemaAfter !== r.schemaBefore } : null; } catch { return null; } }
function majLaunch(script, extra) {
  fs.mkdirSync(MAJ_DIR, { recursive: true, mode: 0o700 });
  fs.writeFileSync(MAJ_STATUS, JSON.stringify({ state: 'lancement', at: new Date().toISOString() }), { mode: 0o600 });
  const log = fs.openSync(path.join(MAJ_DIR, 'journal.log'), 'a', 0o600);
  const argv = [script, __dirname, '--statut', MAJ_STATUS, ...extra];
  // Sous systemd, un processus enfant serait arrêté avec le service : systemd-run le place à part.
  const underSystemd = !!process.env.INVOCATION_ID && spawnSync('systemd-run', ['--version'], { stdio: 'ignore' }).status === 0;
  const child = underSystemd
    ? spawn('systemd-run', ['--user', '--collect', '--quiet', `--unit=charly-mise-a-jour-${Date.now()}`, `--working-directory=${path.dirname(path.dirname(script))}`, process.execPath, '--disable-warning=ExperimentalWarning', ...argv], { detached: true, stdio: ['ignore', log, log] })
    : spawn(process.execPath, ['--disable-warning=ExperimentalWarning', ...argv], { cwd: path.dirname(path.dirname(script)), detached: true, stdio: ['ignore', log, log], env: majEnv() });
  child.unref(); fs.closeSync(log);
}
app.get("/api/admin/maj", (req, res) => {
  try {
    assertAdmin(safe(req.query.profile || ""));
    let pending = null;
    try { pending = JSON.parse(fs.readFileSync(path.join(MAJ_DIR, 'paquet.json'), 'utf8')); if (!fs.existsSync(pending.dir)) pending = null; } catch {}
    res.json({ ok: true, version: require('./package.json').version, status: majStatus(), previous: majPrevious(), pending, appimage: process.env.CHARLY_APPIMAGE === '1', releases: 'https://github.com/sbsmpc/bibliotheque-charly/releases' });
  } catch (e) { httpErrors.send(res, e); }
});
app.post("/api/admin/maj/archive", express.raw({ type: ['application/zip', 'application/octet-stream'], limit: '300mb' }), (req, res) => {
  try {
    assertAdmin(safe(req.query.profile || ""));
    if (process.env.CHARLY_APPIMAGE === "1") return res.status(409).json({ error: MAJ_APPIMAGE });
    if (!Buffer.isBuffer(req.body) || req.body.length < 1000) return res.status(400).json({ error: "Archive absente ou vide : choisissez le fichier .zip téléchargé." });
    const digest = require('crypto').createHash('sha256').update(req.body).digest('hex');
    const expected = safe(req.query.sha256 || '').trim().split(/\s+/)[0].toLowerCase();
    if (expected && expected !== digest) return res.status(400).json({ error: "L'empreinte ne correspond pas au fichier .sha256 : archive abîmée ou modifiée. Rien n'a été installé." });
    fs.rmSync(MAJ_DIR + '/paquet', { recursive: true, force: true });
    fs.mkdirSync(MAJ_DIR + '/paquet', { recursive: true, mode: 0o700 });
    const zip = path.join(MAJ_DIR, 'archive.zip');
    fs.writeFileSync(zip, req.body, { mode: 0o600 });
    const unzip = spawnSync('unzip', ['-q', zip, '-d', MAJ_DIR + '/paquet'], { encoding: 'utf8' });
    if (unzip.error) return res.status(503).json({ error: "L'outil « unzip » est introuvable sur cet ordinateur : installez-le, ou mettez à jour depuis le terminal (./METTRE_A_JOUR_SANS_EFFACER.sh)." });
    if (unzip.status !== 0) return res.status(400).json({ error: "Archive illisible : " + (unzip.stderr || '').trim().slice(0, 200) });
    const top = fs.readdirSync(MAJ_DIR + '/paquet');
    const dir = top.length === 1 ? path.join(MAJ_DIR, 'paquet', top[0]) : null;
    if (!dir || !fs.existsSync(path.join(dir, 'scripts', 'maj-auto.js')) || !fs.existsSync(path.join(dir, 'scripts', 'update.js')))
      return res.status(400).json({ error: "Ce fichier n'est pas une archive de Bibliothèque Charly 9.2 ou plus récente." });
    const version = JSON.parse(fs.readFileSync(path.join(dir, 'package.json'), 'utf8')).version;
    const sim = spawnSync(process.execPath, ['--disable-warning=ExperimentalWarning', path.join(dir, 'scripts', 'update.js'), '--simulation', __dirname], { encoding: 'utf8', cwd: dir, timeout: 120000, env: majEnv() });
    const output = ((sim.stdout || '') + (sim.stderr || '')).trim();
    fs.writeFileSync(path.join(MAJ_DIR, 'paquet.json'), JSON.stringify({ dir, version, sha256: digest, verifiedSha: !!expected, ok: sim.status === 0, output }), { mode: 0o600 });
    res.json({ ok: true, version, sha256: digest, verifiedSha: !!expected, simulationOk: sim.status === 0, output });
  } catch (e) { httpErrors.send(res, e); }
});
app.post("/api/admin/maj/lancer", (req, res) => {
  try {
    assertAdmin(safe(req.body.profile || ""));
    if (process.env.CHARLY_APPIMAGE === "1") return res.status(409).json({ error: MAJ_APPIMAGE });
    if (process.env.CHARLY_ESSAI === "1") return res.status(409).json({ error: "Essai sur une copie (./ESSAYER.sh) : la vérification et la simulation marchent, mais la mise à jour elle-même ne se lance pas ici, pour ne pas toucher au dossier de l'essai." });
    const st = majStatus();
    if (st && !['fini', 'echec'].includes(st.state)) return res.status(409).json({ error: "Une mise à jour est déjà en cours." });
    let pending; try { pending = JSON.parse(fs.readFileSync(path.join(MAJ_DIR, 'paquet.json'), 'utf8')); } catch {}
    if (!pending || !pending.ok || !fs.existsSync(pending.dir)) return res.status(409).json({ error: "Déposez d'abord une archive dont la simulation est réussie." });
    majLaunch(path.join(pending.dir, 'scripts', 'maj-auto.js'), []);
    res.status(202).json({ ok: true, status: majStatus() });
  } catch (e) { httpErrors.send(res, e); }
});
app.post("/api/admin/maj/retour", (req, res) => {
  try {
    assertAdmin(safe(req.body.profile || ""));
    if (process.env.CHARLY_APPIMAGE === "1") return res.status(409).json({ error: MAJ_APPIMAGE });
    if (process.env.CHARLY_ESSAI === "1") return res.status(409).json({ error: "Essai sur une copie (./ESSAYER.sh) : la vérification et la simulation marchent, mais la mise à jour elle-même ne se lance pas ici, pour ne pas toucher au dossier de l'essai." });
    const prev = majPrevious();
    if (!prev) return res.status(409).json({ error: "Aucune version précédente conservée." });
    if (prev.dataChanged && req.body.restoreData !== true) return res.status(409).json({ error: `Les données ont été converties pour cette version : revenir à la ${prev.version} demande de restaurer la sauvegarde d'avant la mise à jour (les changements faits depuis seront perdus).`, needsRestore: true });
    majLaunch(path.join(__dirname, 'scripts', 'maj-auto.js'), ['--retour', ...(prev.dataChanged ? ['--restaurer-donnees'] : [])]);
    res.status(202).json({ ok: true, status: majStatus() });
  } catch (e) { httpErrors.send(res, e); }
});

// (v9.0.0-rc.3) Préférences des enfants, réglées par l'administrateur. L'ancien outil
// « Préférences enfants » de la Gestion modifiait en réalité les préférences de l'administrateur
// lui-même (la route ci-dessus ne règle que le compte connecté) : il ne servait à rien.
function childPreferences(profile) {
  const row = db.prepare('SELECT * FROM profile_settings WHERE profile=?').get(profile);
  const acc = accountFor(profile), visible = profileVisibility(profile);
  let age = null; try { age = acc?.birth_date ? ageGroup(acc.birth_date) : null; } catch {}
  return { profile, ageGroup: age,
    allowedCategories: visible.categories.length ? visible.categories : getCategories(),
    allowedStyles: visible.styles.length ? visible.styles : allStyles(),
    preferredCategory: row?.preferred_category || '', preferredStyle: row?.preferred_bd_style || '',
    recommendedSeries: parseJsonArray(row?.recommended_series) };
}
app.get("/api/admin/child-preferences", (req, res) => {
  try {
    assertAdmin(safe(req.query.profile || ""));
    const series = db.prepare("SELECT series, COUNT(*) n FROM books WHERE hidden=0 AND trim(series)!='' GROUP BY series ORDER BY series COLLATE NOCASE").all().map(r => r.series);
    res.json({ ok: true, children: activeProfiles().filter(isChildProfile).map(childPreferences), series });
  } catch (e) { httpErrors.send(res, e); }
});
app.post("/api/admin/child-preferences", (req, res) => {
  try {
    assertAdmin(safe(req.body.profile || ""));
    const child = safe(req.body.child || "");
    if (!isChildProfile(child)) return res.status(404).json({ error: "Compte enfant introuvable" });
    const current = childPreferences(child);
    const category = safe(req.body.preferredCategory || "");
    const style = safe(req.body.preferredStyle || "");
    if (category && !current.allowedCategories.includes(category)) return res.status(400).json({ error: "Catégorie non autorisée pour cet enfant" });
    if (style && !current.allowedStyles.includes(style)) return res.status(400).json({ error: "Genre non autorisé pour cet enfant" });
    const known = new Set(db.prepare("SELECT DISTINCT series FROM books WHERE trim(series)!=''").all().map(r => r.series));
    const list = Array.isArray(req.body.recommendedSeries) ? req.body.recommendedSeries : [];
    const recommendedSeries = [...new Set(list.map(x => safe(x).trim()).filter(x => known.has(x)))].slice(0, 30);
    db.prepare(`INSERT INTO profile_settings (profile, preferred_category, preferred_bd_style, recommended_series, updated_at)
      VALUES (?, ?, ?, ?, CURRENT_TIMESTAMP) ON CONFLICT(profile) DO UPDATE SET preferred_category=excluded.preferred_category,
      preferred_bd_style=excluded.preferred_bd_style, recommended_series=excluded.recommended_series, updated_at=CURRENT_TIMESTAMP`)
      .run(child, category, style, JSON.stringify(recommendedSeries));
    res.json({ ok: true, child: childPreferences(child) });
  } catch (e) { httpErrors.send(res, e); }
});

function bookDto({files,cover_path,folder_path,formats,...item}) {
  return {...item,formats:parseJsonArray(formats),coverUrl:cover_path ? '/cover/'+encodeURIComponent(item.id) : ''};
}
app.get("/api/books/:id/recommendations", async (req, res) => {
  try {
    const id = req.params.id;
    const profile = safe(req.query.profile);
    const limit = Math.min(parseInt(req.query.limit || "12", 10), 24);
    const source = db.prepare(`SELECT id, title, author, series, series_index, type, category, bd_style, book_style, formats, files, cover_path, hidden FROM books WHERE id = ?`).get(id);
    if (!source) return res.status(404).json({ ok: false, error: "Ouvrage introuvable" });
    if (!isVisibleToProfile(source,profile)) return res.sendStatus(404);

    const settings = db.prepare("SELECT * FROM profile_settings WHERE profile = ?").get(profile);
    const manualSeries = parseJsonArray(settings?.recommended_series || "[]");
    const preferredCategory = settings?.preferred_category || "";
    const preferredStyle = settings?.preferred_bd_style || "";
    const sourceAuthors = source.series ? db.prepare("SELECT * FROM books WHERE series=? AND author!=''").all(source.series)
      .filter(visibilityFor(profile)).map(book=>book.author) : [];
    const sourceFormats = parseJsonArray(source.formats);

    const rows = db.prepare(`
      SELECT b.id, b.title, b.author, b.series, b.series_index, b.type, b.category, b.bd_style, b.book_style,
             b.formats, b.files, b.cover_path,
             COALESCE(r.read, 0) AS read, COALESCE(r.rating, 0) AS rating
      FROM books b
      LEFT JOIN charly_reading_stars r ON r.book_id = b.id AND r.profile = @profile
      WHERE b.id != @id
        AND b.hidden = 0
        AND b.type = @type
      ORDER BY b.title COLLATE NOCASE ASC
    `).all({ id, profile, type: source.type });

    const canSeeRow=visibilityFor(profile);
    const visibleRows=rows.filter(row=>canSeeRow({...row,hidden:0}));
    const titleKeywords = title => new Set(normalize(title).split(/[^a-z0-9]+/).filter(word=>word.length>=4 && !['dans','avec','pour','tome','livre','volume','partie','deux','trois','quatre'].includes(word)));
    const sourceWords=titleKeywords(source.title);
    const normalizedSourceTitle = normalize(source.title);
    const scored = visibleRows.map(row => {
      const reasons = [];
      let score = 0;
      const rowStyle = source.type === "bd" ? row.bd_style : row.book_style;
      const sourceStyle = source.type === "bd" ? source.bd_style : source.book_style;
      if (source.series && row.series === source.series) { score += 75; reasons.push("même série"); }
      if (row.author && source.author && normalize(row.author) === normalize(source.author)) { score += 45; reasons.push("même auteur"); }
      if (source.series && sourceAuthors.some(a => normalize(a) === normalize(row.author))) { score += 20; if (!reasons.includes("même auteur")) reasons.push("auteur lié à la série"); }
      if (sourceStyle && rowStyle && rowStyle === sourceStyle) { score += 35; reasons.push(source.type === "bd" ? `même style : ${rowStyle}` : `même genre : ${rowStyle}`); }
      const sharedWords=[...titleKeywords(row.title)].filter(word=>sourceWords.has(word));
      if(sharedWords.length){score+=Math.min(sharedWords.length*14,42);reasons.push('mots du titre : '+sharedWords.slice(0,3).join(', '));}

      if (preferredStyle && rowStyle === preferredStyle) { score += 22; reasons.push("correspond à tes préférences"); }
      if (preferredCategory && row.category === preferredCategory) { score += 18; reasons.push("catégorie préférée"); }
      if (source.category && row.category === source.category) { score += 12; reasons.push("même public"); }
      if (sourceFormats.some(f => parseJsonArray(row.formats).includes(f))) { score += 5; }
      if (row.series && manualSeries.includes(row.series)) { score += 65; reasons.push("série recommandée"); }
      if (row.rating > 0) { score += Math.min(row.rating * 3, 15); }
      if (!row.read) { score += 10; reasons.push("pas encore lu"); } else score -= 8;
      if (normalize(row.title) === normalizedSourceTitle && normalize(row.author) === normalize(source.author)) score -= 100;
      return { ...row, score, reasons };
    }).filter(row => row.score > 0);

    scored.sort((a, b) => b.score - a.score || Number(b.rating) - Number(a.rating) || a.title.localeCompare(b.title, "fr", { sensitivity: "base" }));

    // On évite d'afficher 8 tomes de la même série : une suggestion = une série,
    // sauf quand il n'y a pas de série renseignée.
    const grouped = [];
    const seen = new Set();
    for (const row of scored) {
      const key = row.series ? `series:${normalize(row.series)}` : `book:${row.id}`;
      if (seen.has(key)) continue;
      seen.add(key);
      grouped.push(row);
      if (grouped.length >= limit) break;
    }

    res.json({
      source: bookDto(source),
      items: grouped.map(bookDto)
    });
  } catch (err) {
    console.error(err);
    httpErrors.send(res, err);
  }
});


// Motif LIKE insensible aux accents : caractères spéciaux échappés, lettres non ASCII remplacées par « _ ».
const looseLike = value => String(value || '').normalize('NFC').replace(/[!%_]/g, m => '!' + m).replace(/[^\x00-\x7F]/g, '_');
app.get("/api/series/:series/books", (req, res) => {
  const series = safe(req.params.series || "").trim();
  const profile = safe(req.query.profile);

  if (!series) {
    res.status(400).json({ ok: false, error: "Série manquante" });
    return;
  }

  const rows = db.prepare(`
    SELECT
      b.id, b.title, b.author, b.series, b.series_index, b.type, b.category, b.bd_style,b.book_style,
      b.formats, b.files, b.cover_path, b.hidden,
      COALESCE(r.read, 0) AS read,
      COALESCE(r.rating, 0) AS rating
    FROM books b
    LEFT JOIN charly_reading_stars r ON r.book_id = b.id AND r.profile = @profile
    WHERE (b.series LIKE @seriesLike ESCAPE '!' OR b.title LIKE @titlePrefix ESCAPE '!')
      AND b.hidden = 0
    ORDER BY
      CASE WHEN b.series_index IS NULL OR b.series_index = '' THEN 999999 ELSE CAST(REPLACE(b.series_index, ',', '.') AS REAL) END ASC,
      b.title COLLATE NOCASE ASC
  `).all({
    series,
    // v8.3.1 : comparaison sans accents. « Jérôme K Jérôme Bloch » (titre des tomes 1-2) doit trouver
    // la série « Jérome K Jérome Bloch » et les tomes titrés « Jerome… ». Chaque lettre accentuée devient
    // un joker d'un caractère ; le filtre ci-dessous vérifie ensuite l'égalité exacte sans accents.
    seriesLike: looseLike(series),
    titlePrefix: looseLike(series) + " %",
    profile
  });

  // Ne retenir les titres sans métadonnées de série que s'ils ont un numéro explicite.
  // Évite d'associer des livres dont le titre commence simplement par le même mot.
  const normalized = value => String(value || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/\s+/g, ' ').trim();
  const filtered = rows.filter(row => {
    if (normalized(row.series) === normalized(series)) return true;
    const suffix = String(row.title || '').slice(series.length);
    return normalized(row.title).startsWith(normalized(series) + ' ') && /^\s*(?:[-–:]\s*)?(?:tome\s*)?\d{1,3}(?=\s*(?:[-–:.«]|$|[A-ZÀÂÄÇÉÈÊËÎÏÔÖÙÛÜ]))/i.test(suffix);
  }).filter(visibilityFor(profile));
  filtered.sort((a,b) => {
    const volume = row => Number(String(row.series_index || '').replace(',', '.')) || Number(String(row.title || '').slice(series.length).match(/\d{1,3}/)?.[0]) || 999999;
    return volume(a) - volume(b) || String(a.title).localeCompare(String(b.title), 'fr', {numeric:true});
  });
  res.json({
    series,
    total: filtered.length,
    items: filtered.map(bookDto)
  });
});


app.get("/cover/:id", (req, res) => {
  const book=db.prepare('SELECT * FROM books WHERE id=?').get(req.params.id);
  if (!isVisibleToProfile(book,req.actor.legacy_key)) return res.sendStatus(404);
  const custom = book.cover_path && path.resolve(book.cover_path).startsWith(coversDir+path.sep);
  if (custom) return media.serveImage(res,coversDir,book.cover_path);
  if (book.cover_path && fs.existsSync(book.cover_path)) return media.serveImage(res,CALIBRE_ROOT,book.cover_path);
  try {
    const folder=media.confined(CALIBRE_ROOT,book.folder_path);
    const candidate=fs.readdirSync(folder).find(file=>COVER_NAMES.has(file.toLowerCase()));
    if (candidate) return media.serveImage(res,CALIBRE_ROOT,path.join(folder,candidate));
  } catch {}
  res.sendStatus(404);
});

app.post("/api/rating", (req, res) => {
  // Ancien format (case « lu » + étoiles), conservé pour compatibilité : écrit dans le suivi v8.
  const profile = safe(req.body.profile);
  const bookId = safe(req.body.bookId);
  const rating = Math.max(0, Math.min(5, parseInt(req.body.rating || "0", 10)));
  const read = req.body.read || rating > 0;
  if (!activeProfiles().includes(profile)) {
    res.status(400).json({ ok: false, error: "Profil invalide" });
    return;
  }
  // Même règle que /api/me/reading : aucune écriture sur un livre absent, masqué ou interdit au lecteur.
  // Retirer « lu » de son propre carnet reste possible (status null), comme dans le suivi v8.
  if (read && !isVisibleToProfile(db.prepare("SELECT * FROM books WHERE id=?").get(bookId), profile)) {
    res.status(404).json({ ok: false, error: "Livre introuvable" });
    return;
  }
  try {
    const current = db.prepare("SELECT status FROM charly_reading WHERE profile=? AND book_id=?").get(profile, bookId);
    if (!read) {
      if (current && current.status === "lu") readingApi.setReading(profile, bookId, { status: null });
    } else {
      readingApi.setReading(profile, bookId, { status: "lu", appreciation: readingCore.appreciationFromStars(rating) });
    }
    res.json({ ok: true });
  } catch (err) {
    httpErrors.send(res, err);
  }
});

// Compatibility endpoint for an even older frontend that posted the book id in the body.
app.post("/api/book", async (req, res) => {
  try {
    const profile = safe(req.body?.profile || "");
    assertAdmin(profile);
    const bookId = safe(req.body?.bookId || req.body?.id || "");
    const book = db.prepare("SELECT * FROM books WHERE id = ?").get(bookId);
    if (!book) return res.status(404).json({ ok: false, error: "Ouvrage introuvable" });
    const coverResult = await searchOnlineCovers(book);
    const candidates = coverResult.candidates;
    const best = candidates[0];
    if (!best || best.score < 55) {
      return res.json({ ok: false, found: false, candidates, diagnostics: coverResult.diagnostics || [], message: candidates.length ? "Aucune correspondance suffisamment fiable." : "Aucune couverture candidate reçue des services en ligne." });
    }
    await downloadCoverToBook(book, best.imageUrl);
    res.json({ ok: true, found: true, candidate: best, coverUrl: `/cover/${encodeURIComponent(book.id)}?v=${Date.now()}` });
  } catch (err) {
    httpErrors.send(res, err);
  }
});

// Compatibility endpoint for older frontends that used the singular /api/book path.
app.post("/api/book/:id/cover-auto", async (req, res) => {
  try {
    const profile = safe(req.body?.profile || "");
    assertAdmin(profile);
    const book = db.prepare("SELECT * FROM books WHERE id = ?").get(req.params.id);
    if (!book) return res.status(404).json({ ok: false, error: "Ouvrage introuvable" });
    const coverResult = await searchOnlineCovers(book);
    const candidates = coverResult.candidates;
    const best = candidates[0];
    if (!best || best.score < 55) {
      return res.json({ ok: false, found: false, candidates, diagnostics: coverResult.diagnostics || [], message: candidates.length ? "Aucune correspondance suffisamment fiable." : "Aucune couverture candidate reçue des services en ligne." });
    }
    await downloadCoverToBook(book, best.imageUrl);
    res.json({ ok: true, found: true, candidate: best, coverUrl: `/cover/${encodeURIComponent(book.id)}?v=${Date.now()}` });
  } catch (err) {
    httpErrors.send(res, err);
  }
});

app.patch("/api/books/:id", (req, res) => {
  try {
    const profile = safe(req.body.profile);
    assertAdmin(profile);

    const id = req.params.id;
    const fields = {
      title: safe(req.body.title).trim(),
      author: safe(req.body.author).trim(),
      series: safe(req.body.series).trim(),
      series_index: safe(req.body.seriesIndex).trim(),
      type: cleanType(req.body.type),
      category: cleanCategory(req.body.category),
      bd_style: cleanBdStyle(req.body.bdStyle),
      book_style: safe(req.body.bookStyle || req.body.book_style || "").trim()
    };

    if (!fields.title || !fields.author) {
      res.status(400).json({ ok: false, error: "Titre et auteur obligatoires" });
      return;
    }

    const result = db.prepare(`
      UPDATE books
      SET title = @title,
          author = @author,
          series = @series,
          series_index = @series_index,
          type = @type,
          category = @category,
          bd_style = @bd_style,
          book_style = @book_style,
          updated_at = CURRENT_TIMESTAMP
      WHERE id = @id
    `).run({ id, ...fields });

    if (!result.changes) {
      res.status(404).json({ ok: false, error: "Ouvrage introuvable" });
      return;
    }

    rebuildBookSearchKey(id);
    res.json({ ok: true });
  } catch (err) {
    httpErrors.send(res, err);
  }
});


app.patch("/api/series", (req, res) => {
  try {
    const profile = safe(req.body.profile);
    assertAdmin(profile);

    const series = safe(req.body.series).trim();
    const type = req.body.type ? cleanType(req.body.type) : "";
    const category = req.body.category ? cleanCategory(req.body.category) : "";
    const bdStyle = req.body.bdStyle ? cleanBdStyle(req.body.bdStyle) : "";
    const bookStyle = safe(req.body.bookStyle || "").trim();

    if (!series) {
      res.status(400).json({ ok: false, error: "Série obligatoire" });
      return;
    }

    if (!type && !category && !bdStyle && !bookStyle) {
      res.status(400).json({ ok: false, error: "Aucune modification demandée" });
      return;
    }

    const sets = [];
    const params = { series };

    if (type) {
      sets.push("type = @type");
      params.type = type;
    }

    if (category) {
      sets.push("category = @category");
      params.category = category;
    }

    if (bdStyle) {
      sets.push("bd_style = @bdStyle");
      params.bdStyle = bdStyle;
    }
    if (bookStyle) {
      sets.push("book_style = @bookStyle");
      params.bookStyle = bookStyle;
    }

    sets.push("updated_at = CURRENT_TIMESTAMP");

    const result = db.prepare(`
      UPDATE books
      SET ${sets.join(", ")}
      WHERE series = @series
    `).run(params);

    const rows = db.prepare("SELECT id FROM books WHERE series = ?").all(series);
    const updateSearch = db.prepare("UPDATE books SET search_key = ? WHERE id = ?");
    const getBook = db.prepare("SELECT * FROM books WHERE id = ?");

    const tx = db.transaction(() => {
      for (const row of rows) {
        const book = getBook.get(row.id);
        if (book) updateSearch.run(buildSearchKey(book), row.id);
      }
    });
    tx();

    res.json({ ok: true, count: result.changes });
  } catch (err) {
    httpErrors.send(res, err);
  }
});


app.post("/api/books/:id/hide", (req, res) => {
  try {
    const profile = safe(req.body.profile);
    assertAdmin(profile);

    const hidden = req.body.hidden ? 1 : 0;
    const result = db.prepare("UPDATE books SET hidden = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?").run(hidden, req.params.id);

    if (!result.changes) {
      res.status(404).json({ ok: false, error: "Ouvrage introuvable" });
      return;
    }

    res.json({ ok: true });
  } catch (err) {
    httpErrors.send(res, err);
  }
});

// Vérification bibliographique des LIVRES uniquement.
function normalizeBookAuthor(value) {
  const raw = safe(value).replace(/\s+/g, " ").trim();
  if (!raw) return "";
  return raw.split(/\s*;\s*|\s+&\s+|\s+et\s+/i).map(part => {
    const m = part.trim().match(/^(.+?),\s*(.+)$/);
    return m ? `${m[2].trim()} ${m[1].trim()}`.replace(/\s+/g," ") : part.trim();
  }).join(" & ");
}
function extractBookTitleStructure(title) {
  const raw = safe(title).replace(/\s+/g," ").trim();
  let m = raw.match(/^(.+?)\s+(?:tome|tom|volume|vol\.?|t)\s*#?\s*(\d+(?:[.,]\d+)?)\s*[-:–—|]\s*(.+)$/i);
  if (m) return {series:m[1].trim(),series_index:m[2].replace(",","."),title:m[3].trim()};
  m = raw.match(/^(.+?)\s+(\d+(?:[.,]\d+)?)\s+(.+)$/);
  if (m && m[1].split(/\s+/).length >= 2) return {series:m[1].trim(),series_index:m[2].replace(",","."),title:m[3].trim()};
  return {series:"",series_index:"",title:raw};
}
const BOOK_GENRE_ALIASES = [
  ["policier", /mystery|detective|crime|policier/i],
  ["fantastique", /fantasy|fantastique/i],
  ["science fiction", /science fiction|sci-fi|science-fiction/i],
  ["thriller", /thriller|suspense/i],
  ["horreur", /horror|horreur/i],
  ["romance", /romance/i],
  ["historique", /historical|historique/i],
  ["aventure", /adventure|aventure/i],
  ["jeunesse", /juvenile|children|young adult|jeunesse/i],
  ["biographie", /biograph|memoir|autobiograph/i],
  ["humour", /humor|humour/i],
  ["philosophie", /philosoph/i],
  ["enseignement", /education|educational|enseignement/i]
];
function normalizeBookGenre(subjects) {
  const text = (Array.isArray(subjects) ? subjects : [subjects]).filter(Boolean).join(" | ");
  for (const [style, re] of BOOK_GENRE_ALIASES) if (re.test(text)) return style;
  return "";
}
function metadataBookQueries(book) {
  const parsed = extractBookTitleStructure(book.title);
  const qs = [];
  const add = q => { q=safe(q).trim(); if(q && !qs.includes(q)) qs.push(q); };
  const author = safe(book.author).trim();
  add(`${book.title} ${author}`);
  add(`${parsed.title} ${author}`);
  if (parsed.series) add(`${parsed.series} ${parsed.title} ${author}`);
  add(parsed.title);
  const isbn = normalizeIsbn(getBookIsbn(book));
  if (isbn) add(`isbn:${isbn}`);
  return qs.slice(0,5);
}
async function verifyBookMetadata(book) {
  const candidates=[]; const diagnostics=[]; const seen=new Set();
  const isbn=normalizeIsbn(getBookIsbn(book));
  const parsed=extractBookTitleStructure(book.title);

  const add=(c,source,forcedScore=null)=>{
    const key=[normalize(c.title),normalizeBookAuthor(c.author),normalize(c.series),safe(c.series_index),normalizeIsbn(c.isbn)].join("|");
    if(seen.has(key)) return; seen.add(key);
    const titleScore=similarity(book.title,c.title); const authorScore=authorSimilarity(book.author,c.author);
    let score=forcedScore ?? (titleScore*65+authorScore*25+(isbn && normalizeIsbn(c.isbn)===isbn ? 100 : 0));
    if(c.series && book.series && similarity(c.series,book.series)>=0.5) score+=10;
    c.source=source; c.score=Math.min(100,Math.round(score)); candidates.push(c);
  };

  // Toujours produire une proposition locale. Elle ne dépend d'aucune API externe
  // et permet notamment de corriger les titres de type « Série 1 Titre ».
  const localAuthor=normalizeBookAuthor(book.author);
  const localChanged = parsed.title !== book.title.trim() ||
    localAuthor !== book.author.trim() ||
    (parsed.series && parsed.series !== (book.series || '').trim()) ||
    (parsed.series_index && parsed.series_index !== (book.series_index || '').trim());
  if(localChanged || book.book_style){
    add({
      title:parsed.title || book.title,
      author:localAuthor || book.author,
      series:book.series || parsed.series || "",
      series_index:book.series_index || parsed.series_index || "",
      isbn,
      genres:book.book_style ? [book.book_style] : [],
      cover:""
    },"Analyse locale Calibre",localChanged ? 82 : 70);
  }

  async function fetchJsonWithTimeout(url, source, query) {
    const r=await externalNet.fetchJson(url,{allowed:BOOK_SERVICES,timeout:7000});
    const data=r.data;
    diagnostics.push({source,query,status:r.status,count:Array.isArray(data.items)?data.items.length:Array.isArray(data.docs)?data.docs.length:0});
    if(!r.ok) throw new Error(`HTTP ${r.status}`);
    return data;
  }

  // Sans Internet (externalMetadata=false) : seule l'analyse locale est proposée.
  if(!externalNet.enabled()){
    diagnostics.push({source:"Internet",disabled:true,error:require('./external-net').DISABLED_MESSAGE});
    candidates.sort((a,b)=>b.score-a.score);
    return {candidates:candidates.slice(0,15),diagnostics,externalDisabled:true};
  }

  // ISBN prioritaire.
  if(isbn){
    try{
      const data=await fetchJsonWithTimeout(`https://openlibrary.org/api/books?bibkeys=ISBN:${encodeURIComponent(isbn)}&jscmd=data&format=json`,"Open Library ISBN",isbn);
      const d=data[`ISBN:${isbn}`];
      if(d) add({title:d.title||"",author:(d.authors||[]).map(a=>a.name).join(" & "),series:(d.series||[])[0]||"",series_index:"",isbn,genres:d.subjects||[],cover:d.cover?.large||d.cover?.medium||""},"Open Library ISBN");
    }catch(e){diagnostics.push({source:"Open Library ISBN",query:isbn,error:e.name==='AbortError'?"timeout":e.message});}
  }

  for(const query of metadataBookQueries(book)){
    try{
      const url=`https://www.googleapis.com/books/v1/volumes?q=${encodeURIComponent(query)}&maxResults=10&langRestrict=fr&printType=books`;
      const data=await fetchJsonWithTimeout(url,"Google Books",query);
      for(const item of data.items||[]){
        const v=item.volumeInfo||{}; const ids=v.industryIdentifiers||[];
        const ci=ids.find(x=>x.type==="ISBN_13")||ids.find(x=>x.type==="ISBN_10");
        const parsedCandidate=extractBookTitleStructure(v.title||"");
        add({title:v.title||"",author:(v.authors||[]).join(" & "),series:v.series||parsedCandidate.series||"",series_index:v.seriesIndex||parsedCandidate.series_index||"",isbn:ci?.identifier||"",genres:v.categories||[],cover:v.imageLinks?.thumbnail||v.imageLinks?.smallThumbnail||""},"Google Books");
      }
    }catch(e){diagnostics.push({source:"Google Books",query,error:e.name==='AbortError'?"timeout":e.message});}
  }

  // Open Library en recherche structurée (souvent plus tolérant aux titres de séries).
  try{
    const params=new URLSearchParams({title:parsed.title||book.title,limit:"10"});
    if(book.author) params.set("author",book.author);
    const data=await fetchJsonWithTimeout(`https://openlibrary.org/search.json?${params.toString()}`,"Open Library",`${parsed.title} ${book.author}`);
    for(const doc of data.docs||[]){
      const p=extractBookTitleStructure(doc.title||"");
      const docIsbn=(doc.isbn||[]).find(x=>String(x).replace(/[^0-9Xx]/g,"").length===13)||(doc.isbn||[])[0]||"";
      add({title:doc.title||"",author:(doc.author_name||[]).join(" & "),series:(doc.series||[])[0]||p.series||"",series_index:p.series_index||"",isbn:docIsbn,genres:doc.subject||[],cover:doc.cover_i?`https://covers.openlibrary.org/b/id/${doc.cover_i}-L.jpg`:""},"Open Library");
    }
  }catch(e){diagnostics.push({source:"Open Library",query:`${parsed.title} ${book.author}`,error:e.name==='AbortError'?"timeout":e.message});}

  candidates.sort((a,b)=>b.score-a.score);
  return {candidates:candidates.slice(0,15),diagnostics};
}

// (v9.0.0-rc.3) Vérifier les métadonnées : problèmes détectés localement, corrections en un clic,
// inscrites dans le journal (annulables). Voir metadata-check.js.
const metadataCheck = require('./metadata-check');
app.get("/api/admin/metadata/check", (req, res) => {
  try {
    assertAdmin(safe(req.query.profile || ""));
    const books = db.prepare("SELECT id,title,author,series,series_index,hidden FROM books").all();
    res.json({ ok: true, total: books.filter(b => !b.hidden).length, groups: metadataCheck.checkBooks(books) });
  } catch (e) { httpErrors.send(res, e); }
});
app.post("/api/admin/metadata/apply", (req, res) => {
  try {
    const profile = safe(req.body.profile || ""); assertAdmin(profile);
    const fixes = metadataCheck.validateFixes(req.body.fixes);
    const label = safe(req.body.label || "Vérifier les métadonnées").slice(0, 120) + ` : ${fixes.length} livre${fixes.length > 1 ? "s" : ""}`;
    const batchId = require("crypto").randomUUID();
    const log = db.prepare("INSERT INTO charly_admin_journal(batch_id,profile,label,book_id,field,old_value,new_value) VALUES(?,?,?,?,?,?,?)");
    const get = db.prepare("SELECT id,title,author,series,series_index FROM books WHERE id=?");
    const result = db.transaction(() => {
      let books = 0, conflicts = 0;
      for (const f of fixes) {
        const b = get.get(f.id);
        if (!b) { conflicts++; continue; }
        // Une valeur modifiée depuis l'analyse n'est pas écrasée.
        if (f.changes.some(c => (b[c.field] ?? "") !== c.from)) { conflicts++; continue; }
        for (const c of f.changes) {
          if (c.from === c.to) continue;
          const to = c.field === "series_index" ? c.to.replace(",", ".") : c.to;
          db.prepare(`UPDATE books SET ${c.field}=?,updated_at=CURRENT_TIMESTAMP WHERE id=?`).run(to, b.id);
          log.run(batchId, profile, label, b.id, c.field, c.from, to);
        }
        rebuildBookSearchKey(b.id); books++;
      }
      return { books, conflicts };
    })();
    res.json({ ok: true, ...result, batchId: result.books ? batchId : null, label });
  } catch (e) { httpErrors.send(res, e); }
});

app.get("/api/admin/books-metadata-verify", async (req, res) => {
  try {
    assertAdmin(safe(req.query.profile || ""));

    // La vérification globale est volontairement limitée aux livres et utilise
    // d'abord l'analyse locale. Les recherches externes restent disponibles
    // via « Métadonnées » sur chaque fiche, afin d'éviter de lancer des
    // centaines de requêtes Google Books/Open Library en une seule fois.
    const books = db.prepare(`
      SELECT * FROM books
      WHERE type = 'livre'
      ORDER BY title COLLATE NOCASE ASC
    `).all();

    const results = books.map(book => {
      const parsed = extractBookTitleStructure(book.title);
      const localAuthor = normalizeBookAuthor(book.author);
      const changed = parsed.title !== book.title.trim() ||
        localAuthor !== book.author.trim() ||
        (parsed.series && parsed.series !== (book.series || '').trim()) ||
        (parsed.series_index && parsed.series_index !== (book.series_index || '').trim());

      const best = (changed || book.book_style) ? {
        title: parsed.title || book.title,
        author: localAuthor || book.author,
        series: book.series || parsed.series || "",
        series_index: book.series_index || parsed.series_index || "",
        isbn: normalizeIsbn(getBookIsbn(book)),
        genres: book.book_style ? [book.book_style] : [],
        cover: "",
        source: "Analyse locale Calibre",
        score: changed ? 82 : 70
      } : null;

      return { book, best, diagnostics: [] };
    });

    res.json({ ok: true, count: results.length, results });
  } catch (e) {
    httpErrors.send(res, e);
  }
});

app.get("/api/books/:id/metadata-verify", async (req,res)=>{
  try{
    const book=db.prepare("SELECT * FROM books WHERE id=?").get(req.params.id);
    if(!book) return res.status(404).json({ok:false,error:"Livre introuvable"});
    if(book.type!=="livre") return res.status(400).json({ok:false,error:"Cette fonction est réservée aux livres."});
    const result=await verifyBookMetadata(book); res.json({ok:true,book,isbn:getBookIsbn(book),...result});
  }catch(e){httpErrors.send(res, e);}
});

app.post("/api/books/:id/metadata-apply", (req,res)=>{
  try{
    assertAdmin(safe(req.body.profile||""));
    const book=db.prepare("SELECT * FROM books WHERE id=?").get(req.params.id);
    if(!book) return res.status(404).json({ok:false,error:"Livre introuvable"});
    if(book.type!=="livre") return res.status(400).json({ok:false,error:"Cette fonction est réservée aux livres."});
    const p=req.body.proposal||{}; const parsed=extractBookTitleStructure(p.title||book.title);
    const title=safe(p.title||parsed.title||book.title).trim();
    const author=normalizeBookAuthor(p.author||book.author);
    const series=safe(p.series||book.series||parsed.series).trim();
    const seriesIndex=safe(p.series_index||book.series_index||parsed.series_index).trim();
    const style=normalizeBookGenre(p.genres||[]) || book.book_style || "autre";
    db.prepare(`UPDATE books SET title=?,author=?,series=?,series_index=?,book_style=?,updated_at=CURRENT_TIMESTAMP WHERE id=?`).run(title,author,series,seriesIndex,style,book.id);
    rebuildBookSearchKey(book.id);
    res.json({ok:true,book:db.prepare("SELECT * FROM books WHERE id=?").get(book.id)});
  }catch(e){httpErrors.send(res, e);}
});

// v8.0 : API du suivi de lecture (fiche livre, Mes lectures).
const readingApi = readingCore.mount(app, db, { getProfiles: activeProfiles, isAdminProfile, isVisibleToProfile });
if (gate) {
  const privacy = require('./privacy');
  privacy.installPrivacy(db);
  privacy.mountPrivacy(app,db,{accountFor,canSee:isVisibleToProfile,setReading:readingApi.setReading});
}

// v7.4 : carnet de lecture famille (à lire / en cours / lus, suggestions, vue parent).
require('./family-module')(app, db, {
  getProfiles: activeProfiles,
  isAdminProfile,
  isChildProfile,
  isVisibleToProfile,
  setReading: readingApi.setReading
});

// v8.2 : page d'accueil en rangées.
require('./home-module')(app, db, { getProfiles: activeProfiles, isVisibleToProfile, visibilityFor });

// v8.1 : espace Gestion (vue tableau, modifications groupées, journal et annulation).
require('./admin-module')(app, db, { isAdminProfile, getCategories, BD_STYLES, normalize, rebuildBookSearchKey });

require('./reading-intelligence')(app, db, { getProfiles: activeProfiles, isAdminProfile, isChildProfile, isVisibleToProfile, setReading: readingApi.setReading });

// Synchronisation au démarrage et toutes les 30 minutes, sans supprimer les notes.
// Si Calibre est indisponible, scanLibrary échoue avant toute modification.
function autoSyncCalibre() {
  // Message en une seule chaîne : un nombre passé à part serait colorié (FORCE_COLOR) et illisible pour les scripts.
  try { console.log(`Synchronisation Calibre : ${runSync('automatique').count} ouvrages`); }
  catch (err) { console.warn('Synchronisation Calibre reportée :', err.message); }
}
// v9.0.0-rc.3 : sauvegardes automatiques quotidiennes, avec rotation (auto-backup.js).
const autoBackup = require("./auto-backup").createAutoBackup({
  dataDir: DATA_DIR, backupDir: CONFIG.backupDir, port: PORT, enabled: CONFIG.autoBackup !== false,
  configFiles: () => { try { return require("./scripts/backup").configFiles(); } catch { return []; } }
});
app.get("/api/admin/backups", (req, res) => res.json({ ok: true, ...autoBackup.summary() }));
app.post("/api/admin/backups/now", async (req, res) => {
  try { const r = await autoBackup.run({ force: true }); res.json({ ok: true, ...r, status: autoBackup.summary() }); }
  catch (e) { res.status(500).json({ error: "Sauvegarde impossible : " + e.message + (e.hint ? " " + e.hint : "") }); }
});

validatePolicy();
app.use((error,req,res,next)=>{
  if (res.headersSent) return next(error);
  // Erreurs de l'analyseur de requêtes (JSON invalide, corps trop gros…) : jamais de trace.
  if ([400,403,404,413,415].includes(error.status) && error.type) return res.status(error.status).json({ok:false,error:'Requête refusée'});
  httpErrors.send(res, error);
});
if (initializing) { console.log("Bases initialisées"); db.close(); process.exit(0); }
setImmediate(autoSyncCalibre);
const calibreSyncTimer = setInterval(autoSyncCalibre, 30 * 60 * 1000);
calibreSyncTimer.unref();

const server = app.listen(PORT, "127.0.0.1", () => {
  console.log(`Bibliothèque locale disponible : http://localhost:${PORT}`);
  console.log(`Dossier Calibre : ${CALIBRE_ROOT}`);
  require("./control").writeRuntime({ pid: process.pid, port: PORT, installDir: __dirname, cacheDir: CONFIG.cacheDir, stopToken: STOP_TOKEN });
  autoBackup.start();
});

// v9 Alpha 3 : arrêt propre (service, ./CHARLY.sh arreter, Ctrl+C) — plus de nouvelles requêtes, base fermée.
let stopping = false;
function shutdown(signal) {
  if (stopping) return;
  stopping = true;
  autoBackup.stop();
  try { gate?.flush(); } catch {}
  console.log(`Arrêt demandé (${signal}) : fermeture en cours…`);
  setTimeout(() => process.exit(0), 5000).unref();
  server.close(() => {
    try { db.close(); } catch {}
    require("./control").clearRuntime({ pid: process.pid, cacheDir: CONFIG.cacheDir });
    process.exit(0);
  });
  server.closeIdleConnections?.();
}
process.on("SIGTERM", () => shutdown("SIGTERM"));
process.on("SIGINT", () => shutdown("SIGINT"));

server.on("error", err => {
  if (err.code === "EADDRINUSE") {
    console.error(`Le port ${PORT} est déjà utilisé : Charly est peut-être déjà démarré (./CHARLY.sh etat), sinon choisissez un autre port (docs/CONFIGURATION.md).`);
    process.exit(1);
  }
  console.error("Erreur serveur :", err);
  process.exit(1);
});
