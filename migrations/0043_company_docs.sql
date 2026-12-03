-- Company document repository (HASWEL CARE): company records and the register of directors / shareholders with their documents.
-- Files live in the private R2 bucket under company-docs/. Only the clinic admin (super admin) and staff named in
-- cl_settings.codocs_access can see anything here; every view, download, upload and change is written to cl_audit.
CREATE TABLE IF NOT EXISTS co_people (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL,
  roles TEXT NOT NULL DEFAULT '',          -- comma list: director, md, shareholder, signatory, secretary, auditor, nominee
  din TEXT, pan TEXT, nationality TEXT, email TEXT, phone TEXT, address TEXT,
  appointed_on TEXT, ceased_on TEXT,
  shares INTEGER, share_class TEXT,
  notes TEXT,
  active INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ','now')),
  updated_at TEXT
);
CREATE TABLE IF NOT EXISTS co_docs (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  person_id INTEGER,                        -- NULL = company document
  category TEXT NOT NULL,
  title TEXT NOT NULL,
  doc_no TEXT, issued_on TEXT, expires_on TEXT,
  file_key TEXT, file_name TEXT, file_type TEXT, file_size INTEGER, sha256 TEXT,
  notes TEXT,
  uploaded_by TEXT, uploaded_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ','now')),
  archived INTEGER NOT NULL DEFAULT 0
);
CREATE INDEX IF NOT EXISTS idx_co_docs_person ON co_docs(person_id, archived);
CREATE INDEX IF NOT EXISTS idx_co_docs_expiry ON co_docs(expires_on);
