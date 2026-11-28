PRAGMA foreign_keys = ON;

ALTER TABLE cv_documents ADD COLUMN extracted_fields_json TEXT NOT NULL DEFAULT '{}';

CREATE TABLE candidate_profile_drafts (
  id TEXT PRIMARY KEY,
  candidate_id TEXT NOT NULL REFERENCES candidates(id) ON DELETE CASCADE,
  cv_document_id TEXT NOT NULL REFERENCES cv_documents(id) ON DELETE CASCADE,
  suggested_profile_json TEXT NOT NULL,
  source_evidence_json TEXT NOT NULL,
  missing_required_fields_json TEXT NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('needs_candidate_review', 'confirmed', 'discarded')),
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  confirmed_at TEXT,
  UNIQUE(candidate_id, cv_document_id)
);

CREATE INDEX idx_candidate_profile_drafts_owner_status
  ON candidate_profile_drafts(candidate_id, status, created_at);
