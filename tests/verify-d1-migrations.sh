#!/usr/bin/env bash
set -euo pipefail

DB_FILE="$(mktemp)"
trap 'rm -f "$DB_FILE"' EXIT

sqlite3 -bail "$DB_FILE" < db/migrations/0001_initial_schema.sql
sqlite3 -bail "$DB_FILE" < db/migrations/0002_private_candidate_data.sql
sqlite3 -bail "$DB_FILE" < db/migrations/0003_candidate_cv_profile_drafts.sql
sqlite3 -bail "$DB_FILE" < db/migrations/0004_manual_candidate_profile.sql
sqlite3 -bail "$DB_FILE" < db/migrations/0005_candidate_data_deletion.sql
echo "Applied schema and migrations."

sqlite3 -bail "$DB_FILE" <<'SQL'
PRAGMA foreign_keys = ON;
INSERT INTO candidates (id, email, full_name, created_at, updated_at)
VALUES ('candidate-test', 'candidate@example.invalid', 'Test Candidate', '2026-01-01', '2026-01-01');
INSERT INTO candidate_auth
(candidate_id, password_hash, password_salt, password_iterations, created_at, updated_at)
VALUES ('candidate-test', 'hash', 'salt', 310000, '2026-01-01', '2026-01-01');
INSERT INTO candidate_sessions (token_hash, candidate_id, created_at, expires_at)
VALUES ('session-digest', 'candidate-test', '2026-01-01', '2026-01-08');
INSERT INTO cv_documents
(id, candidate_id, r2_key, original_file_name, content_type, size_bytes, sha256, status, created_at, updated_at)
VALUES ('cv-test', 'candidate-test', 'private/cv-test', 'cv.pdf', 'application/pdf', 100, 'digest', 'uploaded', '2026-01-01', '2026-01-01');
INSERT INTO candidate_consents (id, candidate_id, purpose, policy_version, granted_at)
VALUES ('consent-test', 'candidate-test', 'cv_storage_and_extraction', 'test-v1', '2026-01-01');
INSERT INTO candidate_profile_drafts
(id, candidate_id, cv_document_id, suggested_profile_json, source_evidence_json, missing_required_fields_json, status, created_at, updated_at)
VALUES ('draft-cv', 'candidate-test', 'cv-test', '{}', '{}', '[]', 'needs_candidate_review', '2026-01-01', '2026-01-01');
INSERT INTO candidate_profile_drafts
(id, candidate_id, cv_document_id, suggested_profile_json, source_evidence_json, missing_required_fields_json, status, created_at, updated_at)
VALUES ('draft-manual', 'candidate-test', NULL, '{}', '{}', '[]', 'needs_candidate_review', '2026-01-01', '2026-01-01');
INSERT INTO jobs (id, source_id, url, title, last_verified_at, content_hash)
VALUES ('job-test', 'bumeran', 'https://example.invalid/job', 'Test job', '2026-01-01', 'hash');
INSERT INTO applications (id, candidate_id, job_id, status, idempotency_key, created_at, updated_at)
VALUES ('app-test', 'candidate-test', 'job-test', 'prepared', 'idempotency-test', '2026-01-01', '2026-01-01');
INSERT INTO application_evidence (id, application_id, evidence_kind, evidence_reference, captured_at)
VALUES ('evidence-test', 'app-test', 'test', 'reference', '2026-01-01');
INSERT INTO audit_events (id, candidate_id, application_id, actor, event_type, details_json, created_at)
VALUES ('audit-test', 'candidate-test', 'app-test', 'candidate', 'profile_created', '{}', '2026-01-01');
INSERT INTO candidate_auth_attempts (identity_hash, window_started_at, attempt_count)
VALUES ('candidate-email-hash', '2026-01-01', 1);
UPDATE candidates SET deletion_status = 'pending' WHERE id = 'candidate-test';
INSERT INTO candidate_deletion_requests (id, candidate_id, status, created_at, updated_at)
VALUES ('deletion-test', 'candidate-test', 'pending', '2026-01-01', '2026-01-01');
SQL
echo "Inserted synthetic candidate relations."

