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
  parse(pages: string[]): Promise<Partial<Record<string, CvExtractedField>>>;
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
  fields: Partial<Record<string, CvExtractedField & { confirmedByCandidate: false }>>;
  warnings: string[];
}

export interface CvUploadValidation {
  valid: boolean;
  errors: string[];
}
