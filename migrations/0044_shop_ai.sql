-- Smart online shop: mark website text written automatically (AI or template) until a person has checked it.
ALTER TABLE cl_items ADD COLUMN web_ai INTEGER NOT NULL DEFAULT 0;   -- 1 = text written automatically, not yet reviewed
