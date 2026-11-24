const express = require("express");
const fileUpload = require("express-fileupload");
const fs = require("fs");
const path = require("path");
const os = require("os");
const { execFileSync } = require("child_process");
const Database = require("better-sqlite3");
const { XMLParser } = require("fast-xml-parser");

// v8.3.1 : réglages par variables d'environnement (fichier charly.env d'une installation autonome).
// Valeurs génériques pour une installation neuve.
const envList = (name, fallback) => { const v = String(process.env[name] || '').split(',').map(x => x.trim()).filter(Boolean); return v.length ? v : fallback; };
const PORT = Number(process.env.PORT || 3030);
if (!Number.isInteger(PORT) || PORT < 1 || PORT > 65535) throw Error("Port invalide");
const CALIBRE_ROOT = process.env.CALIBRE_ROOT || path.join(os.homedir(), "Calibre Library");
const EXPORT_ROOT = process.env.EXPORT_ROOT || path.join(os.homedir(), "Documents", "Charly", "Exports");
const DATA_DIR = process.env.CHARLY_DATA_DIR || path.join(__dirname, "data");
const DB_PATH = path.join(DATA_DIR, "library.sqlite");
require("./migrations/a21-startup-guard")(DATA_DIR, Database);

let PROFILES = envList("CHARLY_PROFILES", []);
const ADMIN_PROFILE = (process.env.CHARLY_ADMIN || "Admin").trim();
if (!PROFILES.includes(ADMIN_PROFILE)) PROFILES.push(ADMIN_PROFILE);
const DEFAULT_CHILDREN = envList("CHARLY_CHILDREN", []);
const DEFAULT_CATEGORIES = ["enfants", "ado", "adultes", "tout public"];
const TYPES = ["livre", "bd"];
const BD_STYLES = ["humour", "aventure", "sorcellerie", "fantastique", "policier", "science fiction", "éducatif", "historique", "autre"];
let ADULT_RESTRICTED_PROFILES = [...DEFAULT_CHILDREN];
let CHILD_CONFIGURABLE_PROFILES = [...DEFAULT_CHILDREN];

const BOOK_EXTS = new Set(["epub", "mobi", "pdf", "cbz", "cbr"]);
const BD_EXTS = new Set(["pdf", "cbz", "cbr"]);
const BOOK_ONLY_EXTS = new Set(["epub", "mobi"]);
const COVER_NAMES = new Set(["cover.jpg", "cover.jpeg", "folder.jpg", "front.jpg", "cover.png"]);
const EXPORTABLE_EXTS = new Set(["pdf", "cbz", "cbr"]);

fs.mkdirSync(DATA_DIR, { recursive: true });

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
    ...(JSON.parse(book.files || "[]"))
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


function scanLibrary() {
  if (!fs.existsSync(CALIBRE_ROOT)) throw new Error(`Dossier introuvable : ${CALIBRE_ROOT}`);

  const calibreMapping = calibreBookMap();
  const isbnMapping = calibreIsbnMap();
  const existing = db.prepare("SELECT id, calibre_id, folder_path, hidden, added_at, title, author, series, series_index, type, category, bd_style, book_style FROM books").all()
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
      cover_path = CASE WHEN excluded.cover_path != '' THEN excluded.cover_path ELSE books.cover_path END,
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
          cover_path: coverPath || (previous && fs.existsSync(path.join(workPath, 'cover.jpg')) ? path.join(workPath, 'cover.jpg') : ''),
          folder_path: workPath,
          hidden: previous?.hidden || 0,
          added_at: getBookAddedAt(workPath, previous?.added_at || null)
        };
        book.search_key = buildSearchKey(book);

        upsert.run(book);
        seenIds.add(id);
        count++;
      }
    }
  });

  tx();
  // Masquer uniquement les anciennes entrées dont le dossier n'existe plus.
  // On conserve leurs métadonnées locales et leurs notes pour une éventuelle réapparition.
  const markStale = db.prepare('UPDATE books SET hidden=1, stale_calibre=1 WHERE id=? AND stale_calibre=0');
  const staleTx = db.transaction(() => {
    for (const old of Object.values(existing)) {
      if (!seenIds.has(old.id) && !fs.existsSync(old.folder_path)) markStale.run(old.id);
    }
  });
  staleTx();
  // v8.1 : la clé de recherche venant de Calibre ignorait les corrections faites dans Charly
  // (titre, auteur, série, genre…). On la recalcule depuis la fiche Charly.
  const keyRows = db.prepare('SELECT * FROM books').all();
  const setKey = db.prepare('UPDATE books SET search_key=? WHERE id=? AND search_key!=?');
  db.transaction(() => { for (const row of keyRows) { const k = buildSearchKey(row); setKey.run(k, row.id, k); } })();
  return count;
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
  const files = parseJsonArray(book.files);
  const copied = [];
  const skipped = [];

  const targetDir = path.join(
    targetRoot,
    sanitizeName(book.author || "Auteur inconnu"),
    sanitizeName(book.title || "Sans titre")
  );
  ensureDir(targetDir);

  for (const fileName of files) {
    const ext = getExt(fileName);
    if (!EXPORTABLE_EXTS.has(ext)) continue;

    const source = path.join(book.folder_path, fileName);
    const dest = path.join(targetDir, sanitizeName(fileName));

    if (!fs.existsSync(source)) {
      skipped.push({ fileName, reason: "source introuvable" });
      continue;
    }

    fs.copyFileSync(source, dest);
    copied.push(dest);
  }

  return { copied, skipped };
}

