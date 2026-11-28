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
