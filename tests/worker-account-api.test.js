import test from "node:test";
import assert from "node:assert/strict";
import worker from "../dist/worker.js";

function req(path, method = "GET", body, headers = {}) {
  return new Request(`https://app.example.test${path}`, {
    method, body, headers: { ...(method !== "GET" ? { origin: "https://app.example.test" } : {}), ...headers }
  });
}
test("account routes reject missing database and enforce origin", async () => {
  const noDb = await worker.fetch(req("/api/auth/register", "POST", JSON.stringify({})), {});
  assert.equal(noDb.status, 503);
  const noOrigin = await worker.fetch(new Request("https://app.example.test/api/auth/register", {
    method: "POST", headers: { "content-type": "application/json" }, body: "{}"
  }), { DB: {} });
  assert.equal(noOrigin.status, 403);
});
test("registration validates consent, fields and content type before writing", async () => {
  let writes = 0;
  const DB = { prepare() { return { bind() { return this; }, async run() { writes++; return { success: true }; }, async first() { return null; } }; } };
  const wrongType = await worker.fetch(req("/api/auth/register", "POST", "{}", { "content-type": "text/plain" }), { DB });
  assert.equal(wrongType.status, 400);
  const noConsent = await worker.fetch(req("/api/auth/register", "POST",
    JSON.stringify({ email: "test@example.com", fullName: "Test User", password: "correct-horse-battery", acceptDataPolicy: false }),
    { "content-type": "application/json" }), { DB });
  assert.equal(noConsent.status, 400);
  assert.equal(writes, 0);
});
test("private CV endpoints require a session and do not leak candidate identifiers", async () => {
  const DB = { prepare() { return { bind() { return this; }, async first() { return null; }, async run() { return { success: true }; } }; } };
  const upload = await worker.fetch(req("/api/cv/upload", "POST", new FormData()), { DB, CV_BUCKET: {} });
  assert.equal(upload.status, 401);
  const draft = await worker.fetch(req("/api/cv/draft"), { DB });
  assert.equal(draft.status, 401);
});
test("logout clears the host-only secure session cookie", async () => {
  const DB = { prepare() { return { bind() { return this; }, async run() { return { success: true }; }, async first() { return null; } }; } };
  const response = await worker.fetch(req("/api/auth/logout", "POST", null, { cookie: "__Host-laboral_session=bad-token" }), { DB });
  assert.equal(response.status, 200);
  assert.match(response.headers.get("set-cookie"), /HttpOnly; Secure; SameSite=Lax/);
  assert.match(response.headers.get("set-cookie"), /Max-Age=0/);
});

test("candidate portal is served through the same-origin assets binding", async () => {
  const assets = { async fetch(request) {
    assert.equal(new URL(request.url).pathname, "/candidate-portal.html");
    return new Response("<!doctype html><title>Mi perfil laboral</title>", {
      headers: { "content-type": "text/html; charset=utf-8" }
    });
  } };
  const response = await worker.fetch(req("/candidato"), { ASSETS: assets });
  assert.equal(response.status, 200);
  assert.match(await response.text(), /Mi perfil laboral/);
});

test("profile editing and confirmation require an authenticated same-origin session", async () => {
  const DB = { prepare() { return { bind() { return this; }, async first() { return null; }, async run() { return { success: true }; } }; } };
  const edit = await worker.fetch(req("/api/cv/draft", "PUT",
    JSON.stringify({ profile: { fullName: "Ana Pérez" } }),
    { "content-type": "application/json" }), { DB });
  assert.equal(edit.status, 401);
  const confirm = await worker.fetch(req("/api/profile/confirm", "POST",
    JSON.stringify({ confirm: true }),
    { "content-type": "application/json" }), { DB });
  assert.equal(confirm.status, 401);
  const wrongOrigin = await worker.fetch(req("/api/profile/confirm", "POST",
    JSON.stringify({ confirm: true }),
    { "content-type": "application/json", origin: "https://attacker.example" }), { DB });
  assert.equal(wrongOrigin.status, 403);
});

