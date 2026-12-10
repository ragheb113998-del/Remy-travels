-- Additive, backwards-compatible WhatsApp consent evidence for booking records.
-- Existing rows are deliberately treated as not opted in; historical consent is never inferred.
ALTER TABLE bookings ADD COLUMN whatsapp_opt_in INTEGER NOT NULL DEFAULT 0 CHECK (whatsapp_opt_in IN (0, 1));
ALTER TABLE bookings ADD COLUMN whatsapp_consent_at TEXT;
ALTER TABLE bookings ADD COLUMN whatsapp_consent_source TEXT;
ALTER TABLE bookings ADD COLUMN whatsapp_consent_version TEXT;
