import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { ConservativeCvFieldParser } from "../dist/services/conservative-cv-field-parser.js";
import { mapCvDraftToCandidateProfileDraft } from "../dist/services/cv-profile-draft.js";
import { createCvDraft } from "../dist/services/cv-ingestion.js";

describe("CV to candidate profile draft mapping", () => {
  it("maps only supported fields and keeps evidence unconfirmed", async () => {
    const source = "Nombre completo: Ana Pérez\nEmail: ana@example.com\nHabilidades: Excel, Atención al cliente";
    const cv = await createCvDraft({
      fileName: "cv.pdf",
      mimeType: "application/pdf",
      declaredSize: 10,
      bytes: new Uint8Array([...new TextEncoder().encode("%PDF-"), 1, 2, 3, 4, 5])
    }, { async extract() { return { pages: [source] }; } }, new ConservativeCvFieldParser());

    const profile = mapCvDraftToCandidateProfileDraft(cv);
    assert.equal(profile.status, "needs_candidate_review");
    assert.equal(profile.suggestedProfile.fullName, "Ana Pérez");
    assert.deepEqual(profile.suggestedProfile.skills, ["Excel", "Atención al cliente"]);
    assert.equal(profile.sourceEvidence.fullName.confirmedByCandidate, false);
    assert.ok(profile.missingRequiredFields.includes("targetRoles"));
    assert.ok(profile.missingRequiredFields.includes("workExperience"));
    assert.equal(profile.suggestedProfile.workExperience, undefined);
  });

  it("does not fill missing profile preferences with invented defaults", () => {
    const profile = mapCvDraftToCandidateProfileDraft({
      status: "needs_review",
      originalFileName: "cv.pdf",
      pageCount: 1,
      fields: {
        fullName: {
          value: "Ana Pérez", page: 1, evidence: "Nombre: Ana Pérez",
          confidence: 0.9, confirmedByCandidate: false
        }
      },
      warnings: []
    });
    assert.equal(profile.suggestedProfile.workModality, undefined);
    assert.equal(profile.suggestedProfile.availability, undefined);
    assert.equal(profile.suggestedProfile.salaryNegotiable, undefined);
    assert.ok(profile.missingRequiredFields.includes("salaryNegotiable"));
  });
});