test("manual profile draft creation requires a candidate session", async () => {
  const DB = { prepare() { return { bind() { return this; }, async first() { return null; }, async run() { return { success: true }; } }; } };
  const response = await worker.fetch(req("/api/profile/draft", "POST", "{}", {
    "content-type": "application/json"
  }), { DB });
  assert.equal(response.status, 401);
});


test("personal data export requires a session and excludes storage keys and credentials", async () => {
  const denied = await worker.fetch(req("/api/privacy/export"), { DB: {
    prepare() { return { bind() { return this; }, async first() { return null; }, async all() { return { results: [] }; } }; }
  }});
  assert.equal(denied.status, 401);

  const candidate = { candidate_id: "candidate-1234567890", email: "ana@example.com", full_name: "Ana", city: "Morón", province: "Buenos Aires" };
  const DB = {
    prepare(sql) {
      return {
        bind() { return this; },
        async first() {
          if (sql.includes("FROM candidate_sessions")) return candidate;
          if (sql.includes("FROM candidates WHERE id")) return {
            id: candidate.candidate_id, email: candidate.email, full_name: candidate.full_name,
            city: candidate.city, province: candidate.province, profile_json: "{}", created_at: "2026-11-28", updated_at: "2026-11-28"
          };
          return null;
        },
        async all() {
          if (sql.includes("FROM cv_documents")) return { results: [{
            id: "doc-1234567890123456", original_file_name: "cv.pdf", content_type: "application/pdf",
            size_bytes: 1234, sha256: "abc", status: "needs_review", r2_key: "private/secret"
          }] };
          return { results: [] };
        }
      };
    }
  };
  const response = await worker.fetch(req("/api/privacy/export", "GET", undefined, {
    cookie: "__Host-laboral_session=AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA"
  }), { DB });
  assert.equal(response.status, 200);
  assert.equal(response.headers.get("cache-control"), "no-store");
  const body = await response.json();
  assert.equal(body.account.email, "ana@example.com");
  assert.equal(body.cvDocuments[0].original_file_name, "cv.pdf");
  assert.equal(body.cvDocuments[0].downloadPath, "/api/privacy/cv/doc-1234567890123456");
  assert.equal("r2_key" in body.cvDocuments[0], false);
  assert.equal("password_hash" in body.account, false);
});

test("CV download is scoped to the authenticated candidate and never exposes the R2 key", async () => {
  const candidate = { candidate_id: "candidate-1234567890", email: "ana@example.com", full_name: "Ana", city: null, province: null };
  const DB = {
    prepare(sql) {
      return {
        bind() { return this; },
        async first() {
          if (sql.includes("FROM candidate_sessions")) return candidate;
          if (sql.includes("FROM cv_documents")) return { r2_key: "private/secret", original_file_name: "mi cv.pdf" };
          return null;
        },
        async all() { return { results: [] }; }
      };
    }
  };
  let requestedKey = "";
  const CV_BUCKET = { async get(key) { requestedKey = key; return { async arrayBuffer() { return new TextEncoder().encode("%PDF-test").buffer; } }; } };
  const response = await worker.fetch(req("/api/privacy/cv/doc-1234567890123456", "GET", undefined, {
    cookie: "__Host-laboral_session=AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA"
  }), { DB, CV_BUCKET });
  assert.equal(response.status, 200);
  assert.equal(requestedKey, "private/secret");
  assert.match(response.headers.get("content-disposition"), /mi_cv.pdf/);
  assert.equal(response.headers.get("cache-control"), "no-store");
  assert.equal(await response.text(), "%PDF-test");
});


test("account deletion requires same-origin explicit confirmation", async () => {
  const noOrigin = await worker.fetch(new Request("https://app.example.test/api/privacy/delete", {
    method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ confirm: true })
  }), { DB: {} });
  assert.equal(noOrigin.status, 403);
  const noConfirm = await worker.fetch(req("/api/privacy/delete", "POST", JSON.stringify({ confirm: false }), {
    "content-type": "application/json"
  }), { DB: {} });
  assert.equal(noConfirm.status, 400);
});

