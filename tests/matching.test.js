import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { scoreCandidateForJob } from "../dist/policy/matching.js";

const candidate = {
  fullName: "Ana Pérez", email: "ana@example.com", phone: "+54 11 1234-5678",
  city: "Morón", province: "Buenos Aires", targetRoles: ["Operaria de depósito"],
  preferredLocations: ["Morón", "Ituzaingó"], workModality: "onsite",
  workSchedule: "full_time", availability: "immediate", hasExperience: true,
  workExperience: [
    { role: "Operaria", startDate: "2022-01", endDate: "2023-12", current: false },
    { role: "Repositora", startDate: "2024-01", current: true }
  ],
  education: [], skills: ["Picking", "Control de stock"], licenses: ["B1"], languages: [],
  salaryCurrency: "ARS", salaryPeriod: "monthly", salaryNegotiable: true
};
const job = {
  id: "job-1", title: "Operaria de depósito", alternativeTitles: ["Operaria"],
  location: "Morón", modality: "onsite", schedule: "full_time",
  requiredSkills: ["Picking"], preferredSkills: ["Control de stock"],
  requiredLicenses: ["B1"], minimumExperienceMonths: 12
};

describe("explainable candidate-job matching", () => {
  it("scores a matching profile and explains each factor", () => {
    const result = scoreCandidateForJob(candidate, job, "2026-11");
    assert.equal(result.score, 100);
    assert.equal(result.status, "eligible");
    assert.equal(result.blockers.length, 0);
    assert.equal(result.factors.length, 7);
  });
  it("blocks a candidate missing a mandatory license", () => {
    const result = scoreCandidateForJob({ ...candidate, licenses: [] }, job, "2026-11");
    assert.equal(result.status, "blocked");
    assert.ok(result.blockers[0].includes("B1"));
  });
  it("marks partial compatibility for review instead of auto-rejecting", () => {
    const result = scoreCandidateForJob({ ...candidate, skills: ["Picking"], workModality: "remote" }, job, "2026-11");
    assert.equal(result.status, "review");
    assert.ok(result.score < 70);
  });
  it("does not double-count overlapping employment periods", () => {
    const profile = { ...candidate, workExperience: [
      { role: "A", startDate: "2020-01", endDate: "2022-12", current: false },
      { role: "B", startDate: "2021-01", endDate: "2023-12", current: false }
    ]};
    const result = scoreCandidateForJob(profile, { ...job, minimumExperienceMonths: 48 }, "2026-11");
    assert.ok(result.factors.find(x => x.factor === "experience").explanation.includes("48 de 48"));
  });
  it("rejects invalid evaluation month", () => {
    assert.throws(() => scoreCandidateForJob(candidate, job, "2026-13"), /EVALUATION_MONTH_INVALID/);
  });
});
