-- Stock issued to a clinic room (consumables used in that room), optionally for one patient.
-- Lines of one issue share issue_no; a voided issue is put back with kind 'use_cancel'.
ALTER TABLE cl_stock_moves ADD COLUMN room_id INTEGER;
ALTER TABLE cl_stock_moves ADD COLUMN patient_id INTEGER;
ALTER TABLE cl_stock_moves ADD COLUMN issue_no TEXT;
CREATE INDEX IF NOT EXISTS idx_cl_moves_issue ON cl_stock_moves(issue_no);
CREATE INDEX IF NOT EXISTS idx_cl_moves_room ON cl_stock_moves(room_id, created_at);
