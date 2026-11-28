PRAGMA foreign_keys = ON;

ALTER TABLE candidates
  ADD COLUMN deletion_status TEXT NOT NULL DEFAULT 'active'
  CHECK (deletion_status IN ('active', 'pending'));

CREATE TABLE candidate_deletion_requests (
  id TEXT PRIMARY KEY,
  candidate_id TEXT UNIQUE REFERENCES candidates(id) ON DELETE SET NULL,
  status TEXT NOT NULL CHECK (status IN ('pending', 'completed')),
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  completed_at TEXT,
  failure_code TEXT
);

CREATE INDEX idx_candidate_deletion_requests_status
  ON candidate_deletion_requests(status, updated_at);
