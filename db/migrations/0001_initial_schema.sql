-- Initial schema for a fresh Cloudflare D1 database.

CREATE TABLE candidates (
  id TEXT PRIMARY KEY,
  email TEXT NOT NULL UNIQUE,
  full_name TEXT NOT NULL,
  city TEXT,
  province TEXT,
  profile_json TEXT NOT NULL DEFAULT '{}',
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE candidate_consents (
  id TEXT PRIMARY KEY,
  candidate_id TEXT NOT NULL REFERENCES candidates(id),
  purpose TEXT NOT NULL,
  policy_version TEXT NOT NULL,
  granted_at TEXT NOT NULL,
  revoked_at TEXT
);

CREATE TABLE source_policies (
  source_id TEXT PRIMARY KEY,
  automation_mode TEXT NOT NULL CHECK (automation_mode IN
    ('approved_api','approved_public','approved_browser','manual_handoff','deny')),
  terms_url TEXT,
  reviewed_at TEXT,
  notes TEXT NOT NULL DEFAULT ''
);

CREATE TABLE jobs (
  id TEXT PRIMARY KEY,
  source_id TEXT NOT NULL REFERENCES source_policies(source_id),
  external_id TEXT,
  url TEXT NOT NULL,
  title TEXT NOT NULL,
  company TEXT,
  location TEXT,
  published_at TEXT,
  last_verified_at TEXT NOT NULL,
  content_hash TEXT NOT NULL,
  UNIQUE(source_id, external_id)
);

CREATE TABLE applications (
  id TEXT PRIMARY KEY,
  candidate_id TEXT NOT NULL REFERENCES candidates(id),
  job_id TEXT NOT NULL REFERENCES jobs(id),
  status TEXT NOT NULL CHECK (status IN
    ('discovered','qualified','prepared','submitting','sent','rejected','blocked','failed','unknown')),
  match_score INTEGER,
  cv_version TEXT,
  idempotency_key TEXT NOT NULL UNIQUE,
  submitted_at TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  UNIQUE(candidate_id, job_id)
);

CREATE TABLE application_evidence (
  id TEXT PRIMARY KEY,
  application_id TEXT NOT NULL REFERENCES applications(id),
  evidence_kind TEXT NOT NULL,
  evidence_reference TEXT NOT NULL,
  captured_at TEXT NOT NULL
);

CREATE TABLE audit_events (
  id TEXT PRIMARY KEY,
  candidate_id TEXT,
  application_id TEXT,
  actor TEXT NOT NULL,
  event_type TEXT NOT NULL,
  details_json TEXT NOT NULL DEFAULT '{}',
  created_at TEXT NOT NULL
);

INSERT INTO source_policies
(source_id, automation_mode, terms_url, reviewed_at, notes)
VALUES
('bumeran', 'manual_handoff',
 'https://www.bumeran.com.ar/terminos-y-condiciones',
 '2026-11-28',
 'Los términos prohíben herramientas/agentes externos para navegar o buscar. No automatizar.');