function profileVisibility(profile) {
  const row = db.prepare("SELECT styles,categories,is_admin FROM charly_profiles WHERE name=?").get(profile);
  if (!row) return {admin:false,styles:[],categories:[]};
  return {admin:!!row.is_admin,styles:parseJsonArray(row.styles),categories:parseJsonArray(row.categories)};
}
function isVisibleToProfile(book, profile) {
  const visibility=profileVisibility(profile);
  if (visibility.admin) return true;
  if (!visibility.styles.length) return false; // Aucun style coché : aucune lecture autorisée.
  const style=book.type==='bd'?book.bd_style:book.book_style;
  return visibility.styles.includes(style) && (!ADULT_RESTRICTED_PROFILES.includes(profile) || book.category!=='adultes') && !book.hidden;
}
function isAdminProfile(profile) {
  return !!db.prepare("SELECT 1 FROM charly_profiles WHERE name=? AND is_admin=1").get(profile);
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
for(const n of PROFILES)db.prepare('INSERT OR IGNORE INTO charly_profiles(name) VALUES(?)').run(n);
db.prepare('UPDATE charly_profiles SET is_admin=1 WHERE name=?').run(ADMIN_PROFILE);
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
refreshProfiles();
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
if (!process.argv.includes("--init-db")) require("./auth-gate").installGate(app, DATA_DIR, PORT);
app.use(express.json({ limit: "2mb" }));
app.use(fileUpload({ limits: { fileSize: 8 * 1024 * 1024 }, abortOnLimit: true }));
app.use(express.static(path.join(__dirname, "public")));
require("./video-module").installVideoModule(app, DATA_DIR, { adminProfile: ADMIN_PROFILE, profiles: () => PROFILES });

// Réglages visuels persistants et partagés entre livres et vidéos.
db.exec(`CREATE TABLE IF NOT EXISTS ui_preferences (
  profile TEXT PRIMARY KEY, theme TEXT NOT NULL DEFAULT 'clair',
  density TEXT NOT NULL DEFAULT 'confort', text_size TEXT NOT NULL DEFAULT 'normal',
  updated_at TEXT DEFAULT CURRENT_TIMESTAMP
)`);
const UI_OPTIONS = { theme: ['clair','sombre','sepia'], density: ['confort','compact'], textSize: ['normal','grand','tres-grand'] };
app.get('/api/ui-preferences', (req,res) => {
  const profile = safe(req.query.profile || '');
  if (!PROFILES.includes(profile)) return res.status(400).json({ok:false,error:'Profil inconnu'});
  const row=db.prepare('SELECT theme,density,text_size FROM ui_preferences WHERE profile=?').get(profile);
  res.json({ok:true,profile,preferences:{theme:row?.theme||'clair',density:row?.density||'confort',textSize:row?.text_size||'normal'}});
});
app.post('/api/ui-preferences',(req,res)=>{
  const profile=safe(req.body?.profile||'');
  const p=req.body?.preferences;
  if(!PROFILES.includes(profile)||!p||typeof p!=='object'||Object.keys(UI_OPTIONS).some(k=>!UI_OPTIONS[k].includes(p[k])))
    return res.status(400).json({ok:false,error:'Préférences ou profil invalides'});
  db.prepare(`INSERT INTO ui_preferences(profile,theme,density,text_size) VALUES(?,?,?,?)
    ON CONFLICT(profile) DO UPDATE SET theme=excluded.theme,density=excluded.density,text_size=excluded.text_size,updated_at=CURRENT_TIMESTAMP`)
    .run(profile,p.theme,p.density,p.textSize);
  res.json({ok:true});
});


app.get('/api/charly/profiles',(req,res)=>res.json({profiles:db.prepare('SELECT * FROM charly_profiles ORDER BY name COLLATE NOCASE').all().map(r=>({name:r.name,birthDate:r.birth_date,ageGroup:ageGroup(r.birth_date)||'à renseigner',categories:parseJsonArray(r.categories),styles:parseJsonArray(r.styles),isAdmin:!!r.is_admin})),categories:getCategories(),styles:allStyles(),bdStyles:BD_STYLES,bookStyles:db.prepare("SELECT DISTINCT book_style FROM books WHERE type='livre' AND trim(COALESCE(book_style,''))!='' ORDER BY book_style COLLATE NOCASE").all().map(r=>r.book_style)}));
app.post('/api/charly/profiles',(req,res)=>{try{
 assertAdmin(safe(req.body.profile||''));const old=safe(req.body.oldName||'').trim(),name=safe(req.body.name||'').trim(),birth=safe(req.body.birthDate||'').trim();
 if(!name||name.length>60||/[\\/]/.test(name))throw Error('Prénom invalide');if(!birth)throw Error('Date de naissance obligatoire');ageGroup(birth);
 if(old===ADMIN_PROFILE&&name!==ADMIN_PROFILE)throw Error('Administrateur principal protégé');
 const cats=allowedArray(req.body.categories,getCategories()),styles=allowedArray(req.body.styles,allStyles());
 const adminFlag=name===ADMIN_PROFILE||req.body.isAdmin===true?1:0;
 db.transaction(()=>{
  if(old&&old!==name){if(!db.prepare('SELECT 1 FROM charly_profiles WHERE name=?').get(old))throw Error('Profil introuvable');
   if(db.prepare('SELECT 1 FROM charly_profiles WHERE name=?').get(name))throw Error('Prénom déjà utilisé');
   for(const table of ['ratings','profile_settings','ui_preferences','charly_reading','charly_reading_log','charly_year_plan'])db.prepare(`UPDATE ${table} SET profile=? WHERE profile=?`).run(name,old);
   db.prepare('UPDATE charly_profiles SET name=? WHERE name=?').run(name,old);
  }
  db.prepare(`INSERT INTO charly_profiles(name,birth_date,categories,styles,is_admin) VALUES(?,?,?,?,?) ON CONFLICT(name) DO UPDATE SET birth_date=excluded.birth_date,categories=excluded.categories,styles=excluded.styles,is_admin=excluded.is_admin`).run(name,birth,JSON.stringify(cats),JSON.stringify(styles),adminFlag);
 })();refreshProfiles();res.json({ok:true,ageGroup:ageGroup(birth)});
 }catch(e){res.status(400).json({error:e.message});}});
app.delete('/api/charly/profiles/:name',(req,res)=>{try{assertAdmin(safe(req.query.profile||''));const name=req.params.name;
 if(name===ADMIN_PROFILE)throw Error('Administrateur protégé');
 if(!db.prepare('SELECT 1 FROM charly_profiles WHERE name=?').get(name))return res.status(404).json({error:'Profil introuvable'});
 db.prepare('DELETE FROM charly_profiles WHERE name=?').run(name);refreshProfiles();res.json({ok:true,ratingsPreserved:true});
 }catch(e){res.status(400).json({error:e.message});}});
app.get('/api/charly/authors',(req,res)=>{const q=safe(req.query.q||'').trim();const rows=db.prepare(`SELECT author,COUNT(*) total FROM books WHERE trim(author)!='' ${q?'AND author LIKE ?':''} GROUP BY author ORDER BY total DESC,author COLLATE NOCASE LIMIT 300`).all(...(q?['%'+q+'%']:[]));const cats=db.prepare('SELECT category FROM charly_author_categories WHERE author=?');res.json({authors:rows.map(r=>({...r,categories:cats.all(r.author).map(x=>x.category)})),categories:getCategories()});});
app.post('/api/charly/authors',(req,res)=>{try{assertAdmin(safe(req.body.profile||''));const author=safe(req.body.author||'').trim();
 if(!db.prepare('SELECT 1 FROM books WHERE author=?').get(author))return res.status(404).json({error:'Auteur introuvable'});
 const cats=allowedArray(req.body.categories,getCategories());db.transaction(()=>{db.prepare('DELETE FROM charly_author_categories WHERE author=?').run(author);const ins=db.prepare('INSERT INTO charly_author_categories(author,category) VALUES(?,?)');cats.forEach(cat=>ins.run(author,cat));if(req.body.applyToBooks===true&&cats.length===1)db.prepare('UPDATE books SET category=?,updated_at=CURRENT_TIMESTAMP WHERE author=?').run(cats[0],author);})();res.json({ok:true});
 }catch(e){res.status(400).json({error:e.message});}});
app.get('/api/charly/series-audit',(req,res)=>{const q=safe(req.query.q||'').trim();const rows=db.prepare(`SELECT id,title,series,series_index,type FROM books WHERE hidden=0 AND trim(series)!='' ${q?'AND series LIKE ?':''} ORDER BY series COLLATE NOCASE`).all(...(q?['%'+q+'%']:[]));const grouped=new Map();for(const b of rows){if(!grouped.has(b.series))grouped.set(b.series,[]);grouped.get(b.series).push(b);}const expected=new Map(db.prepare('SELECT series,expected_volumes FROM charly_series_expected').all().map(r=>[r.series,r.expected_volumes]));const series=[...grouped].map(([name,items])=>{const nums=items.map(b=>Number(String(b.series_index||'').replace(',','.'))).filter(n=>Number.isInteger(n)&&n>0&&n<=1000);const owned=[...new Set(nums)].sort((a,b)=>a-b);const max=expected.get(name)??Math.max(0,...owned);const missing=Array.from({length:max},(_,i)=>i+1).filter(n=>!owned.includes(n));return {name,total:items.length,owned,missing,duplicates:owned.filter(n=>nums.filter(v=>v===n).length>1),expected:expected.get(name)??null,complete:expected.has(name)&&!missing.length,unnumbered:items.length-nums.length,items};});res.json({series,total:series.length});});
app.post('/api/charly/series-audit/volume',(req,res)=>{try{
 assertAdmin(safe(req.body.profile||''));
 const id=safe(req.body.id||''),volume=String(req.body.volume??'').trim().replace(',','.');
 if(!/^\d+(?:\.\d+)?$/.test(volume)||Number(volume)<=0||Number(volume)>1000)throw Error('Numéro de tome invalide');
 const row=db.prepare('SELECT id FROM books WHERE id=?').get(id);
 if(!row)return res.status(404).json({error:'Livre introuvable'});
 db.prepare('UPDATE books SET series_index=?,updated_at=CURRENT_TIMESTAMP WHERE id=?').run(volume,id);
 res.json({ok:true});
 }catch(e){res.status(e.status||400).json({error:e.message});}});
app.post('/api/charly/series-audit/expected',(req,res)=>{try{assertAdmin(safe(req.body.profile||''));const name=safe(req.body.series||'').trim(),n=Number(req.body.expected);if(!name||!Number.isInteger(n)||n<0||n>1000)throw Error('Nombre de tomes invalide');db.prepare('INSERT INTO charly_series_expected(series,expected_volumes) VALUES(?,?) ON CONFLICT(series) DO UPDATE SET expected_volumes=excluded.expected_volumes').run(name,n);res.json({ok:true});}catch(e){res.status(400).json({error:e.message});}});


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
    const tx=db.transaction(()=>{
      const stmt=db.prepare('UPDATE books SET author=?,updated_at=CURRENT_TIMESTAMP WHERE author=?');
      const updateKey=db.prepare('UPDATE books SET search_key=? WHERE id=?');
      let changed=0;
      for(const source of sources){
        changed+=stmt.run(target,source).changes;
        const tags=db.prepare('SELECT category FROM charly_author_categories WHERE author=?').all(source);
        for(const t of tags)db.prepare('INSERT OR IGNORE INTO charly_author_categories(author,category) VALUES(?,?)').run(target,t.category);
        db.prepare('DELETE FROM charly_author_categories WHERE author=?').run(source);
      }
      for(const b of db.prepare('SELECT * FROM books WHERE author=?').all(target))updateKey.run(buildSearchKey(b),b.id);
      return changed;
    });
    res.json({ok:true,changed:tx()});
  } catch(e){res.status(400).json({error:e.message});}
});
app.get('/api/charly/sync-status',(req,res)=>{
 const rows=db.prepare('SELECT id,folder_path,cover_path,calibre_id FROM books').all();
 res.json({total:rows.length,staleCalibre:db.prepare('SELECT count(*) AS n FROM books WHERE stale_calibre=1').get().n,missingFolders:rows.filter(b=>!fs.existsSync(b.folder_path)).length,missingCovers:rows.filter(b=>!b.cover_path||!fs.existsSync(b.cover_path)).length,linkedCalibre:rows.filter(b=>b.calibre_id!=null).length});
});
app.get("/api/config", (req, res) => {
  const bookStyles = db.prepare("SELECT DISTINCT book_style AS value FROM books WHERE type = 'livre' AND trim(COALESCE(book_style, '')) != '' ORDER BY book_style COLLATE NOCASE ASC").all().map(r => r.value);
  res.json({ root: CALIBRE_ROOT, exportRoot: EXPORT_ROOT, profiles: PROFILES, adminProfile: ADMIN_PROFILE, adminProfiles: db.prepare('SELECT name FROM charly_profiles WHERE is_admin=1').all().map(r=>r.name), categories: getCategories(), types: TYPES, bdStyles: BD_STYLES, bookStyles, adultRestrictedProfiles: ADULT_RESTRICTED_PROFILES, childConfigurableProfiles: CHILD_CONFIGURABLE_PROFILES });
});

