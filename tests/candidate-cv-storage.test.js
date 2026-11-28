import test from "node:test";
import assert from "node:assert/strict";
import { saveCandidateCvDraft } from "../dist/services/candidate-cv-storage.js";

function makeDependencies(options = {}) {
  const calls = [];
  const objects = new Map();
  const db = {
    prepare(sql) {
      return {
        bind(...values) {
          return {
            async run() {
              calls.push({ sql, values });
              if (options.failOn && sql.includes(options.failOn)) return { success: false };
              return { success: true, meta: { changes: 1 } };
            }
          };
        }
      };
    }
  };
  const bucket = {
    async put(key, bytes, metadata) { objects.set(key, { bytes, metadata }); },
    async delete(key) { objects.delete(key); }
  };
  return { calls, objects, db, bucket };
}

const upload = {
  fileName: "../../cv candidato.pdf",
  mimeType: "application/pdf",
  declaredSize: 10,
  bytes: new TextEncoder().encode("%PDF-1.7\nX")
};

const extractor = { async extract() { return { pages: ["Nombre completo: Ana Pérez\nEmail: ana@example.com"] }; } };
const parser = { async parse() {
  return {
    fullName: { value: "Ana Pérez", page: 1, evidence: "Nombre completo: Ana Pérez", confidence: 0.98 },
    email: { value: "ana@example.com", page: 1, evidence: "ana@example.com", confidence: 0.99 }
  };
} };

test("stores original PDF privately and persists extracted draft without confirming it", async () => {
  const deps = makeDependencies();
  const result = await saveCandidateCvDraft("candidate_1234567890", upload, {
    ...deps, extractor, parser, now: () => new Date("2026-11-28T12:00:00.000Z"),
    createId: (() => { let n = 0; return () => `id_${++n}_123456789012`; })()
  });
  assert.equal(result.status, "needs_candidate_review");
  assert.equal(result.suggestedProfile.fullName, "Ana Pérez");
  assert.equal(result.sourceEvidence.fullName.confirmedByCandidate, false);
  assert.ok(result.missingRequiredFields.includes("targetRoles"));
  assert.equal(deps.objects.size, 1);
  const [stored] = [...deps.objects.entries()];
  assert.match(stored[0], /^private\/candidates\/candidate_1234567890\/cv\//);
  assert.equal(stored[1].metadata.httpMetadata.contentType, "application/pdf");
  assert.equal(deps.calls.length, 2);
  assert.match(deps.calls[0].sql, /INSERT INTO cv_documents/);
  assert.match(deps.calls[1].sql, /INSERT INTO candidate_profile_drafts/);
  assert.equal(deps.calls[0].values[3], "cv_candidato.pdf");
});

test("compensates the private PDF object when database persistence fails", async () => {
  const deps = makeDependencies({ failOn: "INSERT INTO candidate_profile_drafts" });
  await assert.rejects(
    () => saveCandidateCvDraft("candidate_1234567890", upload, { ...deps, extractor, parser }),
    /CV_PERSISTENCE_FAILED/
  );
  assert.equal(deps.objects.size, 0);
  assert.ok(deps.calls.some((call) => call.sql.startsWith("DELETE FROM cv_documents")));
});

test("rejects an untrusted or malformed candidate identifier before storage", async () => {
  const deps = makeDependencies();
  await assert.rejects(
    () => saveCandidateCvDraft("../other-user", upload, { ...deps, extractor, parser }),
    /CANDIDATE_ID_INVALID/
  );
  assert.equal(deps.objects.size, 0);
  assert.equal(deps.calls.length, 0);
});
