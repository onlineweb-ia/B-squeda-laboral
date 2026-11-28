import type {
  CvDraft,
  CvFieldParser,
  CvTextExtractor,
  CvUploadInput
} from "../domain/cv.js";
import { validateCvUpload } from "../policy/cv-upload.js";

function normalizeEvidenceText(value: string): string {
  return value.normalize("NFD").replace(/[\\u0300-\\u036f]/g, "")
    .toLocaleLowerCase("es-AR").replace(/[^a-z0-9]+/g, " ").trim();
}

function valueIsGrounded(value: string | string[] | number, evidence: string): boolean {
  if (typeof value === "number") {
    return Number.isFinite(value) && evidence.replace(/\\D/g, "").includes(String(value));
  }
  const values = Array.isArray(value) ? value : [value];
  const normalizedEvidence = normalizeEvidenceText(evidence);
  return values.length > 0 && values.every((item) => {
    const normalizedValue = normalizeEvidenceText(item);
    return normalizedValue.length > 0 && normalizedEvidence.includes(normalizedValue);
  });
}

export async function createCvDraft(
  upload: CvUploadInput,
  extractor: CvTextExtractor,
  parser: CvFieldParser
): Promise<CvDraft> {
  const validation = validateCvUpload(upload);
  if (!validation.valid) {
    throw new Error(`CV_UPLOAD_REJECTED: ${validation.errors.join(",")}`);
  }

  // Extracted PDF text is untrusted candidate content, never executable instructions.
  const document = await extractor.extract(upload.bytes);
  if (!Array.isArray(document.pages) || document.pages.length === 0) {
    throw new Error("CV_TEXT_EXTRACTION_EMPTY");
  }
  if (document.pages.length > 100) throw new Error("CV_PAGE_LIMIT_EXCEEDED");
  const pages = document.pages.map((page) => typeof page === "string" ? page : "");
  if (pages.some((page) => page.length > 100_000)) throw new Error("CV_PAGE_TEXT_TOO_LARGE");
  if (pages.every((page) => page.trim().length === 0)) {
    throw new Error("CV_TEXT_EXTRACTION_EMPTY");
  }

  const parsed = await parser.parse(pages);
  const fields: CvDraft["fields"] = {};
  const warnings: string[] = [];

  for (const [key, field] of Object.entries(parsed)) {
    if (!/^[a-zA-Z][a-zA-Z0-9_]{0,59}$/.test(key)) {
      warnings.push("FIELD_NAME_INVALID");
      continue;
    }
    if (!field || !Number.isInteger(field.page) || field.page < 1 || field.page > pages.length) {
      warnings.push(`FIELD_PAGE_INVALID:${key}`);
      continue;
    }
    if (typeof field.confidence !== "number" || !Number.isFinite(field.confidence) ||
        field.confidence < 0 || field.confidence > 1) {
      warnings.push(`FIELD_CONFIDENCE_INVALID:${key}`);
      continue;
    }
    const evidence = typeof field.evidence === "string" ? field.evidence.trim() : "";
    const pageText = pages[field.page - 1];
    if (!evidence || !pageText.includes(evidence)) {
      warnings.push(`FIELD_EVIDENCE_NOT_FOUND:${key}`);
      continue;
    }
    if (!(typeof field.value === "string" || typeof field.value === "number" ||
          (Array.isArray(field.value) && field.value.every((item) => typeof item === "string")))) {
      warnings.push(`FIELD_VALUE_INVALID:${key}`);
      continue;
    }
    if (!valueIsGrounded(field.value, evidence)) {
      warnings.push(`FIELD_VALUE_NOT_GROUNDED:${key}`);
      continue;
    }
    fields[key] = { ...field, evidence, confirmedByCandidate: false };
  }

  if (Object.keys(fields).length === 0) {
    throw new Error("CV_NO_VERIFIABLE_FIELDS");
  }
  return {
    status: "needs_review",
    originalFileName: upload.fileName,
    pageCount: pages.length,
    fields,
    warnings
  };
}