app.post("/api/scan", (req, res) => {
  try {
    const count = scanLibrary();
    res.json({ ok: true, count });
  } catch (err) {
    res.status(500).json({ ok: false, error: err.message });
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
    res.status(err.status || 500).json({ ok:false, error:err.message });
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
    res.status(err.status || 500).json({ ok:false, error:err.message });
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
    res.status(err.status || 500).json({ok:false,error:err.message});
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
    res.status(err.status || 500).json({ok:false,error:err.message});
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
    res.status(err.status || 500).json({ok:false,error:err.message});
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
    res.status(err.status || 500).json({ ok: false, error: err.message });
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
    res.status(500).json({ ok: false, error: err.message });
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
      const response = await fetch(url, { headers: { "User-Agent": "BibliothequeCharly/5.6 (local library cover lookup)" }, signal: AbortSignal.timeout(8000) });
      diagnostics.push({ url, status: response.status, ok: response.ok });
      if (!response.ok) continue;
      const data = await response.json();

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
      const r = await fetch(direct, { signal: AbortSignal.timeout(8000) });
      const bytes = Number(r.headers.get('content-length') || 0);
      diagnostics.push({ url: direct, status: r.status, ok: r.ok });
      if (r.ok && (!bytes || bytes >= 5000) && (r.headers.get('content-type') || '').startsWith('image/'))
        addCandidate({source:'Open Library ISBN',title:book.title,author:book.author,imageUrl:direct,score:100,isbn});
      await r.body?.cancel();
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
  const response = await fetch(imageUrl, { headers: { "User-Agent": "BibliothequeCharly/2.0" } });
  if (!response.ok) throw new Error(`Téléchargement de couverture impossible (${response.status})`);
  const type = (response.headers.get("content-type") || "image/jpeg").split(";")[0].toLowerCase();
  const ext = type.includes("png") ? ".png" : type.includes("webp") ? ".webp" : ".jpg";
  const buffer = Buffer.from(await response.arrayBuffer());
  if (buffer.length < 5000) throw new Error("Image de couverture invalide");
  const destPath = path.join(book.folder_path, `cover${ext}`);
  fs.writeFileSync(destPath, buffer);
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
    res.status(err.status || 500).json({ ok: false, error: err.message });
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
    res.status(err.status || 500).json({ ok: false, error: err.message });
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
    res.status(err.status || 500).json({ ok: false, error: err.message });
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

    const destPath = path.join(book.folder_path, "cover" + ext);
    await cover.mv(destPath);

    db.prepare("UPDATE books SET cover_path = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?").run(destPath, bookId);

    res.json({ ok: true, coverUrl: `/cover/${encodeURIComponent(bookId)}?v=${Date.now()}` });
  } catch (err) {
    console.error(err);
    res.status(500).json({ ok: false, error: err.message });
  }
});


