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
