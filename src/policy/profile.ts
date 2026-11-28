import type {
  CandidateProfile,
  EducationRecord,
  LanguageSkill,
  ProfileValidationResult,
  WorkExperience
} from "../domain/candidate.js";

const EMAIL_RE = /^[^\\s@]+@[^\\s@]+\\.[^\\s@]+$/;
const ALLOWED_MODALITIES = new Set(["onsite", "hybrid", "remote", "any"]);
const ALLOWED_SCHEDULES = new Set(["full_time", "part_time", "shift", "weekends", "any"]);
const ALLOWED_AVAILABILITY = new Set(["immediate", "within_15_days", "within_30_days", "negotiable"]);
const ALLOWED_LANGUAGE_LEVELS = new Set(["basic", "intermediate", "advanced", "native"]);
const ALLOWED_EDUCATION_STATUS = new Set(["completed", "in_progress", "incomplete"]);
const MONTH_RE = /^\\d{4}-(0[1-9]|1[0-2])$/;

function clean(value: unknown): string {
  return typeof value === "string" ? value.trim().replace(/\\s+/g, " ") : "";
}
function stringList(value: unknown, maxItems: number, maxLength: number): string[] {
  if (!Array.isArray(value)) return [];
  return [...new Set(value.filter((item): item is string => typeof item === "string")
    .map((item) => item.trim().replace(/\\s+/g, " "))
    .filter((item) => item.length > 0 && item.length <= maxLength))].slice(0, maxItems);
}
function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value && typeof value === "object" && !Array.isArray(value));
}

