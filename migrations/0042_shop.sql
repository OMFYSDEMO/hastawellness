-- Online shop on hastawellnessclinic.com with Razorpay payments.
ALTER TABLE cl_items ADD COLUMN web_sell INTEGER NOT NULL DEFAULT 0;   -- 1 = shown in the online shop
ALTER TABLE cl_items ADD COLUMN web_price REAL;                        -- final online price incl. GST (NULL = list price + GST)
ALTER TABLE cl_items ADD COLUMN web_title TEXT;
ALTER TABLE cl_items ADD COLUMN web_desc TEXT;
ALTER TABLE cl_items ADD COLUMN web_cat TEXT;                          -- shop section
ALTER TABLE cl_items ADD COLUMN web_image TEXT;                        -- R2 key under shop/
ALTER TABLE cl_items ADD COLUMN web_order INTEGER NOT NULL DEFAULT 0;

CREATE TABLE IF NOT EXISTS web_orders (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  order_no TEXT UNIQUE,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ','now')),
  name TEXT NOT NULL, phone TEXT NOT NULL, email TEXT,
  fulfilment TEXT NOT NULL DEFAULT 'collect',   -- collect | delivery | visit
  address TEXT, pref_date TEXT, notes TEXT,
  total REAL NOT NULL,
  status TEXT NOT NULL DEFAULT 'pending',       -- pending | paid | failed | ready | done | cancelled | refunded
  rp_order_id TEXT UNIQUE, rp_payment_id TEXT, method TEXT, paid_at TEXT,
  patient_id INTEGER, invoice_id INTEGER, lead_id INTEGER,
  handled_by TEXT, handled_at TEXT, staff_note TEXT,
  refund_id TEXT, refunded_at TEXT, refund_amount REAL,
  token TEXT, ip_hash TEXT
);
CREATE INDEX IF NOT EXISTS idx_web_orders_status ON web_orders(status, id);
CREATE TABLE IF NOT EXISTS web_order_items (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  order_id INTEGER NOT NULL, item_id INTEGER NOT NULL,
  name TEXT NOT NULL, kind TEXT, qty INTEGER NOT NULL,
  unit_price REAL NOT NULL,      -- incl. GST, as charged
  gst_rate REAL NOT NULL DEFAULT 0,
  line_total REAL NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_web_order_items ON web_order_items(order_id);
