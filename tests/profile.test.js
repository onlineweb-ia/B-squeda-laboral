import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { validateCandidateProfile } from "../dist/policy/profile.js";

const validProfile = {
  fullName: "Ana Pérez", email: "ana@example.com", phone: "+54 11 1234-5678",
  city: "Morón", province: "Buenos Aires", targetRoles: ["Operaria"],
  preferredLocations: ["Morón", "Ituzaingó"], workModality: "onsite",
  workSchedule: "full_time", hasExperience: false, skills: ["Trabajo en equipo"],
  availability: "immediate"
};

describe("candidate profile validation", () => {
  it("accepts and normalizes a complete profile with safe defaults", () => {
    const result = validateCandidateProfile(validProfile);
    assert.equal(result.valid, true);
    assert.equal(result.normalized.email, "ana@example.com");
    assert.equal(result.normalized.salaryCurrency, "ARS");
    assert.equal(result.normalized.salaryPeriod, "monthly");
    assert.equal(result.normalized.salaryNegotiable, true);
    assert.deepEqual(result.normalized.workExperience, []);
  });
  it("rejects missing contact and job preferences", () => {
    const result = validateCandidateProfile({ ...validProfile, email: "mal", phone: "", targetRoles: [] });
    assert.equal(result.valid, false);
    assert.ok(result.errors.includes("EMAIL_INVALID"));
    assert.ok(result.errors.includes("PHONE_INVALID"));
    assert.ok(result.errors.includes("TARGET_ROLES_INVALID"));
  });
  it("rejects unsupported enum values and negative salary", () => {
    const result = validateCandidateProfile({ ...validProfile, workModality: "anywhere", availability: "yesterday", salaryExpectation: -1 });
    assert.equal(result.valid, false);
    assert.ok(result.errors.includes("WORK_MODALITY_INVALID"));
    assert.ok(result.errors.includes("AVAILABILITY_INVALID"));
    assert.ok(result.errors.includes("SALARY_EXPECTATION_INVALID"));
  });
  it("normalizes lists without silently truncating invalid values", () => {
    const result = validateCandidateProfile({ ...validProfile, targetRoles: [" Operaria ", "Operaria"], skills: [" orden ", "orden"] });
    assert.equal(result.valid, true);
    assert.deepEqual(result.normalized.targetRoles, ["Operaria"]);
    assert.deepEqual(result.normalized.skills, ["orden"]);
  });
  it("rejects contradictory experience declarations", () => {
    const result = validateCandidateProfile({ ...validProfile, hasExperience: false, workExperience: [{ role: "Operario", startDate: "2024-01", current: true }] });
    assert.ok(result.errors.includes("EXPERIENCE_CONTRADICTION"));
  });
  it("accepts structured experience, education, licenses and languages", () => {
    const result = validateCandidateProfile({
      ...validProfile, hasExperience: true,
      workExperience: [{ role: "Repositor", company: "Comercio", startDate: "2022-03", endDate: "2024-01", current: false }],
      education: [{ institution: "Escuela 1", qualification: "Secundario", status: "completed", year: 2015 }],
      licenses: ["B1"], languages: [{ language: "Inglés", level: "basic" }]
    });
    assert.equal(result.valid, true, JSON.stringify(result.errors));
    assert.equal(result.normalized.workExperience[0].role, "Repositor");
    assert.equal(result.normalized.languages[0].level, "basic");
    assert.deepEqual(result.normalized.licenses, ["B1"]);
  });
  it("rejects malformed dates, education and language levels", () => {
    const result = validateCandidateProfile({
      ...validProfile, hasExperience: true,
      workExperience: [{ role: "Operario", startDate: "2024-13", current: true }],
      education: [{ institution: "", qualification: "Secundario", status: "finished" }],
      languages: [{ language: "Inglés", level: "fluent" }]
    });
    assert.equal(result.valid, false);
    assert.ok(result.errors.includes("WORK_EXPERIENCE_ENTRY_INVALID"));
    assert.ok(result.errors.includes("EDUCATION_ENTRY_INVALID"));
    assert.ok(result.errors.includes("LANGUAGE_ENTRY_INVALID"));
  });
  it("rejects non-object input", () => {
    assert.equal(validateCandidateProfile(null).valid, false);
    assert.equal(validateCandidateProfile([]).valid, false);
  });
});