test("candidate deletion stays pending on R2 failure and safely completes on retry", async () => {
  const candidate = {
    candidate_id: "candidate-1234567890", email: "ana@example.com",
    full_name: "Ana", city: "Morón", province: "Buenos Aires"
  };
  const state = { candidateExists: true, deletionStatus: "active", requestStatus: null, requestCandidateId: candidate.candidate_id };
  const queries = [];
  const DB = {
    prepare(sql) {
      const statement = { sql, values: [], bind(...values) { this.values = values; return this; },
        async first() {
          queries.push(sql);
          if (sql.includes("FROM candidate_sessions")) {
            if (sql.includes("deletion_status = 'active'") && state.deletionStatus !== "active") return null;
            return state.candidateExists ? candidate : null;
          }
          if (sql.includes("SELECT deletion_status FROM candidates")) return state.candidateExists ? { deletion_status: state.deletionStatus } : null;
          if (sql.includes("SELECT COUNT(*) AS count FROM cv_documents")) return { count: 0 };
          if (sql.includes("FROM candidate_deletion_requests")) return state.requestStatus ? { status: state.requestStatus } : null;
          return null;
        },
        async all() {
          queries.push(sql);
          if (sql.includes("FROM cv_documents")) return { results: [{ id: "doc-1234567890123456", r2_key: "private/candidates/test/cv/one.pdf" }] };
          return { results: [] };
        },
        async run() {
          queries.push(sql);
          if (sql.includes("failure_code = 'storage_binding_unavailable'")) state.failureCode = "storage_binding_unavailable";
          if (sql.includes("failure_code = 'storage_cleanup_failed'")) state.failureCode = "storage_cleanup_failed";
          if (sql.includes("failure_code = 'database_cleanup_failed'")) state.failureCode = "database_cleanup_failed";
          return { success: true, meta: { changes: 1 } };
        }
      };
      return statement;
    },
    async batch(statements) {
      queries.push(...statements.map((statement) => statement.sql));
      if (statements.some((statement) => statement.sql.includes("UPDATE candidates SET deletion_status"))) {
        state.deletionStatus = "pending";
        state.requestStatus = "pending";
        return statements.map(() => ({ success: true, meta: { changes: 1 } }));
      }
      if (statements.some((statement) => statement.sql.includes("UPDATE cv_documents SET status = 'deleted'"))) {
        return statements.map(() => ({ success: true, meta: { changes: 1 } }));
      }
      assert.equal(statements.length, 11);
      state.requestStatus = "completed";
      state.requestCandidateId = null;
      state.candidateExists = false;
      return statements.map((statement, index) => ({
        success: true, meta: { changes: index === 10 ? 1 : 0 }
      }));
    }
  };
  let failStorage = true;
  const deletedKeys = [];
  const CV_BUCKET = {
    async delete(key) {
      deletedKeys.push(key);
      if (failStorage) throw new Error("temporary R2 failure");
    }
  };
  const headers = {
    "content-type": "application/json",
    cookie: "__Host-laboral_session=AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA"
  };
  const first = await worker.fetch(req("/api/privacy/delete", "POST", JSON.stringify({ confirm: true }), headers), { DB, CV_BUCKET });
  assert.equal(first.status, 503);
  assert.equal((await first.json()).status, "deletion_pending");
  assert.equal(state.candidateExists, true);
  assert.equal(state.deletionStatus, "pending");
  assert.equal(state.requestStatus, "pending");
  assert.equal(state.failureCode, "storage_cleanup_failed");
  assert.equal(queries.some((sql) => sql.includes("DELETE FROM candidates")), false);

  const blocked = await worker.fetch(req("/api/cv/draft"), { DB });
  assert.equal(blocked.status, 401);

  failStorage = false;
  const retry = await worker.fetch(req("/api/privacy/delete", "POST", JSON.stringify({ confirm: true }), headers), { DB, CV_BUCKET });
  assert.equal(retry.status, 200);
  assert.equal((await retry.json()).status, "deleted");
  assert.equal(retry.headers.get("set-cookie").includes("Max-Age=0"), true);
  assert.equal(state.candidateExists, false);
  assert.equal(state.requestStatus, "completed");
  assert.equal(state.requestCandidateId, null);
  assert.equal(deletedKeys.length, 2);
  assert.equal(deletedKeys[0], deletedKeys[1]);
  assert.equal(queries.some((sql) => sql.includes("UPDATE cv_documents SET status = 'deleted'")), true);
  for (const table of ["application_evidence", "audit_events", "applications", "candidate_profile_drafts", "cv_documents", "candidate_consents", "candidate_sessions", "candidate_auth", "candidate_auth_attempts"]) {
    assert.equal(queries.some((sql) => sql.includes("DELETE FROM " + table)), true, "missing cleanup for " + table);
  }
});