export function validateCandidateProfile(input: unknown): ProfileValidationResult {
  if (!isRecord(input)) return { valid: false, errors: ["PROFILE_INVALID: expected an object"] };
  const raw = input;
  const fullName = clean(raw.fullName);
  const email = clean(raw.email).toLowerCase();
  const phone = clean(raw.phone);
  const city = clean(raw.city);
  const province = clean(raw.province);
  const targetRoles = stringList(raw.targetRoles, 10, 80);
  const preferredLocations = stringList(raw.preferredLocations, 20, 100);
  const skills = stringList(raw.skills, 40, 80);
  const licenses = stringList(raw.licenses, 20, 100);
  const workModality = clean(raw.workModality);
  const workSchedule = clean(raw.workSchedule);
  const availability = clean(raw.availability);
  const hasExperience = raw.hasExperience;
  const experienceSummary = clean(raw.experienceSummary);
  const educationSummary = clean(raw.educationSummary);
  const salaryExpectation = raw.salaryExpectation;
  const salaryNegotiable = raw.salaryNegotiable === undefined ? true : raw.salaryNegotiable;

  const errors: string[] = [];
  if (fullName.length < 3 || fullName.length > 120) errors.push("FULL_NAME_INVALID");
  if (!EMAIL_RE.test(email) || email.length > 254) errors.push("EMAIL_INVALID");
  if (phone.replace(/\\D/g, "").length < 8 || phone.length > 30) errors.push("PHONE_INVALID");
  if (!city || city.length > 100) errors.push("CITY_INVALID");
  if (!province || province.length > 100) errors.push("PROVINCE_INVALID");
  if (targetRoles.length < 1 || (Array.isArray(raw.targetRoles) && raw.targetRoles.length > 10) ||
      (Array.isArray(raw.targetRoles) && raw.targetRoles.some((v) => typeof v !== "string" || v.trim().length > 80))) errors.push("TARGET_ROLES_INVALID");
  if (raw.preferredLocations !== undefined && !Array.isArray(raw.preferredLocations)) errors.push("PREFERRED_LOCATIONS_INVALID");
  if (Array.isArray(raw.preferredLocations) && (raw.preferredLocations.length > 20 ||
      raw.preferredLocations.some((v) => typeof v !== "string" || v.trim().length > 100))) errors.push("PREFERRED_LOCATIONS_INVALID");
  if (!ALLOWED_MODALITIES.has(workModality)) errors.push("WORK_MODALITY_INVALID");
  if (!ALLOWED_SCHEDULES.has(workSchedule)) errors.push("WORK_SCHEDULE_INVALID");
  if (!ALLOWED_AVAILABILITY.has(availability)) errors.push("AVAILABILITY_INVALID");
  if (typeof hasExperience !== "boolean") errors.push("EXPERIENCE_FLAG_INVALID");
  if (experienceSummary.length > 4000) errors.push("EXPERIENCE_SUMMARY_TOO_LONG");
  if (educationSummary.length > 3000) errors.push("EDUCATION_SUMMARY_TOO_LONG");
  if (raw.skills !== undefined && !Array.isArray(raw.skills)) errors.push("SKILLS_INVALID");
  if (Array.isArray(raw.skills) && (raw.skills.length > 40 || raw.skills.some((v) => typeof v !== "string" || v.trim().length > 80))) errors.push("SKILLS_INVALID");
  if (raw.licenses !== undefined && !Array.isArray(raw.licenses)) errors.push("LICENSES_INVALID");
  if (Array.isArray(raw.licenses) && (raw.licenses.length > 20 || raw.licenses.some((v) => typeof v !== "string" || v.trim().length > 100))) errors.push("LICENSES_INVALID");
  if (typeof salaryNegotiable !== "boolean") errors.push("SALARY_NEGOTIABLE_INVALID");
  if (salaryExpectation !== undefined && salaryExpectation !== null &&
      (typeof salaryExpectation !== "number" || !Number.isFinite(salaryExpectation) || salaryExpectation < 0 || salaryExpectation > 1000000000)) {
    errors.push("SALARY_EXPECTATION_INVALID");
  }

  const workExperience: WorkExperience[] = [];
  if (raw.workExperience !== undefined && !Array.isArray(raw.workExperience)) errors.push("WORK_EXPERIENCE_INVALID");
  else if (Array.isArray(raw.workExperience)) {
    if (raw.workExperience.length > 30) errors.push("WORK_EXPERIENCE_LIMIT");
    for (const item of raw.workExperience.slice(0, 30)) {
      if (!isRecord(item)) { errors.push("WORK_EXPERIENCE_ENTRY_INVALID"); continue; }
      const role = clean(item.role), company = clean(item.company);
      const startDate = clean(item.startDate), endDate = clean(item.endDate);
      const current = item.current;
      if (!role || role.length > 120 || !MONTH_RE.test(startDate) ||
          (endDate && !MONTH_RE.test(endDate)) || typeof current !== "boolean" ||
          (current && endDate) || (!current && endDate && endDate < startDate)) {
        errors.push("WORK_EXPERIENCE_ENTRY_INVALID"); continue;
      }
      if (company.length > 120 || clean(item.description).length > 2000) {
        errors.push("WORK_EXPERIENCE_ENTRY_TOO_LONG"); continue;
      }
      workExperience.push({ role, ...(company ? { company } : {}), startDate,
        ...(endDate ? { endDate } : {}), ...(clean(item.description) ? { description: clean(item.description) } : {}), current });
    }
  }
  if (hasExperience === false && workExperience.length > 0) errors.push("EXPERIENCE_CONTRADICTION");
  if (hasExperience === true && workExperience.length === 0 && !experienceSummary) errors.push("EXPERIENCE_DETAILS_REQUIRED");

  const education: EducationRecord[] = [];
  if (raw.education !== undefined && !Array.isArray(raw.education)) errors.push("EDUCATION_INVALID");
  else if (Array.isArray(raw.education)) {
    if (raw.education.length > 20) errors.push("EDUCATION_LIMIT");
    for (const item of raw.education.slice(0, 20)) {
      if (!isRecord(item)) { errors.push("EDUCATION_ENTRY_INVALID"); continue; }
      const institution = clean(item.institution), qualification = clean(item.qualification);
      const status = clean(item.status), year = item.year;
      if (!institution || institution.length > 160 || !qualification || qualification.length > 160 ||
          !ALLOWED_EDUCATION_STATUS.has(status) ||
          (year !== undefined && (!Number.isInteger(year) || Number(year) < 1950 || Number(year) > 2100))) {
        errors.push("EDUCATION_ENTRY_INVALID"); continue;
      }
      education.push({ institution, qualification, status: status as EducationRecord["status"],
        ...(typeof year === "number" ? { year } : {}) });
    }
  }

  const languages: LanguageSkill[] = [];
  if (raw.languages !== undefined && !Array.isArray(raw.languages)) errors.push("LANGUAGES_INVALID");
  else if (Array.isArray(raw.languages)) {
    if (raw.languages.length > 15) errors.push("LANGUAGES_LIMIT");
    for (const item of raw.languages.slice(0, 15)) {
      if (!isRecord(item)) { errors.push("LANGUAGE_ENTRY_INVALID"); continue; }
      const language = clean(item.language), level = clean(item.level);
      if (!language || language.length > 60 || !ALLOWED_LANGUAGE_LEVELS.has(level)) {
        errors.push("LANGUAGE_ENTRY_INVALID"); continue;
      }
      languages.push({ language, level: level as LanguageSkill["level"] });
    }
  }

  if (errors.length) return { valid: false, errors };
  const normalized: CandidateProfile = {
    fullName, email, phone, city, province, targetRoles, preferredLocations,
    workModality: workModality as CandidateProfile["workModality"],
    workSchedule: workSchedule as CandidateProfile["workSchedule"],
    availability: availability as CandidateProfile["availability"],
    hasExperience: hasExperience as boolean,
    ...(experienceSummary ? { experienceSummary } : {}),
    workExperience, ...(educationSummary ? { educationSummary } : {}), education,
    skills, licenses, languages,
    ...(typeof salaryExpectation === "number" ? { salaryExpectation } : {}),
    salaryCurrency: "ARS", salaryPeriod: "monthly", salaryNegotiable: salaryNegotiable as boolean
  };
  return { valid: true, errors: [], normalized };
}