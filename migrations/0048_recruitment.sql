-- Recruitment & induction (Recruitment & Induction Procedure v1.0).
-- Vacancy request → approval → website job → applications (existing table) → panel interview scores →
-- checks & offer approval → signed letter → staff account → induction checklist → sign-off.
CREATE TABLE IF NOT EXISTS hr_vacancies (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  ref TEXT UNIQUE,
  title TEXT NOT NULL, department TEXT, template TEXT,
  reason TEXT NOT NULL DEFAULT 'replacement',      -- new | replacement
  replacing TEXT,
  emp_type TEXT NOT NULL DEFAULT 'FULL_TIME',
  hours TEXT, salary_min INTEGER, salary_max INTEGER, start_date TEXT, openings INTEGER NOT NULL DEFAULT 1,
  essential TEXT, desirable TEXT, summary TEXT, responsibilities TEXT,
  status TEXT NOT NULL DEFAULT 'requested',        -- requested | approved | open | filled | rejected | cancelled
  needs_md INTEGER NOT NULL DEFAULT 0,
  manager_id INTEGER, manager_name TEXT,           -- hiring manager (who asked for the post)
  ops_by INTEGER, ops_name TEXT, ops_at TEXT,
  md_by INTEGER, md_name TEXT, md_at TEXT,
  decision_note TEXT,
  job_id INTEGER,                                  -- website advert (jobs table)
  legacy INTEGER NOT NULL DEFAULT 0,               -- advert published before this procedure
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ','now')), updated_at TEXT
);
CREATE INDEX IF NOT EXISTS idx_hr_vac_job ON hr_vacancies(job_id);

ALTER TABLE applications ADD COLUMN decision_reason TEXT;
ALTER TABLE applications ADD COLUMN interview_at TEXT;
ALTER TABLE applications ADD COLUMN interview_place TEXT;
ALTER TABLE applications ADD COLUMN panel TEXT;      -- JSON array of staff ids

CREATE TABLE IF NOT EXISTS hr_scores (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  application_id INTEGER NOT NULL, staff_id INTEGER NOT NULL, staff_name TEXT,
  knows TEXT NOT NULL DEFAULT 'no', knows_how TEXT,
  scores TEXT NOT NULL, total INTEGER NOT NULL, recommendation TEXT NOT NULL, notes TEXT,
  at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ','now')),
  UNIQUE (application_id, staff_id)
);

CREATE TABLE IF NOT EXISTS hr_offers (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  application_id INTEGER NOT NULL, vacancy_id INTEGER NOT NULL,
  candidate_name TEXT, candidate_phone TEXT,
  checks TEXT NOT NULL, panel_note TEXT,
  salary INTEGER NOT NULL, start_date TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'pending',          -- pending | approved | rejected | accepted | declined
  needs_md INTEGER NOT NULL DEFAULT 0,
  created_by INTEGER, created_name TEXT,
  ops_by INTEGER, ops_name TEXT, ops_at TEXT,
  md_by INTEGER, md_name TEXT, md_at TEXT,
  decision_note TEXT,
  letter TEXT,                                     -- signed appointment letter (JSON file from staff-docs upload)
  accepted_at TEXT, staff_id INTEGER,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ','now'))
);
CREATE INDEX IF NOT EXISTS idx_hr_off_app ON hr_offers(application_id);

CREATE TABLE IF NOT EXISTS hr_inductions (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  staff_id INTEGER NOT NULL UNIQUE, offer_id INTEGER,
  kind TEXT NOT NULL DEFAULT 'full',               -- full | consultant
  start_date TEXT, supervisor_id INTEGER,
  items TEXT NOT NULL DEFAULT '{}',                -- { key: { by, name, at } }
  alone TEXT, supervised TEXT,
  ack_at TEXT, ack_name TEXT,
  hm_by INTEGER, hm_name TEXT, hm_at TEXT,
  hr_by INTEGER, hr_name TEXT, hr_at TEXT,
  signed_off_at TEXT,
  created_by_name TEXT,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ','now'))
);

-- Adverts already live on the website become vacancies so their applicants can be handled in the app.
INSERT INTO hr_vacancies (ref, title, department, emp_type, salary_min, salary_max, openings, summary, responsibilities, essential, status, job_id, legacy, decision_note)
  SELECT 'VAC-' || strftime('%Y', created_at) || '-L' || id, title, department, employment_type, salary_min, salary_max, COALESCE(openings, 1), summary, responsibilities, qualifications,
    'open', id, 1, 'Advert published before the recruitment procedure (15 Dec 2026). Approve it, or close the advert.'
  FROM jobs WHERE status = 'published' AND id NOT IN (SELECT job_id FROM hr_vacancies WHERE job_id IS NOT NULL);