// v5.3 — résumé en lecture seule, extraction OPF/EPUB à la demande et cache SQLite.
db.exec(`CREATE TABLE IF NOT EXISTS charly_book_summaries (
 book_id TEXT PRIMARY KEY, source TEXT NOT NULL DEFAULT '', stamp TEXT NOT NULL DEFAULT '',
 summary TEXT NOT NULL DEFAULT '', updated_at TEXT DEFAULT CURRENT_TIMESTAMP
)`);
const summaryExtractor = String.raw`
import sys, zipfile, xml.etree.ElementTree as ET, html, re
from pathlib import Path

def description(data):
    try:
        root=ET.fromstring(data)
        for element in root.iter():
            if element.tag.split('}')[-1].lower() in ('description','comments'):
                text=' '.join(''.join(element.itertext()).split())
                if text:
                    text=re.sub(r'<[^>]*>', ' ', html.unescape(text))
                    text=' '.join(text.split())
                    if text: return text[:30000]
    except (ET.ParseError, UnicodeError): pass
    return ''

source=Path(sys.argv[1]); result=''
if source.suffix.lower()=='.opf':
    result=description(source.read_bytes())
elif source.suffix.lower()=='.epub':
    with zipfile.ZipFile(source) as z:
        if len(z.infolist())>15000: raise ValueError('EPUB trop volumineux en nombre de fichiers')
        opf=None
        try:
            c=ET.fromstring(z.read('META-INF/container.xml'))
            opf=next((x.attrib.get('full-path') for x in c.iter() if x.tag.split('}')[-1]=='rootfile'),None)
        except (KeyError, ET.ParseError): pass
        if opf:
            info=z.getinfo(opf)
            if info.file_size<=4000000: result=description(z.read(opf))
print(result)
`;
app.get('/api/books/:id/summary',(req,res)=>{
 try {
  const book=db.prepare('SELECT id,folder_path,files,category,type,bd_style,book_style,hidden FROM books WHERE id=?').get(req.params.id);
  if(!book)return res.status(404).json({error:'Livre introuvable'});
  const profile=safe(req.query.profile||ADMIN_PROFILE);
  if(!PROFILES.includes(profile))return res.status(403).json({error:'Profil inconnu'});
  if(!isVisibleToProfile(book,profile))return res.status(403).json({error:'Accès restreint'});
  const folder=book.folder_path;
  const candidates=[path.join(folder,'metadata.opf'),...parseJsonArray(book.files).filter(f=>String(f).toLowerCase().endsWith('.epub')).map(f=>path.isAbsolute(f)?f:path.join(folder,f))];
  let summary='',source='';
  for(const file of candidates){
   try {
    if(!fs.statSync(file).isFile())continue;
    const stat=fs.statSync(file),stamp=`${stat.size}:${stat.mtimeMs}`;
    const cached=db.prepare('SELECT summary FROM charly_book_summaries WHERE book_id=? AND source=? AND stamp=?').get(book.id,file,stamp);
    if(cached){summary=cached.summary;source=file;}
    else {
     summary=execFileSync('python3',['-c',summaryExtractor,file],{encoding:'utf8',timeout:6000,maxBuffer:1024*1024}).trim();
     db.prepare(`INSERT INTO charly_book_summaries(book_id,source,stamp,summary) VALUES(?,?,?,?)
      ON CONFLICT(book_id) DO UPDATE SET source=excluded.source,stamp=excluded.stamp,summary=excluded.summary,updated_at=CURRENT_TIMESTAMP`).run(book.id,file,stamp,summary);
     source=file;
    }
    if(summary)break;
   } catch(e){ console.warn('Résumé non disponible',path.basename(file),e.message); }
  }
  res.json({summary,available:!!summary,source:source.toLowerCase().endsWith('.epub')?'EPUB':source?'Calibre OPF':null});
 }catch(e){res.status(500).json({error:'Lecture du résumé impossible'});}
});


// v7.2 : outils de qualité éditoriale (aucune modification sans confirmation).
function charlySeriesNumber(value) { const n=Number(String(value||'').replace(',','.')); return Number.isFinite(n)&&n>0?n:null; }
function charlySeriesTitle(book) {
 const series=String(book.series||'').trim(), volume=charlySeriesNumber(book.series_index);
 if(!series||volume===null)return null;
 let title=String(book.title||'').trim();
 const esc=series.replace(/[.*+?^${}()|[\]\\]/g,'\\$&');
 title=title.replace(new RegExp('^'+esc+'\\s*[-–—:,.]*\\s*(?:tome|volume|vol\\.?|t\\.?)?\\s*'+String(volume).replace('.','[.,]')+'\\s*[-–—:,.]*\\s*','i'),'').trim();
 title=title.replace(/^(?:tome|volume|vol\.?|t\.?)\s*\d+(?:[.,]\d+)?\s*[-–—:,.]*\s*/i,'').trim();
 return `${series} - ${volume} - ${title||'Sans sous-titre'}`;
}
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
 }catch(e){res.status(e.status||403).json({error:e.message});}
});
app.get('/api/admin/quality/series-titles',(req,res)=>{
 try{assertAdmin(safe(req.query.profile||''));const rows=db.prepare("SELECT id,title,series,series_index,author FROM books WHERE hidden=0 AND trim(series)!='' AND trim(series_index)!='' ORDER BY series COLLATE NOCASE,CAST(REPLACE(series_index,',','.') AS REAL)").all();
 const changes=rows.map(b=>({...b,proposed:charlySeriesTitle(b)})).filter(b=>b.proposed&&b.proposed!==b.title);
 res.json({ok:true,total:changes.length,items:changes.slice(0,500),truncated:changes.length>500});
 }catch(e){res.status(e.status||403).json({error:e.message});}
});
app.post('/api/admin/quality/series-titles/apply',(req,res)=>{
 try{assertAdmin(safe(req.body.profile||''));const ids=req.body.ids;
 if(!Array.isArray(ids)||ids.length>500||ids.some(id=>typeof id!=='string'))return res.status(400).json({error:'Sélection invalide (500 maximum)'});
 const get=db.prepare('SELECT id,title,series,series_index FROM books WHERE id=?');const update=db.prepare('UPDATE books SET title=?,updated_at=CURRENT_TIMESTAMP WHERE id=? AND title=?');
 const changed=db.transaction(()=>{let count=0;for(const id of [...new Set(ids)]){const b=get.get(id);if(!b)continue;const title=charlySeriesTitle(b);if(title&&title!==b.title){const result=update.run(title,id,b.title);if(result.changes){rebuildBookSearchKey(id);count++;}}}return count;})();
 res.json({ok:true,changed});
 }catch(e){res.status(e.status||403).json({error:e.message});}
});

