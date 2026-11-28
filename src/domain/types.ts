export type AutomationMode =
  | "approved_api"
  | "approved_public"
  | "approved_browser"
  | "manual_handoff"
  | "deny";

export type ApplicationStatus =
  | "discovered"
  | "qualified"
  | "prepared"
  | "submitting"
  | "sent"
  | "rejected"
  | "blocked"
  | "failed"
  | "unknown";

export interface SourcePolicy {
  sourceId: string;
  automationMode: AutomationMode;
  reviewedAt: string | null;
  termsUrl: string | null;
  notes: string;
}

export interface CandidateFact {
  key: string;
  value: string;
  confirmedByCandidate: boolean;
  source: "candidate" | "verified_document";
}

export interface SubmissionEvidence {
  kind: "portal_confirmation" | "external_application_id" | "official_api_receipt";
  reference: string;
  capturedAt: string;
}
