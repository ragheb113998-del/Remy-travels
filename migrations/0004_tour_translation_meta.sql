CREATE TABLE IF NOT EXISTS tour_translation_meta (
  page_key TEXT NOT NULL,
  language TEXT NOT NULL CHECK (language IN ('ar','ru','pl','fr','it','de','es','lt','zh-CN','ko','ja','nl','mt')),
  source_hash TEXT NOT NULL,
  generated_hash TEXT NOT NULL DEFAULT '',
  updated_at TEXT NOT NULL DEFAULT (datetime('now')),
  PRIMARY KEY (page_key, language)
);
CREATE INDEX IF NOT EXISTS idx_tour_translation_meta_page ON tour_translation_meta(page_key, language);