// Kindle USB (stockage de masse) : transfert direct MOBI, sans Calibre lancé.
const KINDLE_MOUNT_PREFIXES = envList('KINDLE_MOUNT_PREFIXES', ['/run/media/', '/media/']).map(p => p.endsWith('/') ? p : p + '/');
function kindleMounts() {
  let mounts = [];
  try {
    const lines = fs.readFileSync('/proc/mounts', 'utf8').split('\n');
    for (const line of lines) {
      const parts = line.split(' ');
      if (parts.length < 4) continue;
      const mount = parts[1].replace(/\\040/g, ' ');
      const prefix = KINDLE_MOUNT_PREFIXES.find(p => mount.startsWith(p));
      if (!prefix || !['vfat','exfat','fuseblk'].includes(parts[2])) continue;
      if (!fs.existsSync(path.join(mount, 'documents'))) continue;
      const name = path.basename(mount);
      if (!/kindle/i.test(name)) continue;
      const real = fs.realpathSync(mount);
      if (!real.startsWith(prefix)) continue;
      mounts.push({ mount: real, name, destination: path.join(real,'documents') });
    }
  } catch (e) { console.error('Kindle detection:', e.message); }
  return mounts;
}
function kindleDevice() { return kindleMounts()[0] || null; }
function kindleBookSource(book) {
  const root = fs.realpathSync(CALIBRE_ROOT);
  const folder = fs.realpathSync(book.folder_path);
  if (!folder.startsWith(root + path.sep)) throw new Error('Dossier du livre hors bibliothèque Calibre');
  const files = parseJsonArray(book.files);
  const mobi = files.find(f => typeof f === 'string' && path.basename(f) === f && /\.mobi$/i.test(f));
  if (!mobi) return null;
  const full = path.join(folder, mobi);
  if (!fs.statSync(full).isFile()) throw new Error('Fichier MOBI absent');
  const real = fs.realpathSync(full);
  if (!real.startsWith(folder + path.sep)) throw new Error('Fichier hors dossier du livre');
  return real;
}
// Read-only Kindle inventory. Never touch .sdr, Calibre metadata or device system files.
function kindleNormalize(value) {
  return String(value || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '')
    .toLowerCase().replace(/\.[a-z0-9]{2,5}$/i, '')
    .replace(/_[0-9a-f]{8}-[0-9a-f-]{27,}$/i, '')
    .replace(/\s*\(\d+\)\s*$/, '')
    .replace(/[^a-z0-9]+/g, ' ').trim().replace(/\s+/g, ' ');
}
function kindleInventory(device) {
  const docs = fs.realpathSync(device.destination);
  const stack = [{dir:docs,depth:0}];
  const files=[];
  while(stack.length && files.length<15000) {
    const {dir,depth}=stack.pop();
    for(const ent of fs.readdirSync(dir,{withFileTypes:true})) {
      if(ent.name.startsWith('.') || ent.isSymbolicLink()) continue;
      const full=path.join(dir,ent.name);
      if(ent.isDirectory()) {if(depth<5 && !/\.sdr$/i.test(ent.name)) stack.push({dir:full,depth:depth+1});continue;}
      if(!ent.isFile() || !/\.(mobi|azw3?|pdf)$/i.test(ent.name)) continue;
      const st=fs.statSync(full);
      files.push({name:ent.name,format:path.extname(ent.name).slice(1).toUpperCase(),
        relativePath:path.relative(docs,full),bytes:st.size,
        title:ent.name.replace(/\.[^.]+$/,'').replace(/_[0-9a-f]{8}-[0-9a-f-]{27,}$/i,'')});
    }
  }
  return files;
}
app.get('/api/kindle/books', (req,res)=>{
  const profile=safe(req.query.profile || '');
  if(!db.prepare('SELECT 1 FROM charly_profiles WHERE name=?').get(profile)) return res.status(403).json({error:'Profil inconnu'});
  const device=kindleDevice();
  if(!device) return res.json({connected:false,items:[],count:0});
  try {
    const books=db.prepare('SELECT * FROM books WHERE hidden=0').all().filter(b=>isVisibleToProfile(b,profile));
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
    }).sort((a,b)=>a.title.localeCompare(b.title,'fr'));
    res.json({connected:true,name:device.name,count:items.length,matched:items.filter(x=>x.bookId).length,items});
  } catch(e) {console.error('Inventaire Kindle',e);res.status(500).json({error:'Lecture du Kindle impossible'});}
});
app.get('/api/kindle/status', (req, res) => {
  const device = kindleDevice();
  if (!device) return res.json({connected:false, message:'Aucun Kindle USB monté'});
  try {
    const stat = fs.statfsSync(device.destination);
    res.json({connected:true, name:device.name, freeBytes:stat.bavail * stat.bsize, writable: (()=>{try{fs.accessSync(device.destination,fs.constants.W_OK);return true;}catch{return false;}})()});
  } catch(e) {res.status(500).json({connected:false,error:e.message});}
});
app.post('/api/kindle/send', (req,res) => {
  const profile = safe(req.body?.profile || '');
  const ids = Array.isArray(req.body?.bookIds) ? req.body.bookIds : [req.body?.bookId];
  if (!db.prepare('SELECT 1 FROM charly_profiles WHERE name=?').get(profile)) return res.status(403).json({error:'Profil inconnu'});
  if (ids.length < 1 || ids.length > 100 || ids.some(id => typeof id !== 'string' || id.length > 300)) return res.status(400).json({error:'Sélection invalide (100 livres maximum)'});
  const device = kindleDevice();
  if (!device) return res.status(409).json({error:'Aucun Kindle USB monté'});
  const results=[];
  for (const id of [...new Set(ids)]) {
    let destination;
    try {
      const book=db.prepare('SELECT * FROM books WHERE id=?').get(id);
      if (!book || !isVisibleToProfile(book,profile)) {results.push({id,status:'error',message:'Livre absent ou non autorisé'});continue;}
      const source=kindleBookSource(book);
      if (!source) {results.push({id,status:'unsupported',message:'Pas de fichier MOBI pour ce livre'});continue;}
      const name=path.basename(source).replace(/[\\/\x00-\x1f]/g,'_');
      const author=sanitizeName(book.author || 'Auteur inconnu').slice(0,100);
      const authorDir=path.join(device.destination,author);
      if (!fs.existsSync(authorDir)) fs.mkdirSync(authorDir,{recursive:false});
      const realAuthor=fs.realpathSync(authorDir);
      if (!realAuthor.startsWith(device.destination + path.sep)) throw new Error('Destination non autorisée');
      destination=path.join(realAuthor,name);
      if (fs.existsSync(destination)) {results.push({id,status:'exists',message:'Déjà présent',file:name});continue;}
      const size=fs.statSync(source).size;
      const space=fs.statfsSync(realAuthor);
      if (space.bavail * space.bsize < size + 1048576) throw new Error('Espace libre insuffisant');
      // wx : ne jamais écraser un livre existant. Nettoyage si copie incomplète.
      try {fs.copyFileSync(source,destination,fs.constants.COPYFILE_EXCL);}
      catch(e) {if(fs.existsSync(destination) && fs.statSync(destination).size !== size) fs.rmSync(destination,{force:true});throw e;}
      if (fs.statSync(destination).size !== size) {fs.rmSync(destination,{force:true});throw new Error('Copie incomplète');}
      results.push({id,status:'sent',file:name,bytes:size});
    } catch(e) {results.push({id,status:'error',message:e.code==='EEXIST'?'Déjà présent':e.message});}
  }
  res.json({ok:true,results});
});

