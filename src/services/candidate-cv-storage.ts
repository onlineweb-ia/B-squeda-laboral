import type { CvFieldParser, CvTextExtractor, CvUploadInput } from "../domain/cv.js";
import type { CandidateProfileDraft } from "./cv-profile-draft.js";
import { createCvDraft } from "./cv-ingestion.js";
import { mapCvDraftToCandidateProfileDraft } from "./cv-profile-draft.js";

interface D1Result {
  success: boolean;
  meta?: { changes?: number };
}
interface D1PreparedStatement {
  bind(...values: unknown[]): D1PreparedStatement;
  run(): Promise<D1Result>;
}
export interface CandidateCvDatabase {
  prepare(query: string): D1PreparedStatement;
}
export interface PrivateCvBucket {
  put(key: string, value: Uint8Array, options: {
    httpMetadata: { contentType: "application/pdf" };
    customMetadata: { candidateId: string; documentId: string; sha256: string };
  }): Promise<unknown>;
  delete(key: string): Promise<unknown>;
}
export interface CandidateCvWorkflowDependencies {
  db: CandidateCvDatabase;
  bucket: PrivateCvBucket;
  extractor: CvTextExtractor;
  parser: CvFieldParser;
  now?: () => Date;
  createId?: () => string;
}
export interface SavedCandidateCvDraft {
  documentId: string;
  profileDraftId: string;
  status: "needs_candidate_review";
  pageCount: number;
  suggestedProfile: CandidateProfileDraft["suggestedProfile"];
  sourceEvidence: CandidateProfileDraft["sourceEvidence"];
  missingRequiredFields: CandidateProfileDraft["missingRequiredFields"];
}

function safeFileName(value: string): string {
  const name = value.split(/[\\/]/).pop()?.replace(/[^a-zA-Z0-9._-]/g, "_").slice(0, 120);
  return name && name.toLowerCase().endsWith(".pdf") ? name : "candidate-cv.pdf";
}

async function sha256Hex(bytes: Uint8Array): Promise<string> {
  const digestInput = new ArrayBuffer(bytes.byteLength);
  new Uint8Array(digestInput).set(bytes);
  const digest = await crypto.subtle.digest("SHA-256", digestInput);
  return Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, "0")).join("");
}

/**
 * Persists the original PDF privately and its extracted, unconfirmed profile draft.
 * candidateId MUST come from a verified server-side session, never from request JSON.
 */
export async function saveCandidateCvDraft(
  candidateId: string,
  upload: CvUploadInput,
  dependencies: CandidateCvWorkflowDependencies
): Promise<SavedCandidateCvDraft> {
  if (!/^[A-Za-z0-9_-]{16,80}$/.test(candidateId)) throw new Error("CANDIDATE_ID_INVALID");

  const cvDraft = await createCvDraft(upload, dependencies.extractor, dependencies.parser);
  const profileDraft = mapCvDraftToCandidateProfileDraft(cvDraft);
  const createId = dependencies.createId ?? (() => crypto.randomUUID());
  const now = (dependencies.now ?? (() => new Date()))().toISOString();
  const documentId = createId();
  const profileDraftId = createId();
  const sha256 = await sha256Hex(upload.bytes);
  const r2Key = `private/candidates/${candidateId}/cv/${documentId}.pdf`;
  let objectStored = false;
  let documentRowStored = false;

  try {
    await dependencies.bucket.put(r2Key, new Uint8Array(upload.bytes), {
      httpMetadata: { contentType: "application/pdf" },
      customMetadata: { candidateId, documentId, sha256 }
    });
    objectStored = true;

    const documentInsert = await dependencies.db.prepare(
      `INSERT INTO cv_documents
       (id, candidate_id, r2_key, original_file_name, content_type, size_bytes, sha256,
        status, created_at, updated_at, extracted_fields_json)
       SELECT ?, ?, ?, ?, 'application/pdf', ?, ?, 'needs_review', ?, ?, ?
       WHERE EXISTS (SELECT 1 FROM candidates WHERE id = ? AND deletion_status = 'active')`
    ).bind(
      documentId, candidateId, r2Key, safeFileName(upload.fileName),
      upload.bytes.byteLength, sha256, now, now, JSON.stringify(cvDraft.fields), candidateId
    ).run();
    if (!documentInsert.success || (documentInsert.meta?.changes ?? 0) < 1) throw new Error("CV_DOCUMENT_PERSIST_FAILED");
    documentRowStored = true;

    const profileInsert = await dependencies.db.prepare(
      `INSERT INTO candidate_profile_drafts
       (id, candidate_id, cv_document_id, suggested_profile_json, source_evidence_json,
        missing_required_fields_json, status, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, 'needs_candidate_review', ?, ?)`
    ).bind(
      profileDraftId, candidateId, documentId,
      JSON.stringify(profileDraft.suggestedProfile),
      JSON.stringify(profileDraft.sourceEvidence),
      JSON.stringify(profileDraft.missingRequiredFields), now, now
    ).run();
    if (!profileInsert.success) throw new Error("CV_PROFILE_DRAFT_PERSIST_FAILED");

    return {
      documentId,
      profileDraftId,
      status: "needs_candidate_review",
      pageCount: cvDraft.pageCount,
      suggestedProfile: profileDraft.suggestedProfile,
      sourceEvidence: profileDraft.sourceEvidence,
      missingRequiredFields: profileDraft.missingRequiredFields
    };
  } catch {
    if (documentRowStored) {
      try {
        await dependencies.db.prepare("DELETE FROM cv_documents WHERE id = ? AND candidate_id = ?")
          .bind(documentId, candidateId).run();
      } catch {
        // A cleanup failure is intentionally not exposed; reconciliation is required operationally.
      }
    }
    if (objectStored) {
      try {
        await dependencies.bucket.delete(r2Key);
      } catch {
        // A cleanup failure is intentionally not exposed; reconciliation is required operationally.
      }
    }
    throw new Error("CV_PERSISTENCE_FAILED");
  }
}
