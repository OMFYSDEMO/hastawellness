-- Patient finance (Fibe and similar): one record per loan, holding the Delivery Order figures and the app records
-- created from them (loan payment, the lender's charges as an expense, and the down payment if taken at once).
CREATE TABLE IF NOT EXISTS cl_finance_cases (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  patient_id INTEGER NOT NULL, invoice_id INTEGER NOT NULL,
  lender TEXT NOT NULL, lender_legal TEXT, loan_id TEXT NOT NULL UNIQUE, order_id TEXT, borrower TEXT, scheme TEXT,
  disbursed_on TEXT NOT NULL,
  gross REAL NOT NULL, down_payment REAL NOT NULL DEFAULT 0, loan REAL NOT NULL, charges REAL NOT NULL DEFAULT 0, charges_gst REAL,
  payment_id INTEGER, expense_id INTEGER, down_payment_id INTEGER,
  notes TEXT, created_by INTEGER, created_name TEXT,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ','now'))
);
CREATE INDEX IF NOT EXISTS idx_fin_inv ON cl_finance_cases(invoice_id);
