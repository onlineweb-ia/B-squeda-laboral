import type { CandidateProfile } from "../domain/candidate.js";
import type { CvDraft } from "../domain/cv.js";

export type CandidateProfileField = keyof CandidateProfile;

export interface CandidateProfileDraft {
  status: "needs_candidate_review";
  suggestedProfile: Partial<CandidateProfile>;
  sourceEvidence: Partial<Record<CandidateProfileField, {
    page: number;
    evidence: string;
    confidence: number;
    confirmedByCandidate: false;
  }>>;
  missingRequiredFields: CandidateProfileField[];
}

const REQUIRED_PROFILE_FIELDS: CandidateProfileField[] = [
  "fullName", "email", "phone", "city", "province", "targetRoles",
  "preferredLocations", "workModality", "workSchedule", "availability",
  "hasExperience", "workExperience", "education", "skills", "licenses",
  "languages", "salaryCurrency", "salaryPeriod", "salaryNegotiable"
];

/**
 * Projects only parser fields that match CandidateProfile semantics.
 * This is still a suggestion: no field is considered candidate-confirmed.
 * Required preferences and structured records are intentionally left missing
 * unless a future reviewed form collects them explicitly.
 */
export function mapCvDraftToCandidateProfileDraft(cv: CvDraft): CandidateProfileDraft {
  const suggestedProfile: Partial<CandidateProfile> = {};
  const sourceEvidence: CandidateProfileDraft["sourceEvidence"] = {};

  const stringFields = ["fullName", "email", "phone", "city", "province",
    "experienceSummary", "educationSummary"] as const;
  for (const key of stringFields) {
    const extracted = cv.fields[key];
    if (extracted && typeof extracted.value === "string") {
      suggestedProfile[key] = extracted.value as never;
      sourceEvidence[key] = {
        page: extracted.page,
        evidence: extracted.evidence,
        confidence: extracted.confidence,
        confirmedByCandidate: false
      };
    }
  }

  for (const key of ["skills", "licenses"] as const) {
    const extracted = cv.fields[key];
    if (extracted && Array.isArray(extracted.value) &&
        extracted.value.every((item) => typeof item === "string")) {
      suggestedProfile[key] = [...extracted.value];
      sourceEvidence[key] = {
        page: extracted.page,
        evidence: extracted.evidence,
        confidence: extracted.confidence,
        confirmedByCandidate: false
      };
    }
  }

  const missingRequiredFields = REQUIRED_PROFILE_FIELDS.filter((key) =>
    suggestedProfile[key] === undefined
  );

  return {
    status: "needs_candidate_review",
    suggestedProfile,
    sourceEvidence,
    missingRequiredFields
  };
}
