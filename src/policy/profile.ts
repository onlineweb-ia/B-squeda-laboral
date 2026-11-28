import type { CandidateProfile, ProfileValidationResult } from "../domain/candidate.js";

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const ALLOWED_MODALITIES = new Set(["onsite", "hybrid", "remote", "any"]);
const ALLOWED_SCHEDULES = new Set(["full_time", "part_time", "shift", "weekends", "any"]);
const ALLOWED_AVAILABILITY = new Set(["immediate", "within_15_days", "within_30_days", "negotiable"]);

function clean(value: unknown): string {
  return typeof value === "string" ? value.trim().replace(/\s+/g, " ") : "";
}
function stringList(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  return [...new Set(value.filter((item): item is string => typeof item === "string")
    .map((item) => item.trim().replace(/\s+/g, " ")).filter(Boolean))];
}

export function validateCandidateProfile(input: unknown): ProfileValidationResult {
  if (!input || typeof input !== "object" || Array.isArray(input)) {
    return { valid: false, errors: ["PROFILE_INVALID: expected an object"] };
  }
  const raw = input as Record<string, unknown>;
  const fullName = clean(raw.fullName);
  const email = clean(raw.email).toLowerCase();
  const phone = clean(raw.phone);
  const city = clean(raw.city);
  const province = clean(raw.province);
  const targetRoles = stringList(raw.targetRoles);
  const preferredLocations = stringList(raw.preferredLocations);
  const skills = stringList(raw.skills);
  const workModality = clean(raw.workModality);
  const workSchedule = clean(raw.workSchedule);
  const availability = clean(raw.availability);
  const hasExperience = raw.hasExperience;
  const experienceSummary = clean(raw.experienceSummary);
  const educationSummary = clean(raw.educationSummary);
  const salaryExpectation = raw.salaryExpectation;

  const errors: string[] = [];
  if (fullName.length < 3 || fullName.length > 120) errors.push("FULL_NAME_INVALID");
  if (!EMAIL_RE.test(email) || email.length > 254) errors.push("EMAIL_INVALID");
  if (phone.replace(/\D/g, "").length < 8 || phone.length > 30) errors.push("PHONE_INVALID");
  if (!city || city.length > 100) errors.push("CITY_INVALID");
  if (!province || province.length > 100) errors.push("PROVINCE_INVALID");
  if (targetRoles.length < 1 || targetRoles.length > 10 || targetRoles.some((v) => v.length > 80)) errors.push("TARGET_ROLES_INVALID");
  if (preferredLocations.length > 20 || preferredLocations.some((v) => v.length > 100)) errors.push("PREFERRED_LOCATIONS_INVALID");
  if (!ALLOWED_MODALITIES.has(workModality)) errors.push("WORK_MODALITY_INVALID");
  if (!ALLOWED_SCHEDULES.has(workSchedule)) errors.push("WORK_SCHEDULE_INVALID");
  if (typeof hasExperience !== "boolean") errors.push("EXPERIENCE_FLAG_INVALID");
  if (hasExperience === true && experienceSummary.length > 4000) errors.push("EXPERIENCE_SUMMARY_TOO_LONG");
  if (educationSummary.length > 3000) errors.push("EDUCATION_SUMMARY_TOO_LONG");
  if (skills.length > 40 || skills.some((v) => v.length > 80)) errors.push("SKILLS_INVALID");
  if (!ALLOWED_AVAILABILITY.has(availability)) errors.push("AVAILABILITY_INVALID");
  if (salaryExpectation !== undefined && salaryExpectation !== null &&
      (typeof salaryExpectation !== "number" || !Number.isFinite(salaryExpectation) || salaryExpectation < 0 || salaryExpectation > 1000000000)) {
    errors.push("SALARY_EXPECTATION_INVALID");
  }

  if (errors.length) return { valid: false, errors };
  const normalized: CandidateProfile = {
    fullName, email, phone, city, province, targetRoles, preferredLocations,
    workModality: workModality as CandidateProfile["workModality"],
    workSchedule: workSchedule as CandidateProfile["workSchedule"],
    hasExperience: hasExperience as boolean,
    ...(experienceSummary ? { experienceSummary } : {}),
    ...(educationSummary ? { educationSummary } : {}),
    skills,
    ...(typeof salaryExpectation === "number" ? { salaryExpectation } : {}),
    salaryCurrency: "ARS",
    availability: availability as CandidateProfile["availability"]
  };
  return { valid: true, errors: [], normalized };
}