// Index global des séries/auteurs : indépendant de la pagination du catalogue.
app.get('/api/discovery', (req, res) => {
  try {
    const profile = safe(req.query.profile || ADMIN_PROFILE);
    const mode = safe(req.query.mode || 'series');
    if (!['series','authors'].includes(mode)) return res.status(400).json({error:'Mode invalide'});
    const type = safe(req.query.type || '');
    if (type && !['livre','bd'].includes(type)) return res.status(400).json({error:'Type invalide'});
    const vis = profileVisibility(profile);
    const column = mode === 'series' ? 'b.series' : 'b.author';
    const where = ['b.hidden=0',`trim(coalesce(${column},'')) != ''`];
    const params={profile};
    if (!vis.admin) {
      if (!vis.styles.length) return res.json({items:[]});
      where.push(`(CASE WHEN b.type='bd' THEN b.bd_style ELSE b.book_style END) IN (${vis.styles.map((_,i)=>'@style'+i).join(',')})`);
      vis.styles.forEach((style,i)=>params['style'+i]=style);
    }
    if (ADULT_RESTRICTED_PROFILES.includes(profile)) where.push("b.category != 'adultes'");
    if (type) {where.push('b.type=@type');params.type=type;}
    const rows=db.prepare(`SELECT ${column} AS name, COUNT(*) AS count,
      SUM(CASE WHEN coalesce(r.read,0)=0 THEN 1 ELSE 0 END) AS unread
      FROM books b LEFT JOIN charly_reading_stars r ON r.book_id=b.id AND r.profile=@profile
      WHERE ${where.join(' AND ')} GROUP BY ${column}
      ORDER BY ${column} COLLATE NOCASE ASC LIMIT 5000`).all(params);
    res.json({items:rows});
  }catch(e){res.status(500).json({error:e.message});}
});

app.get("/api/books", (req, res) => {
  const q = normalize(req.query.q || "");
  const type = cleanType(req.query.type || "");
  const rawType = safe(req.query.type || "");
  const category = cleanCategory(req.query.category || "");
  const rawCategory = safe(req.query.category || "");
  const bdStyle = cleanBdStyle(req.query.bdStyle || "");
  const rawBdStyle = safe(req.query.bdStyle || "");
  const profile = safe(req.query.profile || ADMIN_PROFILE);
  const readFilter = safe(req.query.readFilter || "");
  const duplicateFilter = req.query.duplicates === "1";
  const fileFormat = safe(req.query.fileFormat || "").toLowerCase();
  const showHidden = req.query.showHidden === "1" && isAdminProfile(profile);
  let sort = safe(req.query.sort || "title");
  if (rawType === "bd" && sort === "title") sort = "series";
  const limit = Math.min(parseInt(req.query.limit || "250", 10), 1000);
  const offset = Math.max(parseInt(req.query.offset || "0", 10), 0);

  const where = [];
  const params = { profile, limit, offset };

  if (!showHidden) where.push("b.hidden = 0");
  const visibility=profileVisibility(profile);
  if (!visibility.admin) {
    if (!visibility.styles.length) where.push('1=0');
    else {
      where.push("(CASE WHEN b.type='bd' THEN b.bd_style ELSE b.book_style END) IN ("+visibility.styles.map((_,i)=>'@allowedStyle'+i).join(',')+")");
      visibility.styles.forEach((style,i)=>{params['allowedStyle'+i]=style;});
    }
  }


  if (ADULT_RESTRICTED_PROFILES.includes(profile)) {
    where.push("b.category != 'adultes'");
  }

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
  if (rawBdStyle) {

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
  if (!duplicateFilter) {
    // ISBN identique = une seule fiche visible, sans supprimer les fichiers ni les notes.
    // Privilégier une fiche ayant une couverture valide et un identifiant Calibre.
    where.push(`(COALESCE(b.isbn,'') = '' OR b.id = (
      SELECT d.id FROM books d
      WHERE d.isbn = b.isbn AND d.hidden = 0
      ORDER BY CASE WHEN COALESCE(d.cover_path,'') != '' THEN 0 ELSE 1 END,
               CASE WHEN d.calibre_id IS NOT NULL THEN 0 ELSE 1 END, d.id
      LIMIT 1))`);
  }
  if (duplicateFilter) {
    where.push(`EXISTS (
      SELECT 1 FROM books d
      WHERE d.id != b.id
        AND ((COALESCE(b.isbn,'') != '' AND d.isbn=b.isbn) OR (COALESCE(b.isbn,'') = '' AND d.type = b.type
        AND lower(trim(d.title)) = lower(trim(b.title))
        AND lower(trim(d.author)) = lower(trim(b.author))
        AND lower(trim(d.series)) = lower(trim(b.series))
        AND lower(trim(d.series_index)) = lower(trim(b.series_index))))
    )`);
  }

  const orderBy = {
    title: "b.title COLLATE NOCASE ASC",
    category: "b.category COLLATE NOCASE ASC, b.title COLLATE NOCASE ASC",
    type: "b.type COLLATE NOCASE ASC, b.title COLLATE NOCASE ASC",
    author: "b.author COLLATE NOCASE ASC, b.title COLLATE NOCASE ASC",
    series: "b.series COLLATE NOCASE ASC, CASE WHEN b.series_index IS NULL OR b.series_index = '' THEN 999999 ELSE CAST(REPLACE(b.series_index, ',', '.') AS REAL) END ASC, b.title COLLATE NOCASE ASC",
    rating: "COALESCE(r.rating, 0) DESC, b.title COLLATE NOCASE ASC",
    added_desc: "CASE WHEN b.added_at IS NULL OR b.added_at = '' THEN 1 ELSE 0 END ASC, b.added_at DESC, b.title COLLATE NOCASE ASC",
    added_asc: "CASE WHEN b.added_at IS NULL OR b.added_at = '' THEN 1 ELSE 0 END ASC, b.added_at ASC, b.title COLLATE NOCASE ASC"
  }[sort] || "b.title COLLATE NOCASE ASC";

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
      files: parseJsonArray(row.files),
      cover_path: row.cover_path,
      folder_path: row.folder_path,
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

    if (!PROFILES.includes(profile)) {
      res.status(400).json({ ok: false, error: "Profil invalide" });
      return;
    }

    if (!ids.length) {
      res.status(400).json({ ok: false, error: "Aucun ouvrage sélectionné" });
      return;
    }

    ensureDir(EXPORT_ROOT);

    const getBook = db.prepare(`
      SELECT id, title, author, category, files, folder_path, hidden
      FROM books
      WHERE id = ?
    `);

    let copiedCount = 0;
    let skippedCount = 0;
    const exported = [];

    for (const id of ids) {
      const book = getBook.get(id);
      if (!book || book.hidden) {
        skippedCount++;
        continue;
      }

      if (ADULT_RESTRICTED_PROFILES.includes(profile) && book.category === "adultes") {
        skippedCount++;
        continue;
      }

      const result = copyExportableFiles(book, EXPORT_ROOT);
      copiedCount += result.copied.length;
      skippedCount += result.skipped.length;

      if (result.copied.length) {
        exported.push({ id: book.id, title: book.title, author: book.author, files: result.copied });
      }
    }

    res.json({ ok: true, exportRoot: EXPORT_ROOT, copiedCount, skippedCount, exported });
  } catch (err) {
    res.status(500).json({ ok: false, error: err.message });
  }
});

