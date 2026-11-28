import type { CandidateProfile } from "../domain/candidate.js";
import { validateCandidateProfile } from "../policy/profile.js";

const EDITABLE_FIELDS = new Set<keyof CandidateProfile>([
  "fullName", "email", "phone", "city", "province", "targetRoles",
  "preferredLocations", "workModality", "workSchedule", "availability",
  "hasExperience", "experienceSummary", "workExperience", "educationSummary",
  "education", "skills", "licenses", "languages", "salaryExpectation",
  "salaryNegotiable"
]);
const REQUIRED_FIELDS: (keyof CandidateProfile)[] = [
  "fullName", "email", "phone", "city", "province", "targetRoles",
  "preferredLocations", "workModality", "workSchedule", "availability",
  "hasExperience", "workExperience", "education", "skills", "licenses",
  "languages", "salaryCurrency", "salaryPeriod", "salaryNegotiable"
];

export function mergeCandidateProfileDraft(
  existing: unknown,
  patch: unknown
): { profile: Record<string, unknown>; changedFields: string[]; errors: string[] } {
  if (!existing || typeof existing !== "object" || Array.isArray(existing) ||
      !patch || typeof patch !== "object" || Array.isArray(patch)) {
    return { profile: {}, changedFields: [], errors: ["PROFILE_PATCH_INVALID"] };
  }
  const profile = { ...(existing as Record<string, unknown>) };
  const changedFields: string[] = [];
  const errors: string[] = [];
  for (const [key, value] of Object.entries(patch as Record<string, unknown>)) {
    if (!EDITABLE_FIELDS.has(key as keyof CandidateProfile)) {
      errors.push("PROFILE_FIELD_NOT_EDITABLE");
      continue;
    }
    profile[key] = value;
    changedFields.push(key);
  }
  return { profile, changedFields, errors };
}

export function validateCandidateProfileDraft(input: unknown): {
  valid: boolean; errors: string[]; missingRequiredFields: string[]; normalized?: CandidateProfile;
} {
  if (!input || typeof input !== "object" || Array.isArray(input)) {
    return { valid: false, errors: ["PROFILE_INVALID"], missingRequiredFields: [...REQUIRED_FIELDS] };
  }
  const raw = input as Record<string, unknown>;
  const missingRequiredFields = REQUIRED_FIELDS.filter((key) => {
    const value = raw[key];
    if (value === undefined || value === null) return true;
    if (typeof value === "string") return value.trim().length === 0;
    if (Array.isArray(value)) return key === "preferredLocations" && value.length === 0;
    return false;
  });
  const result = validateCandidateProfile(input);
  return {
    valid: result.valid && missingRequiredFields.length === 0,
    errors: result.errors,
    missingRequiredFields,
    ...(result.normalized ? { normalized: result.normalized } : {})
  };
}
