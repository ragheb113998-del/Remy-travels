CREATE TABLE IF NOT EXISTS bookings (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  booking_code TEXT NOT NULL UNIQUE,
  customer_name TEXT NOT NULL,
  contact TEXT NOT NULL,
  nationality TEXT NOT NULL DEFAULT '',
  language TEXT NOT NULL DEFAULT 'en',
  whatsapp_opt_in INTEGER NOT NULL DEFAULT 0 CHECK (whatsapp_opt_in IN (0, 1)),
  whatsapp_consent_at TEXT,
  whatsapp_consent_source TEXT,
  whatsapp_consent_version TEXT,
  service_type TEXT NOT NULL DEFAULT 'tour',
  service_name TEXT NOT NULL,
  travel_date TEXT,
  guests INTEGER NOT NULL DEFAULT 1,
  pickup_location TEXT,
  duration TEXT,
  budget TEXT,
  notes TEXT,
  status TEXT NOT NULL DEFAULT 'new' CHECK (status IN ('new','pending','confirmed','cancelled','completed')),
  source TEXT NOT NULL DEFAULT 'website',
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS idx_bookings_status_created ON bookings(status, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_bookings_date ON bookings(travel_date);

CREATE TABLE IF NOT EXISTS tours (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  slug TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  price TEXT NOT NULL DEFAULT '',
  duration TEXT NOT NULL DEFAULT '',
  category TEXT NOT NULL DEFAULT 'tour',
  active INTEGER NOT NULL DEFAULT 1,
  sort_order INTEGER NOT NULL DEFAULT 0,
  image_urls TEXT NOT NULL DEFAULT '[]',
  video_url TEXT NOT NULL DEFAULT '',
  private_pricing TEXT NOT NULL DEFAULT '[]',
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS media_assets (
  id TEXT PRIMARY KEY,
  content_type TEXT NOT NULL,
  data BLOB NOT NULL,
  size INTEGER NOT NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS service_requests (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  request_type TEXT NOT NULL CHECK (request_type IN ('hotel','transfer','airport','custom_trip')),
  customer_name TEXT NOT NULL,
  contact TEXT NOT NULL,
  details TEXT NOT NULL DEFAULT '{}',
  status TEXT NOT NULL DEFAULT 'new' CHECK (status IN ('new','pending','confirmed','cancelled','completed')),
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS idx_service_requests_status ON service_requests(status, created_at DESC);

CREATE TABLE IF NOT EXISTS tour_translation_meta (
  page_key TEXT NOT NULL,
  language TEXT NOT NULL CHECK (language IN ('ar','ru','pl','fr','it','de','es','lt','zh-CN','ko','ja','nl','mt')),
  source_hash TEXT NOT NULL,
  generated_hash TEXT NOT NULL DEFAULT '',
  updated_at TEXT NOT NULL DEFAULT (datetime('now')),
  PRIMARY KEY (page_key, language)
);
CREATE INDEX IF NOT EXISTS idx_tour_translation_meta_page ON tour_translation_meta(page_key, language);

CREATE TABLE IF NOT EXISTS whatsapp_message_statuses (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  booking_id INTEGER NOT NULL,
  audience TEXT NOT NULL CHECK (audience IN ('customer','owner')),
  message_id TEXT UNIQUE,
  status TEXT NOT NULL CHECK (status IN ('not_requested','not_configured','failed','accepted_by_meta','sent','delivered','read')),
  status_timestamp TEXT,
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS idx_whatsapp_status_booking ON whatsapp_message_statuses(booking_id, audience);