app.get("/api/profile-settings", (req, res) => {
  const rows = db.prepare("SELECT * FROM profile_settings").all();
  const byProfile = {};

  for (const profile of PROFILES) {
    byProfile[profile] = {
      profile,
      preferredCategory: "",
      preferredBdStyle: "",
      recommendedSeries: []
    };
  }

  for (const row of rows) {
    if (!PROFILES.includes(row.profile)) continue;
    byProfile[row.profile] = {
      profile: row.profile,
      preferredCategory: row.preferred_category || "",
      preferredBdStyle: row.preferred_bd_style || "",
      recommendedSeries: parseJsonArray(row.recommended_series)
    };
  }

  res.json({ profiles: Object.values(byProfile) });
});

app.post("/api/profile-settings", (req, res) => {
  try {
    const profile = safe(req.body.profile);
    assertAdmin(profile);

    const targetProfile = safe(req.body.targetProfile);
    if (!PROFILES.includes(targetProfile)) {
      res.status(400).json({ ok: false, error: "Profil enfant invalide" });
      return;
    }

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
    res.status(err.status || 500).json({ ok: false, error: err.message });
  }
});


app.get("/api/books/:id/recommendations", async (req, res) => {
  try {
    const id = req.params.id;
    const profile = safe(req.query.profile || ADMIN_PROFILE);
    const limit = Math.min(parseInt(req.query.limit || "12", 10), 24);
    const source = db.prepare(`SELECT id, title, author, series, series_index, type, category, bd_style, book_style, formats, files, cover_path, hidden FROM books WHERE id = ?`).get(id);
    if (!source) return res.status(404).json({ ok: false, error: "Ouvrage introuvable" });
    if (!isVisibleToProfile(source,profile)) return res.status(403).json({ok:false,error:'Ouvrage non accessible pour ce profil'});

    const settings = db.prepare("SELECT * FROM profile_settings WHERE profile = ?").get(profile);
    const manualSeries = parseJsonArray(settings?.recommended_series || "[]");
    const preferredCategory = settings?.preferred_category || "";
    const preferredStyle = settings?.preferred_bd_style || "";
    const sourceAuthors = source.series ? db.prepare("SELECT DISTINCT author FROM books WHERE series = ? AND author != ''").all(source.series).map(r => r.author) : [];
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
        AND (@restricted = 0 OR b.category != 'adultes')
      ORDER BY b.title COLLATE NOCASE ASC
    `).all({ id, profile, type: source.type, restricted: ADULT_RESTRICTED_PROFILES.includes(profile) ? 1 : 0 });

    const visibleRows=rows.filter(row=>isVisibleToProfile({...row,hidden:0},profile));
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
      source: { ...source, formats: parseJsonArray(source.formats), files: parseJsonArray(source.files), coverUrl: source.cover_path ? `/cover/${encodeURIComponent(source.id)}` : "" },
      items: grouped.map(row => ({ ...row, formats: parseJsonArray(row.formats), files: parseJsonArray(row.files), coverUrl: row.cover_path ? `/cover/${encodeURIComponent(row.id)}` : "" }))
    });
  } catch (err) {
    console.error(err);
    res.status(500).json({ ok: false, error: err.message });
  }
});


// Motif LIKE insensible aux accents : caractères spéciaux échappés, lettres non ASCII remplacées par « _ ».
const looseLike = value => String(value || '').normalize('NFC').replace(/[!%_]/g, m => '!' + m).replace(/[^\x00-\x7F]/g, '_');
app.get("/api/series/:series/books", (req, res) => {
  const series = safe(req.params.series || "").trim();
  const profile = safe(req.query.profile || ADMIN_PROFILE);

  if (!series) {
    res.status(400).json({ ok: false, error: "Série manquante" });
    return;
  }

  const rows = db.prepare(`
    SELECT
      b.id, b.title, b.author, b.series, b.series_index, b.type, b.category, b.bd_style,
      b.formats, b.files, b.cover_path, b.hidden,
      COALESCE(r.read, 0) AS read,
      COALESCE(r.rating, 0) AS rating
    FROM books b
    LEFT JOIN charly_reading_stars r ON r.book_id = b.id AND r.profile = @profile
    WHERE (b.series LIKE @seriesLike ESCAPE '!' OR b.title LIKE @titlePrefix ESCAPE '!')
      AND b.hidden = 0
      AND (@restricted = 0 OR b.category != 'adultes')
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
    profile,
    restricted: ADULT_RESTRICTED_PROFILES.includes(profile) ? 1 : 0
  });

  // Ne retenir les titres sans métadonnées de série que s'ils ont un numéro explicite.
  // Évite d'associer des livres dont le titre commence simplement par le même mot.
  const normalized = value => String(value || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/\s+/g, ' ').trim();
  const filtered = rows.filter(row => {
    if (normalized(row.series) === normalized(series)) return true;
    const suffix = String(row.title || '').slice(series.length);
    return normalized(row.title).startsWith(normalized(series) + ' ') && /^\s*(?:[-–:]\s*)?(?:tome\s*)?\d{1,3}(?=\s*(?:[-–:.«]|$|[A-ZÀÂÄÇÉÈÊËÎÏÔÖÙÛÜ]))/i.test(suffix);
  }).filter(row => isVisibleToProfile(row, profile));
  filtered.sort((a,b) => {
    const volume = row => Number(String(row.series_index || '').replace(',', '.')) || Number(String(row.title || '').slice(series.length).match(/\d{1,3}/)?.[0]) || 999999;
    return volume(a) - volume(b) || String(a.title).localeCompare(String(b.title), 'fr', {numeric:true});
  });
  res.json({
    series,
    total: filtered.length,
    items: filtered.map(row => ({
      ...row,
      formats: parseJsonArray(row.formats),
      files: parseJsonArray(row.files),
      coverUrl: row.cover_path ? `/cover/${encodeURIComponent(row.id)}` : ""
    }))
  });
});


