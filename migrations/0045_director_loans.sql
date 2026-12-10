-- Director loan account: money directors lend HASWEL CARE to cover shortfalls, and repayments to them.
-- Repayments are usually also entered as expenses (category "Director loans & reimbursements"); expense_id links the two
-- so each repayment is counted once. Entries are never deleted, only voided with a reason.
CREATE TABLE IF NOT EXISTS co_director_loans (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  person_id INTEGER NOT NULL,
  txn_date TEXT NOT NULL,
  kind TEXT NOT NULL CHECK (kind IN ('in','out')),   -- in = director lent money to the company; out = company repaid the director
  amount REAL NOT NULL,
  mode TEXT, reference TEXT, note TEXT,
  expense_id INTEGER,
  created_by TEXT,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ','now')),
  voided INTEGER NOT NULL DEFAULT 0, void_reason TEXT, voided_by TEXT, voided_at TEXT
);
CREATE INDEX IF NOT EXISTS idx_co_loans_person ON co_director_loans(person_id, txn_date);
CREATE UNIQUE INDEX IF NOT EXISTS idx_co_loans_expense ON co_director_loans(expense_id) WHERE expense_id IS NOT NULL AND voided=0;
