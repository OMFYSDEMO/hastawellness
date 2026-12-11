-- Bank: statements imported from the bank, matched line by line to what the finance team entered in the app.
CREATE TABLE IF NOT EXISTS cl_bank_accounts (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL,
  bank TEXT,
  last4 TEXT,
  pos_mid TEXT,
  active INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ','now'))
);

CREATE TABLE IF NOT EXISTS cl_bank_imports (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  account_id INTEGER NOT NULL,
  file_name TEXT,
  from_date TEXT,
  to_date TEXT,
  opening REAL,
  closing REAL,
  lines_added INTEGER NOT NULL DEFAULT 0,
  lines_skipped INTEGER NOT NULL DEFAULT 0,
  check_note TEXT,
  staff_name TEXT,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ','now'))
);

CREATE TABLE IF NOT EXISTS cl_bank_lines (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  account_id INTEGER NOT NULL,
  import_id INTEGER,
  txn_date TEXT NOT NULL,
  description TEXT NOT NULL,
  ref TEXT,
  debit REAL NOT NULL DEFAULT 0,
  credit REAL NOT NULL DEFAULT 0,
  balance REAL,
  fp TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'open',      -- open | matched | ignored
  flags TEXT,                               -- comma list: ref, amount, date, pos
  note TEXT,
  accepted INTEGER NOT NULL DEFAULT 0,      -- 1 = a manager checked the flagged difference and accepted it
  matched_by TEXT,
  matched_at TEXT,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ','now'))
);
CREATE UNIQUE INDEX IF NOT EXISTS ux_bank_lines_fp ON cl_bank_lines(fp);
CREATE INDEX IF NOT EXISTS ix_bank_lines_acct ON cl_bank_lines(account_id, txn_date);

-- One bank line can be several app records (e.g. one transfer paying two supplier invoices).
-- entity: expense | supplier_payment | cash_deposit | payment | director_loan | pos (entity_id = collection date yyyymmdd)
CREATE TABLE IF NOT EXISTS cl_bank_matches (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  line_id INTEGER NOT NULL,
  entity TEXT NOT NULL,
  entity_id INTEGER NOT NULL,
  amount REAL NOT NULL,
  how TEXT NOT NULL,                        -- ref | amount | pos | manual | created
  created_by TEXT,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ','now'))
);
CREATE INDEX IF NOT EXISTS ix_bank_matches_line ON cl_bank_matches(line_id);
CREATE UNIQUE INDEX IF NOT EXISTS ux_bank_matches_rec ON cl_bank_matches(entity, entity_id) WHERE entity <> 'pos';
