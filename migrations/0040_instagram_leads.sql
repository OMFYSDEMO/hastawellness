-- Instagram DMs and enquiry comments become leads (src/instagram.js).
ALTER TABLE leads ADD COLUMN ig_id TEXT;          -- Instagram-scoped id of the person
ALTER TABLE leads ADD COLUMN ig_username TEXT;
ALTER TABLE leads ADD COLUMN last_msg_at TEXT;
CREATE INDEX IF NOT EXISTS idx_leads_ig ON leads(ig_id);
-- Event ids already processed (Meta can deliver the same event twice); kept 30 days.
CREATE TABLE IF NOT EXISTS ig_seen (event_id TEXT PRIMARY KEY, created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ','now')));
