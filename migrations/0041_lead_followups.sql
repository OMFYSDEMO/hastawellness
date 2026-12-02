-- Follow-up log for leads (calls, WhatsApp, notes) and the next follow-up date.
CREATE TABLE IF NOT EXISTS lead_followups (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  lead_id INTEGER NOT NULL,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ','now')),
  staff_id INTEGER,
  staff_name TEXT,
  method TEXT,          -- call, whatsapp, instagram, visit, note
  outcome TEXT,         -- no_answer, interested, call_back, booked, not_interested, info
  note TEXT,
  next_date TEXT        -- follow-up date set at this point (YYYY-MM-DD)
);
CREATE INDEX IF NOT EXISTS idx_lead_fu ON lead_followups(lead_id, id);
ALTER TABLE leads ADD COLUMN next_followup TEXT;    -- YYYY-MM-DD, NULL = none planned
ALTER TABLE leads ADD COLUMN followup_note TEXT;    -- what to do on that date
ALTER TABLE leads ADD COLUMN last_contact_at TEXT;
ALTER TABLE leads ADD COLUMN followups INTEGER NOT NULL DEFAULT 0;
CREATE INDEX IF NOT EXISTS idx_leads_next ON leads(next_followup);
