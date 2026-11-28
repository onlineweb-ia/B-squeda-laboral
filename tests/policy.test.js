import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  canAutomateSubmission,
  canClaimSent,
  assertSubmissionAllowed
} from "../dist/policy/automation.js";

describe("Correct controls", () => {
  it("blocks unknown or unreviewed sources", () => {
    assert.equal(canAutomateSubmission({
      sourceId: "unknown",
      automationMode: "deny",
      reviewedAt: null,
      termsUrl: null,
      notes: ""
    }), false);
  });

  it("does not claim sent without receipt evidence", () => {
    assert.equal(canClaimSent(null), false);
    assert.equal(canClaimSent({
      kind: "portal_confirmation",
      reference: "",
      capturedAt: new Date().toISOString()
    }), false);
  });

  it("blocks Bumeran/manual handoff from automated submission", () => {
    assert.throws(() => assertSubmissionAllowed({
      policy: {
        sourceId: "bumeran",
        automationMode: "manual_handoff",
        reviewedAt: "2026-11-28",
        termsUrl: "https://www.bumeran.com.ar/terminos-y-condiciones",
        notes: "Manual handoff only"
      },
      consentActive: true,
      profileComplete: true,
      duplicate: false
    }), /source policy does not authorize automation/);
  });

  it("blocks duplicate submissions", () => {
    assert.throws(() => assertSubmissionAllowed({
      policy: {
        sourceId: "example",
        automationMode: "approved_api",
        reviewedAt: "2026-11-28",
        termsUrl: "https://example.com/terms",
        notes: ""
      },
      consentActive: true,
      profileComplete: true,
      duplicate: true
    }), /duplicate application/);
  });
});
