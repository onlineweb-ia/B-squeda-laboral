import type { SourcePolicy, SubmissionEvidence } from "../domain/types.js";

export function canAutomateSubmission(policy: SourcePolicy): boolean {
  if (!policy.reviewedAt || !policy.termsUrl) return false;
  return ["approved_api", "approved_browser"].includes(policy.automationMode);
}

export function canClaimSent(evidence: SubmissionEvidence | null): boolean {
  return Boolean(
    evidence &&
    evidence.reference.trim().length > 0 &&
    evidence.capturedAt.trim().length > 0
  );
}

export function assertSubmissionAllowed(input: {
  policy: SourcePolicy;
  consentActive: boolean;
  profileComplete: boolean;
  duplicate: boolean;
}): void {
  if (!canAutomateSubmission(input.policy)) {
    throw new Error("SUBMISSION_BLOCKED: source policy does not authorize automation");
  }
  if (!input.consentActive) {
    throw new Error("SUBMISSION_BLOCKED: candidate consent is missing or expired");
  }
  if (!input.profileComplete) {
    throw new Error("SUBMISSION_BLOCKED: required candidate facts are incomplete");
  }
  if (input.duplicate) {
    throw new Error("SUBMISSION_BLOCKED: duplicate application");
  }
}
