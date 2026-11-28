export type CvFieldValue = string | string[] | number;

export interface CvExtractedField {
  value: CvFieldValue;
  page: number;
  evidence: string;
  confidence: number;
}

export interface CvTextDocument {
  pages: string[];
}

export interface CvTextExtractor {
  extract(bytes: Uint8Array): Promise<CvTextDocument>;
}

export interface CvFieldParser {
  parse(pages: string[]): Promise<Record<string, CvExtractedField>>;
}

export interface CvUploadInput {
  fileName: string;
  mimeType: string;
  declaredSize: number;
  bytes: Uint8Array;
}

export interface CvDraft {
  status: "needs_review";
  originalFileName: string;
  pageCount: number;
  fields: Record<string, CvExtractedField & { confirmedByCandidate: false }>;
  warnings: string[];
}

export interface CvUploadValidation {
  valid: boolean;
  errors: string[];
}
