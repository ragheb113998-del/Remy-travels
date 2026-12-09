CREATE TABLE IF NOT EXISTS page_content (
  page_key TEXT NOT NULL,
  language TEXT NOT NULL CHECK (language IN ('en','ar','ru')),
  title TEXT NOT NULL DEFAULT '',
  description TEXT NOT NULL DEFAULT '',
  intro TEXT NOT NULL DEFAULT '',
  body TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL DEFAULT 'draft' CHECK (status IN ('draft','published')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now')),
  PRIMARY KEY (page_key, language)
);
CREATE INDEX IF NOT EXISTS idx_page_content_status ON page_content(status, page_key, language);
