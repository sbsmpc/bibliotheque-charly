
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
;
CREATE TABLE IF NOT EXISTS charly_profiles(name TEXT PRIMARY KEY,birth_date TEXT DEFAULT '',categories TEXT DEFAULT '[]',styles TEXT DEFAULT '[]');
CREATE TABLE IF NOT EXISTS charly_author_categories(author TEXT,category TEXT,PRIMARY KEY(author,category));
CREATE TABLE IF NOT EXISTS charly_series_expected(series TEXT PRIMARY KEY,expected_volumes INTEGER NOT NULL);
CREATE INDEX IF NOT EXISTS idx_charly_series ON books(series);
CREATE INDEX IF NOT EXISTS idx_charly_author ON books(author);
CREATE TABLE IF NOT EXISTS ui_preferences (
  profile TEXT PRIMARY KEY, theme TEXT NOT NULL DEFAULT 'clair',
  density TEXT NOT NULL DEFAULT 'confort', text_size TEXT NOT NULL DEFAULT 'normal',
  updated_at TEXT DEFAULT CURRENT_TIMESTAMP
);
CREATE TABLE IF NOT EXISTS charly_book_summaries (
 book_id TEXT PRIMARY KEY, source TEXT NOT NULL DEFAULT '', stamp TEXT NOT NULL DEFAULT '',
 summary TEXT NOT NULL DEFAULT '', updated_at TEXT DEFAULT CURRENT_TIMESTAMP
);
ALTER TABLE charly_profiles ADD COLUMN is_admin INTEGER NOT NULL DEFAULT 0;

    CREATE TABLE IF NOT EXISTS charly_meta(key TEXT PRIMARY KEY, value TEXT, updated_at TEXT DEFAULT CURRENT_TIMESTAMP);
    CREATE TABLE IF NOT EXISTS charly_reading(
      profile TEXT NOT NULL, book_id TEXT NOT NULL,
      status TEXT NOT NULL CHECK(status IN ('envie','en_cours','lu','abandonne')),
      appreciation TEXT CHECK(appreciation IS NULL OR appreciation IN ('adore','bien','moyen','pas_aime')),
      comment TEXT NOT NULL DEFAULT '',
      started_at TEXT, finished_at TEXT,
      added_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
      updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
      PRIMARY KEY(profile, book_id));
    CREATE INDEX IF NOT EXISTS idx_charly_reading_status ON charly_reading(profile, status);
    CREATE INDEX IF NOT EXISTS idx_charly_reading_book ON charly_reading(book_id);
    CREATE TABLE IF NOT EXISTS charly_reading_log(
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      profile TEXT NOT NULL, book_id TEXT NOT NULL,
      finished_at TEXT,
      created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP);
    CREATE INDEX IF NOT EXISTS idx_charly_reading_log ON charly_reading_log(profile, book_id);
    DROP VIEW IF EXISTS charly_reading_stars;
    CREATE VIEW charly_reading_stars AS
      SELECT profile, book_id,
             CASE WHEN status='lu' THEN 1 ELSE 0 END AS read,
             CASE appreciation WHEN 'adore' THEN 5 WHEN 'bien' THEN 4 WHEN 'moyen' THEN 3 WHEN 'pas_aime' THEN 1 ELSE 0 END AS rating,
             status, appreciation, finished_at, updated_at
      FROM charly_reading;
    DROP VIEW IF EXISTS charly_shelf_v8;
    CREATE VIEW charly_shelf_v8 AS
      SELECT profile, book_id, CASE status WHEN 'envie' THEN 'a_lire' ELSE status END AS status,
             comment, started_at, finished_at, added_at, updated_at
      FROM charly_reading;
  ;
ALTER TABLE charly_reading_log ADD COLUMN approx INTEGER NOT NULL DEFAULT 0;
CREATE TABLE IF NOT EXISTS charly_shelf(
    profile TEXT NOT NULL, book_id TEXT NOT NULL,
    status TEXT NOT NULL CHECK(status IN ('a_lire','en_cours','lu')),
    comment TEXT NOT NULL DEFAULT '',
    started_at TEXT, finished_at TEXT,
    added_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY(profile, book_id));
    CREATE INDEX IF NOT EXISTS idx_charly_shelf_profile ON charly_shelf(profile, status);
CREATE TABLE IF NOT EXISTS charly_parent_picks (
    child_profile TEXT NOT NULL, book_id TEXT NOT NULL, parent_profile TEXT NOT NULL,
    message TEXT NOT NULL DEFAULT '', created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY(child_profile,book_id));
    CREATE INDEX IF NOT EXISTS idx_charly_parent_picks_child ON charly_parent_picks(child_profile,created_at);
CREATE TABLE IF NOT EXISTS charly_year_plan (
    profile TEXT NOT NULL, year INTEGER NOT NULL, book_id TEXT NOT NULL,
    priority INTEGER NOT NULL DEFAULT 0, note TEXT NOT NULL DEFAULT '',
    added_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY(profile,year,book_id));
    CREATE INDEX IF NOT EXISTS idx_charly_year_plan_year ON charly_year_plan(profile,year);
CREATE TABLE IF NOT EXISTS charly_debate_events(
    id INTEGER PRIMARY KEY AUTOINCREMENT,book_id TEXT NOT NULL,event_date TEXT NOT NULL,
    notes TEXT NOT NULL DEFAULT '',created_by TEXT NOT NULL,created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP);
    CREATE INDEX IF NOT EXISTS idx_charly_debates_date ON charly_debate_events(event_date);
    CREATE TABLE IF NOT EXISTS charly_family_readaloud(
    book_id TEXT PRIMARY KEY,status TEXT NOT NULL CHECK(status IN ('a_lire','lu')),
    finished_at TEXT,notes TEXT NOT NULL DEFAULT '',updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP);
CREATE TABLE IF NOT EXISTS charly_debate_ratings(
    event_id INTEGER NOT NULL,profile TEXT NOT NULL,rating INTEGER NOT NULL CHECK(rating BETWEEN 1 AND 5),
    updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,PRIMARY KEY(event_id,profile));
ALTER TABLE charly_year_plan ADD COLUMN added_by TEXT NOT NULL DEFAULT '';
CREATE TABLE IF NOT EXISTS charly_admin_journal(
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      batch_id TEXT NOT NULL, created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
      profile TEXT NOT NULL, label TEXT NOT NULL DEFAULT '',
      book_id TEXT NOT NULL, field TEXT NOT NULL, old_value TEXT, new_value TEXT,
      undone_at TEXT);
    CREATE INDEX IF NOT EXISTS idx_charly_admin_journal_batch ON charly_admin_journal(batch_id);
    CREATE INDEX IF NOT EXISTS idx_charly_admin_journal_date ON charly_admin_journal(created_at);ALTER TABLE books ADD COLUMN stale_calibre INTEGER NOT NULL DEFAULT 0;
ALTER TABLE books ADD COLUMN calibre_id INTEGER DEFAULT NULL;
ALTER TABLE books ADD COLUMN isbn TEXT NOT NULL DEFAULT '';
