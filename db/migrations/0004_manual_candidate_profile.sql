PRAGMA foreign_keys = ON;

-- CV document is optional for manually-created candidate profiles.
CREATE TABLE candidate_profile_drafts_new (
  id TEXT PRIMARY KEY,
  candidate_id TEXT NOT NULL REFERENCES candidates(id) ON DELETE CASCADE,
  cv_document_id TEXT REFERENCES cv_documents(id) ON DELETE CASCADE,
  suggested_profile_json TEXT NOT NULL,
  source_evidence_json TEXT NOT NULL,
  missing_required_fields_json TEXT NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('needs_candidate_review', 'confirmed', 'discarded')),
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  confirmed_at TEXT,
  UNIQUE(candidate_id, cv_document_id)
);

INSERT INTO candidate_profile_drafts_new (
  id, candidate_id, cv_document_id, suggested_profile_json, source_evidence_json,
  missing_required_fields_json, status, created_at, updated_at, confirmed_at
)
SELECT id, candidate_id, cv_document_id, suggested_profile_json, source_evidence_json,
       missing_required_fields_json, status, created_at, updated_at, confirmed_at
FROM candidate_profile_drafts;

DROP TABLE candidate_profile_drafts;
ALTER TABLE candidate_profile_drafts_new RENAME TO candidate_profile_drafts;

CREATE INDEX idx_candidate_profile_drafts_owner_status
  ON candidate_profile_drafts(candidate_id, status, created_at);
