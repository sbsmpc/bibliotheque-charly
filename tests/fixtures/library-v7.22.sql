-- Schéma v7.22.0 (DDL seul, aucune donnée) extrait d'une base réelle le 2026-11-25.
CREATE TABLE IF NOT EXISTS books (
  id TEXT PRIMARY KEY,
  title TEXT NOT NULL,
  author TEXT NOT NULL,
  series TEXT DEFAULT '',
  series_index TEXT DEFAULT '',
  type TEXT DEFAULT 'unknown',
  formats TEXT DEFAULT '[]',
  files TEXT DEFAULT '[]',
  cover_path TEXT DEFAULT '',
  folder_path TEXT NOT NULL,
  search_key TEXT NOT NULL,
  updated_at TEXT DEFAULT CURRENT_TIMESTAMP
, hidden INTEGER DEFAULT 0, category TEXT DEFAULT 'tout public', bd_style TEXT DEFAULT 'autre', book_style TEXT DEFAULT '', added_at TEXT DEFAULT NULL, calibre_id INTEGER DEFAULT NULL, stale_calibre INTEGER NOT NULL DEFAULT 0, isbn TEXT NOT NULL DEFAULT '');
CREATE TABLE IF NOT EXISTS categories (
  name TEXT PRIMARY KEY,
  sort_order INTEGER DEFAULT 0,
  created_at TEXT DEFAULT CURRENT_TIMESTAMP,
  updated_at TEXT DEFAULT CURRENT_TIMESTAMP
);
CREATE TABLE IF NOT EXISTS charly_author_categories(author TEXT,category TEXT,PRIMARY KEY(author,category));
CREATE TABLE IF NOT EXISTS charly_book_summaries (
 book_id TEXT PRIMARY KEY, source TEXT NOT NULL DEFAULT '', stamp TEXT NOT NULL DEFAULT '',
 summary TEXT NOT NULL DEFAULT '', updated_at TEXT DEFAULT CURRENT_TIMESTAMP
);
CREATE TABLE IF NOT EXISTS charly_debate_events(
    id INTEGER PRIMARY KEY AUTOINCREMENT,book_id TEXT NOT NULL,event_date TEXT NOT NULL,
    notes TEXT NOT NULL DEFAULT '',created_by TEXT NOT NULL,created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP);
CREATE TABLE IF NOT EXISTS charly_debate_ratings(
    event_id INTEGER NOT NULL,profile TEXT NOT NULL,rating INTEGER NOT NULL CHECK(rating BETWEEN 1 AND 5),
    updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,PRIMARY KEY(event_id,profile));
CREATE TABLE IF NOT EXISTS charly_family_readaloud(
    book_id TEXT PRIMARY KEY,status TEXT NOT NULL CHECK(status IN ('a_lire','lu')),
    finished_at TEXT,notes TEXT NOT NULL DEFAULT '',updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP);
CREATE TABLE IF NOT EXISTS charly_parent_picks (
    child_profile TEXT NOT NULL, book_id TEXT NOT NULL, parent_profile TEXT NOT NULL,
    message TEXT NOT NULL DEFAULT '', created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY(child_profile,book_id));
CREATE TABLE IF NOT EXISTS charly_profiles(name TEXT PRIMARY KEY,birth_date TEXT DEFAULT '',categories TEXT DEFAULT '[]',styles TEXT DEFAULT '[]', is_admin INTEGER NOT NULL DEFAULT 0);
CREATE TABLE IF NOT EXISTS charly_series_expected(series TEXT PRIMARY KEY,expected_volumes INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS charly_shelf(
    profile TEXT NOT NULL, book_id TEXT NOT NULL,
    status TEXT NOT NULL CHECK(status IN ('a_lire','en_cours','lu')),
    comment TEXT NOT NULL DEFAULT '',
    started_at TEXT, finished_at TEXT,
    added_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY(profile, book_id));
CREATE TABLE IF NOT EXISTS charly_year_plan (
    profile TEXT NOT NULL, year INTEGER NOT NULL, book_id TEXT NOT NULL,
    priority INTEGER NOT NULL DEFAULT 0, note TEXT NOT NULL DEFAULT '',
    added_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP, added_by TEXT NOT NULL DEFAULT '',
    PRIMARY KEY(profile,year,book_id));
CREATE TABLE IF NOT EXISTS profile_settings (
  profile TEXT PRIMARY KEY,
  preferred_category TEXT DEFAULT '',
  preferred_bd_style TEXT DEFAULT '',
  recommended_series TEXT DEFAULT '[]',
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
CREATE TABLE IF NOT EXISTS ui_preferences (
  profile TEXT PRIMARY KEY, theme TEXT NOT NULL DEFAULT 'clair',
  density TEXT NOT NULL DEFAULT 'confort', text_size TEXT NOT NULL DEFAULT 'normal',
  updated_at TEXT DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX IF NOT EXISTS idx_charly_author ON books(author);
CREATE UNIQUE INDEX IF NOT EXISTS idx_charly_calibre_id ON books(calibre_id) WHERE calibre_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_charly_debates_date ON charly_debate_events(event_date);
CREATE INDEX IF NOT EXISTS idx_charly_isbn ON books(isbn);
CREATE INDEX IF NOT EXISTS idx_charly_parent_picks_child ON charly_parent_picks(child_profile,created_at);
CREATE INDEX IF NOT EXISTS idx_charly_series ON books(series);
CREATE INDEX IF NOT EXISTS idx_charly_shelf_profile ON charly_shelf(profile, status);
CREATE INDEX IF NOT EXISTS idx_charly_year_plan_year ON charly_year_plan(profile,year);
