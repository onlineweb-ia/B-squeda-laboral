import test from "node:test";
import assert from "node:assert/strict";
import worker, { handleRequest } from "../dist/worker.js";

function request(path, method = "GET") {
  return new Request(`https://example.test${path}`, { method });
}

test("health route is live and does not require database bindings", async () => {
  const response = await worker.fetch(request("/health"), {});
  assert.equal(response.status, 200);
  assert.deepEqual(await response.json(), { status: "ok" });
  assert.equal(response.headers.get("cache-control"), "no-store");
});

test("readiness fails closed when D1 is missing", async () => {
  const response = await handleRequest(request("/ready"), {});
  assert.equal(response.status, 503);
  assert.deepEqual(await response.json(), { status: "not_ready" });
});

test("readiness checks D1 and does not expose database errors", async () => {
  const db = { prepare(sql) {
    assert.equal(sql, "SELECT 1 AS ready");
    return { async first() { return { ready: 1 }; } };
  } };
  const response = await handleRequest(request("/ready"), { DB: db });
  assert.equal(response.status, 200);
  assert.deepEqual(await response.json(), { status: "ready" });

  const brokenDb = { prepare() { return { async first() { throw new Error("private database detail"); } }; } };
  const failed = await handleRequest(request("/ready"), { DB: brokenDb });
  assert.equal(failed.status, 503);
  const failedBody = await failed.text();
  assert.equal(failedBody, JSON.stringify({ status: "not_ready" }));
  assert.doesNotMatch(failedBody, /private database detail/);
});

test("unknown routes and unsupported methods are rejected", async () => {
  const missing = await handleRequest(request("/admin"), {});
  assert.equal(missing.status, 404);
  const method = await handleRequest(request("/health", "POST"), {});
  assert.equal(method.status, 405);
  assert.equal(method.headers.get("content-type"), "application/json; charset=utf-8");
});
