export type WorkModality = "onsite" | "hybrid" | "remote" | "any";
export type WorkSchedule = "full_time" | "part_time" | "shift" | "weekends" | "any";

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
  hasExperience: boolean;
  experienceSummary?: string;
  educationSummary?: string;
  skills: string[];
  salaryExpectation?: number;
  salaryCurrency: "ARS";
  availability: "immediate" | "within_15_days" | "within_30_days" | "negotiable";
}

export interface ProfileValidationResult {
  valid: boolean;
  errors: string[];
  normalized?: CandidateProfile;
}