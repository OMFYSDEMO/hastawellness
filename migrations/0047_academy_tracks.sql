-- Academy tracks: each machine type belongs to a track with its own curriculum, question bank and checklist.
-- 'wbems' = whole-body EMS suits (existing); 'neo' = EMSzero Neo electromagnetic + RF body sculpting machine.
ALTER TABLE ems_machine_types ADD COLUMN track TEXT NOT NULL DEFAULT 'wbems';
ALTER TABLE ems_curriculum ADD COLUMN track TEXT NOT NULL DEFAULT 'wbems';
ALTER TABLE ems_questions ADD COLUMN track TEXT NOT NULL DEFAULT 'wbems';
INSERT INTO ems_machine_types (name, brand, category, features, notes, track)
  SELECT 'EMSzero Neo', 'EMSzero', 'Body-sculpting (HIFEM)', '["EMS + radiofrequency (RF) in every handle","Large handles: abdomen, buttocks, thighs","Small handles: arms"]', 'Clinic device (EMSzero Neo, electromagnetic + radiofrequency). Operators need the supplier''s device training and the Hasta Body Sculpting Operator certificate.', 'neo'
  WHERE NOT EXISTS (SELECT 1 FROM ems_machine_types WHERE track='neo');