if sqlite3 -bail "$DB_FILE" "BEGIN; INSERT INTO candidates (id,email,full_name,created_at,updated_at) VALUES ('candidate-weak','weak@example.invalid','Weak','now','now'); INSERT INTO candidate_auth VALUES ('candidate-weak','hash','salt',1000,'now','now'); COMMIT;" >/dev/null 2>&1; then
  echo "ERROR: weak PBKDF2 iteration count was accepted"
  exit 1
fi
echo "Password constraint checked."

if sqlite3 "$DB_FILE" "INSERT INTO cv_documents (id,candidate_id,r2_key,original_file_name,content_type,size_bytes,sha256,status,created_at,updated_at,deleted_at) VALUES ('cv-bad','candidate-test','private/cv-bad','bad.txt','text/plain',100,'digest','uploaded','now','now',NULL);" >/dev/null 2>&1; then
  echo "ERROR: non-PDF content type was accepted"
  exit 1
fi
echo "CV MIME constraint checked."

if sqlite3 "$DB_FILE" "INSERT INTO cv_documents (id,candidate_id,r2_key,original_file_name,content_type,size_bytes,sha256,status,created_at,updated_at,deleted_at) VALUES ('cv-large','candidate-test','private/cv-large','large.pdf','application/pdf',10485761,'digest','uploaded','now','now',NULL);" >/dev/null 2>&1; then
  echo "ERROR: oversized CV was accepted"
  exit 1
fi
echo "CV size constraint checked."

sqlite3 -bail "$DB_FILE" <<'SQL'
PRAGMA foreign_keys = ON;
DELETE FROM application_evidence WHERE application_id IN (SELECT id FROM applications WHERE candidate_id='candidate-test');
DELETE FROM audit_events WHERE candidate_id='candidate-test' OR application_id IN (SELECT id FROM applications WHERE candidate_id='candidate-test');
DELETE FROM applications WHERE candidate_id='candidate-test';
DELETE FROM candidate_profile_drafts WHERE candidate_id='candidate-test';
DELETE FROM cv_documents WHERE candidate_id='candidate-test';
DELETE FROM candidate_consents WHERE candidate_id='candidate-test';
DELETE FROM candidate_sessions WHERE candidate_id='candidate-test';
DELETE FROM candidate_auth WHERE candidate_id='candidate-test';
DELETE FROM candidate_auth_attempts WHERE identity_hash='candidate-email-hash';
UPDATE candidate_deletion_requests SET candidate_id=NULL, status='completed', completed_at='2026-01-02', updated_at='2026-01-02', failure_code=NULL
WHERE candidate_id='candidate-test' AND status='pending';
DELETE FROM candidates WHERE id='candidate-test' AND deletion_status='pending';
SQL
REMAINING="$(sqlite3 "$DB_FILE" "SELECT (SELECT count(*) FROM candidates) || '|' || (SELECT count(*) FROM candidate_auth) || '|' || (SELECT count(*) FROM candidate_sessions) || '|' || (SELECT count(*) FROM cv_documents) || '|' || (SELECT count(*) FROM candidate_profile_drafts) || '|' || (SELECT count(*) FROM candidate_consents) || '|' || (SELECT count(*) FROM applications) || '|' || (SELECT count(*) FROM application_evidence) || '|' || (SELECT count(*) FROM audit_events) || '|' || (SELECT count(*) FROM candidate_auth_attempts);")"
echo "Remaining rows: $REMAINING"
test "$REMAINING" = "0|0|0|0|0|0|0|0|0|0"
DELETION_RECORD="$(sqlite3 "$DB_FILE" "SELECT printf('%d|%s|%s', candidate_id IS NULL, status, completed_at) FROM candidate_deletion_requests WHERE id='deletion-test';")"
echo "Deletion record: $DELETION_RECORD"
test "$DELETION_RECORD" = "1|completed|2026-01-02"

FOREIGN_KEY_ERRORS="$(sqlite3 "$DB_FILE" "PRAGMA foreign_key_check;")"
echo "Foreign key check: $FOREIGN_KEY_ERRORS"
test -z "$FOREIGN_KEY_ERRORS"

echo "D1 schema and migration checks passed."