app.get("/cover/:id", (req, res) => {
  const book = db.prepare("SELECT cover_path, folder_path FROM books WHERE id = ?").get(req.params.id);
  if (book && (!book.cover_path || !fs.existsSync(book.cover_path)) && fs.existsSync(book.folder_path)) {
    const candidate = fs.readdirSync(book.folder_path).find(f => COVER_NAMES.has(f.toLowerCase()));
    if (candidate) {
      book.cover_path = path.join(book.folder_path, candidate);
      db.prepare('UPDATE books SET cover_path=? WHERE id=?').run(book.cover_path, req.params.id);
    }
  }
  if (!book || !book.cover_path || !fs.existsSync(book.cover_path)) {
    res.status(404).end();
    return;
  }
  res.sendFile(book.cover_path);
});

app.post("/api/rating", (req, res) => {
  // Ancien format (case « lu » + étoiles), conservé pour compatibilité : écrit dans le suivi v8.
  const profile = safe(req.body.profile);
  const bookId = safe(req.body.bookId);
  const rating = Math.max(0, Math.min(5, parseInt(req.body.rating || "0", 10)));
  const read = req.body.read || rating > 0;
  if (!PROFILES.includes(profile)) {
    res.status(400).json({ ok: false, error: "Profil invalide" });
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
    res.status(err.status || 500).json({ ok: false, error: err.message });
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
    res.status(err.status || 500).json({ ok: false, error: err.message });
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
    res.status(err.status || 500).json({ ok: false, error: err.message });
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
    res.status(err.status || 500).json({ ok: false, error: err.message });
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
    res.status(err.status || 500).json({ ok: false, error: err.message });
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
    res.status(err.status || 500).json({ ok: false, error: err.message });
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
    const controller=new AbortController();
    const timer=setTimeout(()=>controller.abort(),7000);
    try{
      const r=await fetch(url,{headers:{"User-Agent":"BibliothequeCharly/2.6"},signal:controller.signal});
      const text=await r.text();
      let data={}; try{data=JSON.parse(text)}catch{}
      diagnostics.push({source,query,status:r.status,count:Array.isArray(data.items)?data.items.length:Array.isArray(data.docs)?data.docs.length:0});
      if(!r.ok) throw new Error(`HTTP ${r.status}`);
      return data;
    }finally{clearTimeout(timer);}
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
    res.status(e.status || 500).json({ ok: false, error: e.message });
  }
});

app.get("/api/books/:id/metadata-verify", async (req,res)=>{
  try{
    const book=db.prepare("SELECT * FROM books WHERE id=?").get(req.params.id);
    if(!book) return res.status(404).json({ok:false,error:"Livre introuvable"});
    if(book.type!=="livre") return res.status(400).json({ok:false,error:"Cette fonction est réservée aux livres."});
    const result=await verifyBookMetadata(book); res.json({ok:true,book,isbn:getBookIsbn(book),...result});
  }catch(e){res.status(500).json({ok:false,error:e.message});}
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
  }catch(e){res.status(e.status||500).json({ok:false,error:e.message});}
});

// v8.0 : API du suivi de lecture (fiche livre, Mes lectures).
const readingApi = readingCore.mount(app, db, { getProfiles: () => PROFILES, isAdminProfile, isVisibleToProfile });

// v7.4 : carnet de lecture famille (à lire / en cours / lus, suggestions, vue parent).
require('./family-module')(app, db, {
  getProfiles: () => PROFILES,
  isAdminProfile,
  isVisibleToProfile,
  setReading: readingApi.setReading
});

// v8.2 : page d'accueil en rangées.
require('./home-module')(app, db, { getProfiles: () => PROFILES, isVisibleToProfile });

// v8.1 : espace Gestion (vue tableau, modifications groupées, journal et annulation).
require('./admin-module')(app, db, { isAdminProfile, getCategories, BD_STYLES, normalize, rebuildBookSearchKey });

require('./reading-intelligence')(app, db, { getProfiles: () => PROFILES, isAdminProfile, isVisibleToProfile, setReading: readingApi.setReading });

// Synchronisation au démarrage et toutes les 30 minutes, sans supprimer les notes.
// Si Calibre est indisponible, scanLibrary échoue avant toute modification.
function autoSyncCalibre() {
  try { console.log('Synchronisation Calibre :', scanLibrary(), 'ouvrages'); }
  catch (err) { console.warn('Synchronisation Calibre reportée :', err.message); }
}
if (process.argv.includes("--init-db")) { console.log("Bases initialisées"); db.close(); process.exit(0); }
setImmediate(autoSyncCalibre);
const calibreSyncTimer = setInterval(autoSyncCalibre, 30 * 60 * 1000);
calibreSyncTimer.unref();

const server = app.listen(PORT, "127.0.0.1", () => {
  console.log(`Bibliothèque locale disponible : http://localhost:${PORT}`);
  console.log(`Dossier Calibre : ${CALIBRE_ROOT}`);
});

server.on("error", err => {
  if (err.code === "EADDRINUSE") {
    console.error(`Le port ${PORT} est déjà utilisé. Vérifiez avec : sudo lsof -i :${PORT}`);
    process.exit(1);
  }
  console.error("Erreur serveur :", err);
  process.exit(1);
});