test("deletion route rejects unauthenticated requests and never runs cleanup without a session", async () => {
  let batches = 0;
  const DB = {
    prepare() { return { bind() { return this; }, async first() { return null; }, async all() { return { results: [] }; }, async run() { return { success: true }; } }; },
    async batch() { batches++; return []; }
  };
  const response = await worker.fetch(req("/api/privacy/delete", "POST", JSON.stringify({ confirm: true }), {
    "content-type": "application/json"
  }), { DB, CV_BUCKET: { async delete() {} } });
  assert.equal(response.status, 401);
  assert.equal(batches, 0);
});


test("pending deletion status remains available to the same session after a reload", async () => {
  const candidate = { candidate_id: "candidate-1234567890", email: "ana@example.com", full_name: "Ana", city: null, province: null };
  const DB = {
    prepare(sql) {
      return {
        bind() { return this; },
        async first() {
          if (sql.includes("FROM candidate_sessions")) return candidate;
          if (sql.includes("FROM candidate_deletion_requests")) return {
            status: "pending", failure_code: "storage_cleanup_failed",
            created_at: "2026-11-28T10:00:00.000Z", updated_at: "2026-11-28T10:01:00.000Z"
          };
          return null;
        }
      };
    }
  };
  const response = await worker.fetch(req("/api/privacy/deletion-status", "GET", undefined, {
    cookie: "__Host-laboral_session=AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA"
  }), { DB });
  assert.equal(response.status, 200);
  const body = await response.json();
  assert.equal(body.status, "deletion_pending");
  assert.equal(body.retryable, true);
  assert.equal(body.failureCode, "storage_cleanup_failed");
});


test("candidate deletion caps R2 cleanup to 20 CV objects per request", async () => {
  const candidate = { candidate_id: "candidate-1234567890", email: "ana@example.com", full_name: "Ana", city: null, province: null };
  let pending = false;
  let deleted = 0;
  let finalD1Batch = false;
  const DB = {
    prepare(sql) {
      return {
        sql, bind() { return this; },
        async first() {
          if (sql.includes("FROM candidate_sessions")) return candidate;
          if (sql.includes("SELECT deletion_status FROM candidates")) return { deletion_status: pending ? "pending" : "active" };
          if (sql.includes("FROM candidate_deletion_requests")) return { status: "pending" };
          if (sql.includes("SELECT COUNT(*) AS count FROM cv_documents")) return { count: 1 };
          return null;
        },
        async all() {
          if (sql.includes("FROM cv_documents")) return { results: Array.from({ length: 20 }, (_, index) => ({
            id: "doc-" + String(index).padStart(16, "0"), r2_key: "private/cv-" + index
          })) };
          return { results: [] };
        },
        async run() { return { success: true, meta: { changes: 1 } }; }
      };
    },
    async batch(statements) {
      if (statements.some((statement) => statement.sql.includes("UPDATE candidates SET deletion_status"))) {
        pending = true;
        return statements.map(() => ({ success: true, meta: { changes: 1 } }));
      }
      if (statements.every((statement) => statement.sql.includes("UPDATE cv_documents SET status = 'deleted'"))) {
        assert.equal(statements.length, 20);
        return statements.map(() => ({ success: true, meta: { changes: 1 } }));
      }
      finalD1Batch = true;
      return [];
    }
  };
  const CV_BUCKET = { async delete() { deleted++; } };
  const response = await worker.fetch(req("/api/privacy/delete", "POST", JSON.stringify({ confirm: true }), {
    "content-type": "application/json",
    cookie: "__Host-laboral_session=AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA"
  }), { DB, CV_BUCKET });
  assert.equal(response.status, 202);
  assert.equal((await response.json()).error, "MORE_CV_FILES_TO_DELETE");
  assert.equal(deleted, 20);
  assert.equal(pending, true);
  assert.equal(finalD1Batch, false);
});
