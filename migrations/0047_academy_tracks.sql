-- Academy tracks: each machine type belongs to a track with its own curriculum, question bank and checklist.
-- 'wbems' = whole-body EMS suits (existing); 'neo' = BTL Emsculpt NEO (HIFEM+ and synchronised RF).
ALTER TABLE ems_machine_types ADD COLUMN track TEXT NOT NULL DEFAULT 'wbems';
ALTER TABLE ems_curriculum ADD COLUMN track TEXT NOT NULL DEFAULT 'wbems';
ALTER TABLE ems_questions ADD COLUMN track TEXT NOT NULL DEFAULT 'wbems';
INSERT INTO ems_machine_types (name, brand, category, features, notes, track)
  SELECT 'Emsculpt NEO', 'BTL', 'HIFEM+ and synchronised RF body shaping', 'Applicators for abdomen, buttocks, thighs, arms and calves', 'Clinic device. Operators need BTL application training and the Hasta Emsculpt NEO Operator certificate.', 'neo'
  WHERE NOT EXISTS (SELECT 1 FROM ems_machine_types WHERE track='neo');
