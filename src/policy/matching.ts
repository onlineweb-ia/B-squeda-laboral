import type { CandidateProfile } from "../domain/candidate.js";
import type { JobRequirements } from "../domain/job.js";

export type MatchStatus = "eligible" | "review" | "blocked";
export interface MatchFactor {
  factor: "role" | "location" | "modality" | "schedule" | "skills" | "licenses" | "experience";
  points: number;
  maxPoints: number;
  explanation: string;
}
export interface MatchResult {
  score: number;
  status: MatchStatus;
  blockers: string[];
  factors: MatchFactor[];
}

const WEIGHTS = {
  role: 25, location: 15, modality: 15, schedule: 10,
  skills: 20, licenses: 5, experience: 10
} as const;

function normalize(value: string): string {
  return value.normalize("NFD").replace(/[\u0300-\u036f]/g, "")
    .toLocaleLowerCase("es-AR").replace(/[^a-z0-9]+/g, " ").trim();
}
function includesEquivalent(values: string[], target: string): boolean {
  const wanted = normalize(target);
  return values.some((value) => {
    const candidate = normalize(value);
    return candidate === wanted || candidate.includes(wanted) || wanted.includes(candidate);
  });
}
function overlapScore(required: string[], candidateValues: string[]): number {
  if (required.length === 0) return 1;
  const matched = required.filter((item) => includesEquivalent(candidateValues, item)).length;
  return matched / required.length;
}
function monthIndex(value: string): number {
  const [year, month] = value.split("-").map(Number);
  return year * 12 + month - 1;
}
function experienceMonths(profile: CandidateProfile, evaluationMonth: string): number {
  const intervals = profile.workExperience.map((item) => ({
    start: monthIndex(item.startDate),
    end: monthIndex(item.current ? evaluationMonth : (item.endDate ?? item.startDate))
  })).filter((item) => item.end >= item.start).sort((a, b) => a.start - b.start);
  let total = 0, start = -1, end = -1;
  for (const interval of intervals) {
    if (start < 0) { start = interval.start; end = interval.end; continue; }
    if (interval.start <= end + 1) end = Math.max(end, interval.end);
    else { total += end - start + 1; start = interval.start; end = interval.end; }
  }
  if (start >= 0) total += end - start + 1;
  return total;
}

export function scoreCandidateForJob(
  profile: CandidateProfile,
  job: JobRequirements,
  evaluationMonth: string
): MatchResult {
  if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(evaluationMonth)) {
    throw new Error("EVALUATION_MONTH_INVALID");
  }
  const factors: MatchFactor[] = [];
  const blockers: string[] = [];
  const roleMatch = includesEquivalent(profile.targetRoles, job.title) ||
    includesEquivalent(job.alternativeTitles, profile.targetRoles.join(" "));
  const rolePoints = roleMatch ? WEIGHTS.role : 0;
  factors.push({ factor: "role", points: rolePoints, maxPoints: WEIGHTS.role,
    explanation: roleMatch ? "El puesto coincide con uno de los puestos buscados" : "El puesto no coincide claramente con los puestos buscados" });

  const isRemote = job.modality === "remote";
  const locationMatch = isRemote || includesEquivalent(
    [...profile.preferredLocations, profile.city, profile.province], job.location
  );
  const locationPoints = locationMatch ? WEIGHTS.location : 0;
  factors.push({ factor: "location", points: locationPoints, maxPoints: WEIGHTS.location,
    explanation: isRemote ? "El trabajo es remoto" : locationMatch ? "La ubicación coincide con las preferencias o localidad del candidato" : "La ubicación no coincide con las preferencias registradas" });

  const modalityMatch = profile.workModality === "any" || profile.workModality === job.modality;
  factors.push({ factor: "modality", points: modalityMatch ? WEIGHTS.modality : 0, maxPoints: WEIGHTS.modality,
    explanation: modalityMatch ? "La modalidad es compatible" : "La modalidad no coincide con la preferencia del candidato" });

  const scheduleMatch = profile.workSchedule === "any" || profile.workSchedule === job.schedule;
  factors.push({ factor: "schedule", points: scheduleMatch ? WEIGHTS.schedule : 0, maxPoints: WEIGHTS.schedule,
    explanation: scheduleMatch ? "La jornada es compatible" : "La jornada no coincide con la preferencia del candidato" });

  const requiredSkillCoverage = overlapScore(job.requiredSkills, profile.skills);
  const preferredSkillCoverage = overlapScore(job.preferredSkills, profile.skills);
  const skillCoverage = job.requiredSkills.length && job.preferredSkills.length
    ? requiredSkillCoverage * 0.8 + preferredSkillCoverage * 0.2
    : job.requiredSkills.length ? requiredSkillCoverage
    : job.preferredSkills.length ? preferredSkillCoverage : 1;
  const skillsPoints = Math.round(skillCoverage * WEIGHTS.skills);
  const missingSkills = job.requiredSkills.filter((item) => !includesEquivalent(profile.skills, item));
  factors.push({ factor: "skills", points: skillsPoints, maxPoints: WEIGHTS.skills,
    explanation: missingSkills.length ? `Faltan habilidades requeridas: ${missingSkills.join(", ")}` : "Cumple las habilidades requeridas" });

  const licenseCoverage = overlapScore(job.requiredLicenses, profile.licenses);
  const licensesPoints = Math.round(licenseCoverage * WEIGHTS.licenses);
  const missingLicenses = job.requiredLicenses.filter((item) => !includesEquivalent(profile.licenses, item));
  if (missingLicenses.length) blockers.push(`Licencias obligatorias faltantes: ${missingLicenses.join(", ")}`);
  factors.push({ factor: "licenses", points: licensesPoints, maxPoints: WEIGHTS.licenses,
    explanation: missingLicenses.length ? `Faltan licencias obligatorias: ${missingLicenses.join(", ")}` : "Licencias requeridas cubiertas" });

  const months = experienceMonths(profile, evaluationMonth);
  const experienceRatio = job.minimumExperienceMonths <= 0 ? 1 :
    Math.min(1, months / job.minimumExperienceMonths);
  const experiencePoints = Math.round(experienceRatio * WEIGHTS.experience);
  factors.push({ factor: "experience", points: experiencePoints, maxPoints: WEIGHTS.experience,
    explanation: job.minimumExperienceMonths <= 0 ? "El aviso no exige experiencia mínima" :
      `Experiencia registrada: ${months} de ${job.minimumExperienceMonths} meses requeridos` });

  const score = factors.reduce((sum, factor) => sum + factor.points, 0);
  const status: MatchStatus = blockers.length ? "blocked" : score >= 70 ? "eligible" : "review";
  return { score, status, blockers, factors };
}
