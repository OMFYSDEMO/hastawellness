-- Rescheduling: how often an appointment was moved, who asked and why; a rebooked visit points to the one it replaces.
ALTER TABLE cl_appointments ADD COLUMN resched_count INTEGER NOT NULL DEFAULT 0;
ALTER TABLE cl_appointments ADD COLUMN resched_by TEXT;       -- patient | clinic
ALTER TABLE cl_appointments ADD COLUMN resched_reason TEXT;
ALTER TABLE cl_appointments ADD COLUMN resched_from TEXT;     -- previous start_at
ALTER TABLE cl_appointments ADD COLUMN rebooked_from INTEGER; -- the cancelled / no-show visit this replaces
