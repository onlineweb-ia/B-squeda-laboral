import type { WorkModality, WorkSchedule } from "./candidate.js";

export interface JobRequirements {
  id: string;
  title: string;
  alternativeTitles: string[];
  location: string;
  modality: Exclude<WorkModality, "any">;
  schedule: Exclude<WorkSchedule, "any">;
  requiredSkills: string[];
  preferredSkills: string[];
  requiredLicenses: string[];
  minimumExperienceMonths: number;
}
