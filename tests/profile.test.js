import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { validateCandidateProfile } from "../dist/policy/profile.js";

const validProfile = {
  fullName: "Ana Pérez",
  email: "ana@example.com",
  phone: "+54 11 1234-5678",
  city: "Morón",
  province: "Buenos Aires",
  targetRoles: ["Operaria"],
  preferredLocations: ["Morón", "Ituzaingó"],
  workModality: "onsite",
  workSchedule: "full_time",
  hasExperience: false,
  skills: ["Trabajo en equipo"],
  availability: "immediate"
};

describe("candidate profile validation", () => {
  it("accepts and normalizes a complete profile", () => {
    const result = validateCandidateProfile(validProfile);
    assert.equal(result.valid, true);
    assert.equal(result.normalized.email, "ana@example.com");
    assert.equal(result.normalized.salaryCurrency, "ARS");
  });

  it("rejects missing contact and job preferences", () => {
    const result = validateCandidateProfile({ ...validProfile, email: "mal", phone: "", targetRoles: [] });
    assert.equal(result.valid, false);
    assert.ok(result.errors.includes("EMAIL_INVALID"));
    assert.ok(result.errors.includes("PHONE_INVALID"));
    assert.ok(result.errors.includes("TARGET_ROLES_INVALID"));
  });

  it("rejects unsupported enum values and negative salary", () => {
    const result = validateCandidateProfile({
      ...validProfile, workModality: "anywhere", availability: "yesterday", salaryExpectation: -1
    });
    assert.equal(result.valid, false);
    assert.ok(result.errors.includes("WORK_MODALITY_INVALID"));
    assert.ok(result.errors.includes("AVAILABILITY_INVALID"));
    assert.ok(result.errors.includes("SALARY_EXPECTATION_INVALID"));
  });

  it("deduplicates and trims lists without inventing values", () => {
    const result = validateCandidateProfile({
      ...validProfile, targetRoles: [" Operaria ", "Operaria", ""], skills: [" orden ", "orden"]
    });
    assert.equal(result.valid, true);
    assert.deepEqual(result.normalized.targetRoles, ["Operaria"]);
    assert.deepEqual(result.normalized.skills, ["orden"]);
  });

  it("rejects non-object input", () => {
    assert.equal(validateCandidateProfile(null).valid, false);
    assert.equal(validateCandidateProfile([]).valid, false);
  });
});