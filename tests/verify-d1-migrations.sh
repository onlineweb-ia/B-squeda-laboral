#!/usr/bin/env bash
set -euo pipefail

DB_FILE="$(mktemp)"
trap 'rm -f "$DB_FILE"' EXIT

sqlite3 -bail "$DB_FILE" < db/schema.sql
sqlite3 -bail "$DB_FILE" < db/migrations/0002_private_candidate_data.sql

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
SQL

if sqlite3 "$DB_FILE" "INSERT INTO candidate_auth VALUES ('candidate-test','hash','salt',1000,'now','now');" >/dev/null 2>&1; then
  echo "ERROR: weak PBKDF2 iteration count was accepted"
  exit 1
fi

if sqlite3 "$DB_FILE" "INSERT INTO cv_documents VALUES ('cv-bad','candidate-test','private/cv-bad','bad.txt','text/plain',100,'digest','uploaded','now','now',NULL);" >/dev/null 2>&1; then
  echo "ERROR: non-PDF content type was accepted"
  exit 1
fi

if sqlite3 "$DB_FILE" "INSERT INTO cv_documents VALUES ('cv-large','candidate-test','private/cv-large','large.pdf','application/pdf',10485761,'digest','uploaded','now','now',NULL);" >/dev/null 2>&1; then
  echo "ERROR: oversized CV was accepted"
  exit 1
fi

sqlite3 -bail "$DB_FILE" "PRAGMA foreign_keys = ON; DELETE FROM candidates WHERE id='candidate-test';"
REMAINING="$(sqlite3 "$DB_FILE" "SELECT (SELECT count(*) FROM candidate_auth) || '|' || (SELECT count(*) FROM candidate_sessions) || '|' || (SELECT count(*) FROM cv_documents);")"
test "$REMAINING" = "0|0|0"

FOREIGN_KEY_ERRORS="$(sqlite3 "$DB_FILE" "PRAGMA foreign_key_check;")"
test -z "$FOREIGN_KEY_ERRORS"

echo "D1 schema and migration checks passed."
