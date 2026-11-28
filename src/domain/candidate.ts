export type WorkModality = "onsite" | "hybrid" | "remote" | "any";
export type WorkSchedule = "full_time" | "part_time" | "shift" | "weekends" | "any";
export type Availability = "immediate" | "within_15_days" | "within_30_days" | "negotiable";
export type LanguageLevel = "basic" | "intermediate" | "advanced" | "native";

export interface WorkExperience {
  role: string;
  company?: string;
  startDate: string;
  endDate?: string;
  description?: string;
  current: boolean;
}

export interface EducationRecord {
  institution: string;
  qualification: string;
  status: "completed" | "in_progress" | "incomplete";
  year?: number;
}

export interface LanguageSkill {
  language: string;
  level: LanguageLevel;
}

export interface CandidateProfile {
  fullName: string;
  email: string;
  phone: string;
  city: string;
  province: string;
  targetRoles: string[];
  preferredLocations: string[];
  workModality: WorkModality;
  workSchedule: WorkSchedule;
  availability: Availability;
  hasExperience: boolean;
  experienceSummary?: string;
  workExperience: WorkExperience[];
  educationSummary?: string;
  education: EducationRecord[];
  skills: string[];
  licenses: string[];
  languages: LanguageSkill[];
  salaryExpectation?: number;
  salaryCurrency: "ARS";
  salaryPeriod: "monthly";
  salaryNegotiable: boolean;
}

export interface ProfileValidationResult {
  valid: boolean;
  errors: string[];
  normalized?: CandidateProfile;
}