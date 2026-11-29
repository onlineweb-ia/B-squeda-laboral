import {
  createCandidateSession,
  hashCandidatePassword,
  hashCandidateSessionToken,
  verifyCandidatePassword,
  type PasswordCredential
} from "./security/candidate-auth.js";
import { UnpdfTextExtractor } from "./services/unpdf-text-extractor.js";
import { ConservativeCvFieldParser } from "./services/conservative-cv-field-parser.js";
import { saveCandidateCvDraft, type CandidateCvWorkflowDependencies } from "./services/candidate-cv-storage.js";
import type { CvFieldParser, CvTextExtractor } from "./domain/cv.js";
import { mergeCandidateProfileDraft, validateCandidateProfileDraft } from "./services/candidate-profile-review.js";

interface D1Result { success: boolean; meta?: { changes?: number }; }
interface D1Statement {
  bind(...values: unknown[]): D1Statement;
  first<T = unknown>(): Promise<T | null>;
  all<T = unknown>(): Promise<{ results: T[] }>;
  run(): Promise<D1Result>;
}
export interface D1Database { prepare(query: string): D1Statement; batch<T = unknown>(statements: D1Statement[]): Promise<D1Result[]>; }
export interface PrivateR2Bucket {
  put(key: string, value: Uint8Array, options: {
    httpMetadata: { contentType: "application/pdf" };
    customMetadata: { candidateId: string; documentId: string; sha256: string };
  }): Promise<unknown>;
  delete(key: string): Promise<unknown>;
  get?(key: string): Promise<{ arrayBuffer(): Promise<ArrayBuffer> } | null>;
}
export interface WorkerEnv {
  DB?: D1Database;
  CV_BUCKET?: PrivateR2Bucket;
  ASSETS?: { fetch(request: Request): Promise<Response> };
  // Injectable only for deterministic tests; production uses the built-in adapters.
  CV_TEST_ADAPTERS?: { extractor: CvTextExtractor; parser: CvFieldParser };
}

interface CandidateRow { id: string; email: string; full_name: string; city: string | null; province: string | null; }
interface AuthRow { candidate_id: string; password_hash: string; password_salt: string; password_iterations: number; }
interface SessionRow { candidate_id: string; email: string; full_name: string; city: string | null; province: string | null; }
const SESSION_COOKIE = "__Host-laboral_session";
const AUTH_POLICY_VERSION = "2026-11-28-v1";
const MAX_JSON_BYTES = 16 * 1024;
const MAX_CV_BYTES = 10 * 1024 * 1024;
const LOGIN_WINDOW_MS = 15 * 60 * 1000;
const LOGIN_MAX_ATTEMPTS = 10;

function json(body: Record<string, unknown>, status = 200, extraHeaders?: HeadersInit): Response {
  const headers = new Headers(extraHeaders);
  headers.set("content-type", "application/json; charset=utf-8");
  headers.set("cache-control", "no-store");
  headers.set("x-content-type-options", "nosniff");
  headers.set("referrer-policy", "no-referrer");
  return new Response(JSON.stringify(body), { status, headers });
}
function cookie(token: string, maxAge: number): string {
  return `${SESSION_COOKIE}=${token}; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=${maxAge}`;
}
function clearCookie(): string {
  return `${SESSION_COOKIE}=; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=0`;
}
function readCookie(request: Request, name: string): string | null {
  const header = request.headers.get("cookie") ?? "";
  for (const part of header.split(";")) {
    const index = part.indexOf("=");
    if (index < 0 || part.slice(0, index).trim() !== name) continue;
    return part.slice(index + 1).trim() || null;
  }
  return null;
}
function validOrigin(request: Request): boolean {
  return request.headers.get("origin") === new URL(request.url).origin;
}
async function readJson(request: Request): Promise<Record<string, unknown> | null> {
  const type = request.headers.get("content-type")?.split(";")[0].trim().toLowerCase();
  if (type !== "application/json") return null;
  const length = Number(request.headers.get("content-length") ?? "0");
  if (Number.isFinite(length) && length > MAX_JSON_BYTES) return null;
  try {
    const text = await request.text();
    if (new TextEncoder().encode(text).byteLength > MAX_JSON_BYTES) return null;
    const value: unknown = JSON.parse(text);
    return value && typeof value === "object" && !Array.isArray(value) ? value as Record<string, unknown> : null;
  } catch { return null; }
}
function normalizeEmail(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const email = value.trim().toLowerCase();
  if (email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return null;
  return email;
}
function boundedText(value: unknown, max: number): string | null {
  if (typeof value !== "string") return null;
  const text = value.trim();
  return text.length > 0 && text.length <= max ? text : null;
}
async function sha256Base64Url(value: string): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(value));
  return btoa(String.fromCharCode(...new Uint8Array(digest)))
    .replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/g, "");
}
async function createSession(db: D1Database, candidateId: string): Promise<{ token: string; expiresAt: string }> {
  const session = await createCandidateSession();
  const result = await db.prepare(
    "INSERT INTO candidate_sessions (token_hash, candidate_id, created_at, expires_at) VALUES (?, ?, ?, ?)"
  ).bind(session.tokenHash, candidateId, new Date().toISOString(), session.expiresAt).run();
  if (!result.success) throw new Error("SESSION_CREATE_FAILED");
  return { token: session.token, expiresAt: session.expiresAt };
}
async function currentCandidate(request: Request, db: D1Database): Promise<SessionRow | null> {
  const token = readCookie(request, SESSION_COOKIE);
  if (!token) return null;
  const tokenHash = await hashCandidateSessionToken(token);
  if (!tokenHash) return null;
  return db.prepare(
    `SELECT c.id AS candidate_id, c.email, c.full_name, c.city, c.province
     FROM candidate_sessions s JOIN candidates c ON c.id = s.candidate_id
     WHERE s.token_hash = ? AND s.revoked_at IS NULL AND s.expires_at > ?
       AND c.deletion_status = 'active' LIMIT 1`
  ).bind(tokenHash, new Date().toISOString()).first<SessionRow>();
}

async function candidateForDeletion(request: Request, db: D1Database): Promise<SessionRow | null> {
  const token = readCookie(request, SESSION_COOKIE);
  if (!token) return null;
  const tokenHash = await hashCandidateSessionToken(token);
  if (!tokenHash) return null;
  return db.prepare(
    `SELECT c.id AS candidate_id, c.email, c.full_name, c.city, c.province
     FROM candidate_sessions s JOIN candidates c ON c.id = s.candidate_id
     WHERE s.token_hash = ? AND s.revoked_at IS NULL AND s.expires_at > ? LIMIT 1`
  ).bind(tokenHash, new Date().toISOString()).first<SessionRow>();
}
async function recordLoginFailure(db: D1Database, identityHash: string, windowStart: string): Promise<void> {
  await db.prepare(
    `INSERT INTO candidate_auth_attempts (identity_hash, window_started_at, attempt_count)
     VALUES (?, ?, 1)
     ON CONFLICT(identity_hash, window_started_at)
     DO UPDATE SET attempt_count = attempt_count + 1`
  ).bind(identityHash, windowStart).run();
}
function loginWindow(now: Date): string {
  return new Date(Math.floor(now.getTime() / LOGIN_WINDOW_MS) * LOGIN_WINDOW_MS).toISOString();
}
function workflowDependencies(env: WorkerEnv): CandidateCvWorkflowDependencies | null {
  if (!env.DB || !env.CV_BUCKET) return null;
  const adapters = env.CV_TEST_ADAPTERS ?? {
    extractor: new UnpdfTextExtractor(),
    parser: new ConservativeCvFieldParser()
  };
  return { db: env.DB, bucket: env.CV_BUCKET, ...adapters };
}

async function register(request: Request, env: WorkerEnv): Promise<Response> {
  if (!env.DB) return json({ error: "SERVICE_NOT_READY" }, 503);
  if (!validOrigin(request)) return json({ error: "ORIGIN_NOT_ALLOWED" }, 403);
  const body = await readJson(request);
  if (!body) return json({ error: "INVALID_REQUEST" }, 400);
  const email = normalizeEmail(body.email);
  const fullName = boundedText(body.fullName, 120);
  const password = typeof body.password === "string" ? body.password : "";
  const consent = body.acceptDataPolicy === true;
  if (!email || !fullName || new TextEncoder().encode(password).length < 12 ||
      new TextEncoder().encode(password).length > 128 || !consent) {
    return json({ error: "REGISTRATION_DATA_INVALID" }, 400);
  }

  let credential: PasswordCredential;
  try { credential = await hashCandidatePassword(password); }
  catch { return json({ error: "REGISTRATION_DATA_INVALID" }, 400); }

  const candidateId = crypto.randomUUID();
  const now = new Date().toISOString();
  try {
    const created = await env.DB.prepare(
      `INSERT INTO candidates (id, email, full_name, profile_json, created_at, updated_at)
       VALUES (?, ?, ?, '{}', ?, ?)`
    ).bind(candidateId, email, fullName, now, now).run();
    if (!created.success) return json({ error: "ACCOUNT_CREATE_FAILED" }, 409);

    const auth = await env.DB.prepare(
      `INSERT INTO candidate_auth
       (candidate_id, password_hash, password_salt, password_iterations, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?)`
    ).bind(candidateId, credential.hash, credential.salt, credential.iterations, now, now).run();
    if (!auth.success) {
      await env.DB.prepare("DELETE FROM candidates WHERE id = ?").bind(candidateId).run();
      return json({ error: "ACCOUNT_CREATE_FAILED" }, 500);
    }
    await env.DB.prepare(
      `INSERT INTO candidate_consents (id, candidate_id, purpose, policy_version, granted_at)
       VALUES (?, ?, 'account_data_processing', ?, ?)`
    ).bind(crypto.randomUUID(), candidateId, AUTH_POLICY_VERSION, now).run();
    const session = await createSession(env.DB, candidateId);
    return json({ candidate: { id: candidateId, email, fullName }, status: "registered" }, 201,
      { "set-cookie": cookie(session.token, 60 * 60 * 24 * 7) });
  } catch {
    return json({ error: "ACCOUNT_CREATE_FAILED" }, 500);
  }
}

async function login(request: Request, env: WorkerEnv): Promise<Response> {
  if (!env.DB) return json({ error: "SERVICE_NOT_READY" }, 503);
  if (!validOrigin(request)) return json({ error: "ORIGIN_NOT_ALLOWED" }, 403);
  const body = await readJson(request);
  if (!body) return json({ error: "INVALID_REQUEST" }, 400);
  const email = normalizeEmail(body.email);
  const password = typeof body.password === "string" ? body.password : "";
  if (!email || !password || new TextEncoder().encode(password).length > 128) {
    return json({ error: "INVALID_CREDENTIALS" }, 401);
  }
  const now = new Date();
  const windowStart = loginWindow(now);
  const identityHash = await sha256Base64Url(email);
  const attempt = await env.DB.prepare(
    "SELECT attempt_count FROM candidate_auth_attempts WHERE identity_hash = ? AND window_started_at = ?"
  ).bind(identityHash, windowStart).first<{ attempt_count: number }>();
  if ((attempt?.attempt_count ?? 0) >= LOGIN_MAX_ATTEMPTS) {
    return json({ error: "LOGIN_RATE_LIMITED" }, 429, { "retry-after": String(Math.ceil((LOGIN_WINDOW_MS - (now.getTime() % LOGIN_WINDOW_MS)) / 1000)) });
  }

  const auth = await env.DB.prepare(
    `SELECT a.candidate_id, a.password_hash, a.password_salt, a.password_iterations
     FROM candidate_auth a JOIN candidates c ON c.id = a.candidate_id
     WHERE c.email = ? AND c.deletion_status = 'active' LIMIT 1`
  ).bind(email).first<AuthRow>();
  const credential: PasswordCredential | null = auth ? {
    hash: auth.password_hash, salt: auth.password_salt, iterations: auth.password_iterations
  } : null;
  const verified = credential ? await verifyCandidatePassword(password, credential) : false;
  if (!auth || !verified) {
    await recordLoginFailure(env.DB, identityHash, windowStart);
    return json({ error: "INVALID_CREDENTIALS" }, 401);
  }

  await env.DB.prepare("DELETE FROM candidate_auth_attempts WHERE identity_hash = ?").bind(identityHash).run();
  const session = await createSession(env.DB, auth.candidate_id);
  return json({ status: "authenticated" }, 200,
    { "set-cookie": cookie(session.token, 60 * 60 * 24 * 7) });
}

async function logout(request: Request, env: WorkerEnv): Promise<Response> {
  if (!env.DB) return json({ error: "SERVICE_NOT_READY" }, 503);
  if (!validOrigin(request)) return json({ error: "ORIGIN_NOT_ALLOWED" }, 403);
  const token = readCookie(request, SESSION_COOKIE);
  if (token) {
    const tokenHash = await hashCandidateSessionToken(token);
    if (tokenHash) {
      await env.DB.prepare("UPDATE candidate_sessions SET revoked_at = ? WHERE token_hash = ? AND revoked_at IS NULL")
        .bind(new Date().toISOString(), tokenHash).run();
    }
  }
  return json({ status: "logged_out" }, 200, { "set-cookie": clearCookie() });
}

async function uploadCv(request: Request, env: WorkerEnv): Promise<Response> {
  if (!env.DB || !env.CV_BUCKET) return json({ error: "SERVICE_NOT_READY" }, 503);
  if (!validOrigin(request)) return json({ error: "ORIGIN_NOT_ALLOWED" }, 403);
  const candidate = await currentCandidate(request, env.DB);
  if (!candidate) return json({ error: "AUTH_REQUIRED" }, 401);
  const length = Number(request.headers.get("content-length") ?? "0");
  if (Number.isFinite(length) && length > MAX_CV_BYTES + 64 * 1024) return json({ error: "CV_TOO_LARGE" }, 413);

  let form: FormData;
  try { form = await request.formData(); }
  catch { return json({ error: "INVALID_MULTIPART" }, 400); }
  const file = form.get("cv");
  if (!(file instanceof File)) return json({ error: "CV_FILE_REQUIRED" }, 400);
  if (file.size > MAX_CV_BYTES) return json({ error: "CV_TOO_LARGE" }, 413);
  if (form.get("consent") !== "true") return json({ error: "CV_CONSENT_REQUIRED" }, 400);

  const deps = workflowDependencies(env);
  if (!deps) return json({ error: "SERVICE_NOT_READY" }, 503);
  await env.DB.prepare(
    "INSERT INTO candidate_consents (id, candidate_id, purpose, policy_version, granted_at) VALUES (?, ?, 'cv_storage_and_extraction', ?, ?)"
  ).bind(crypto.randomUUID(), candidate.candidate_id, AUTH_POLICY_VERSION, new Date().toISOString()).run();
  try {
    const bytes = new Uint8Array(await file.arrayBuffer());
    const saved = await saveCandidateCvDraft(candidate.candidate_id, {
      fileName: file.name,
      mimeType: file.type,
      declaredSize: file.size,
      bytes
    }, deps);
    return json({ status: saved.status, cv: saved }, 201);
  } catch (error) {
    const code = error instanceof Error ? error.message : "";
    if (code.startsWith("CV_UPLOAD_REJECTED:")) return json({ error: "CV_FILE_INVALID" }, 400);
    if (code === "CV_TEXT_EXTRACTION_EMPTY" || code === "CV_NO_VERIFIABLE_FIELDS") {
      return json({ error: "CV_TEXT_NOT_EXTRACTABLE", message: "El PDF no contiene texto seleccionable suficiente. Podés completar los datos manualmente." }, 422);
    }
    if (code === "CV_PAGE_LIMIT_EXCEEDED") return json({ error: "CV_PAGE_LIMIT_EXCEEDED" }, 413);
    return json({ error: "CV_PROCESSING_FAILED" }, 422);
  }
}

async function getCvDraft(request: Request, env: WorkerEnv): Promise<Response> {
  if (!env.DB) return json({ error: "SERVICE_NOT_READY" }, 503);
  const candidate = await currentCandidate(request, env.DB);
  if (!candidate) return json({ error: "AUTH_REQUIRED" }, 401);
  const draft = await env.DB.prepare(
    `SELECT id, cv_document_id, suggested_profile_json, source_evidence_json,
       missing_required_fields_json, status, created_at, updated_at
     FROM candidate_profile_drafts
     WHERE candidate_id = ? AND status = 'needs_candidate_review'
     ORDER BY created_at DESC LIMIT 1`
  ).bind(candidate.candidate_id).first<{
    id: string; cv_document_id: string; suggested_profile_json: string;
    source_evidence_json: string; missing_required_fields_json: string;
    status: string; created_at: string; updated_at: string;
  }>();
  if (!draft) return json({ status: "no_draft" });
  try {
    return json({
      status: draft.status,
      profileDraft: {
        id: draft.id,
        cvDocumentId: draft.cv_document_id,
        suggestedProfile: JSON.parse(draft.suggested_profile_json),
        sourceEvidence: JSON.parse(draft.source_evidence_json),
        missingRequiredFields: JSON.parse(draft.missing_required_fields_json),
        createdAt: draft.created_at,
        updatedAt: draft.updated_at
      }
    });
  } catch {
    return json({ error: "PROFILE_DRAFT_UNAVAILABLE" }, 500);
  }
}



async function createManualProfileDraft(request: Request, env: WorkerEnv): Promise<Response> {
  if (!env.DB) return json({ error: "SERVICE_NOT_READY" }, 503);
  if (!validOrigin(request)) return json({ error: "ORIGIN_NOT_ALLOWED" }, 403);
  const candidate = await currentCandidate(request, env.DB);
  if (!candidate) return json({ error: "AUTH_REQUIRED" }, 401);
  const existing = await env.DB.prepare(
    `SELECT id, cv_document_id, suggested_profile_json, source_evidence_json,
       missing_required_fields_json, status, created_at, updated_at
     FROM candidate_profile_drafts
     WHERE candidate_id = ? AND status = 'needs_candidate_review'
     ORDER BY created_at DESC LIMIT 1`
  ).bind(candidate.candidate_id).first<{
    id:string;cv_document_id:string|null;suggested_profile_json:string;source_evidence_json:string;
    missing_required_fields_json:string;status:string;created_at:string;updated_at:string;
  }>();
  if (existing) {
    return json({ status: existing.status, profileDraft: {
      id: existing.id, cvDocumentId: existing.cv_document_id,
      suggestedProfile: JSON.parse(existing.suggested_profile_json),
      sourceEvidence: JSON.parse(existing.source_evidence_json),
      missingRequiredFields: JSON.parse(existing.missing_required_fields_json),
      createdAt: existing.created_at, updatedAt: existing.updated_at
    }});
  }
  const missing = [
    "fullName","email","phone","city","province","targetRoles","preferredLocations",
    "workModality","workSchedule","availability","hasExperience","workExperience",
    "education","skills","licenses","languages","salaryCurrency","salaryPeriod","salaryNegotiable"
  ];
  const id = crypto.randomUUID();
  const now = new Date().toISOString();
  const inserted = await env.DB.prepare(
    `INSERT INTO candidate_profile_drafts
     (id, candidate_id, cv_document_id, suggested_profile_json, source_evidence_json,
      missing_required_fields_json, status, created_at, updated_at)
     SELECT ?, ?, NULL, '{}', '{}', ?, 'needs_candidate_review', ?, ?
     WHERE EXISTS (SELECT 1 FROM candidates WHERE id = ? AND deletion_status = 'active')`
  ).bind(id, candidate.candidate_id, JSON.stringify(missing), now, now, candidate.candidate_id).run();
  if (!inserted.success || (inserted.meta?.changes ?? 0) < 1) return json({ error: "PROFILE_DRAFT_CREATE_FAILED" }, 409);
  return json({ status: "needs_candidate_review", profileDraft: {
    id, cvDocumentId: null, suggestedProfile: {}, sourceEvidence: {},
    missingRequiredFields: missing, createdAt: now, updatedAt: now
  }}, 201);
}

async function updateCvDraft(request: Request, env: WorkerEnv): Promise<Response> {
  if (!env.DB) return json({ error: "SERVICE_NOT_READY" }, 503);
  if (!validOrigin(request)) return json({ error: "ORIGIN_NOT_ALLOWED" }, 403);
  const candidate = await currentCandidate(request, env.DB);
  if (!candidate) return json({ error: "AUTH_REQUIRED" }, 401);
  const body = await readJson(request);
  if (!body || !body.profile || typeof body.profile !== "object" || Array.isArray(body.profile)) return json({ error: "INVALID_PROFILE" }, 400);
  const draft = await env.DB.prepare(`SELECT id, suggested_profile_json, source_evidence_json FROM candidate_profile_drafts WHERE candidate_id = ? AND status = 'needs_candidate_review' ORDER BY created_at DESC LIMIT 1`).bind(candidate.candidate_id).first<{id:string;suggested_profile_json:string;source_evidence_json:string}>();
  if (!draft) return json({ error: "PROFILE_DRAFT_NOT_FOUND" }, 404);
  let existing: Record<string, unknown>, evidence: Record<string, unknown>;
  try { existing = JSON.parse(draft.suggested_profile_json); evidence = JSON.parse(draft.source_evidence_json); } catch { return json({ error: "PROFILE_DRAFT_UNAVAILABLE" }, 500); }
  const merged = mergeCandidateProfileDraft(existing, body.profile);
  if (merged.errors.length) return json({ error: "PROFILE_FIELDS_REJECTED", fields: merged.errors }, 400);
  merged.profile.salaryCurrency = "ARS"; merged.profile.salaryPeriod = "monthly";
  const validation = validateCandidateProfileDraft(merged.profile);
  const now = new Date().toISOString();
  for (const key of merged.changedFields) evidence[key] = { source: "candidate_edit", reviewedByCandidate: true, reviewedAt: now, confirmedByCandidate: false };
  const saved = await env.DB.prepare(`UPDATE candidate_profile_drafts SET suggested_profile_json = ?, source_evidence_json = ?, missing_required_fields_json = ?, updated_at = ? WHERE id = ? AND candidate_id = ? AND status = 'needs_candidate_review'
    AND EXISTS (SELECT 1 FROM candidates WHERE id = ? AND deletion_status = 'active')`).bind(JSON.stringify(merged.profile), JSON.stringify(evidence), JSON.stringify(validation.missingRequiredFields), now, draft.id, candidate.candidate_id, candidate.candidate_id).run();
  if (!saved.success || (saved.meta?.changes ?? 1) < 1) return json({ error: "PROFILE_SAVE_FAILED" }, 500);
  return json({ status: "saved_for_review", profile: merged.profile, missingRequiredFields: validation.missingRequiredFields, validationErrors: validation.errors });
}
async function confirmCandidateProfile(request: Request, env: WorkerEnv): Promise<Response> {
  if (!env.DB) return json({ error: "SERVICE_NOT_READY" }, 503);
  if (!validOrigin(request)) return json({ error: "ORIGIN_NOT_ALLOWED" }, 403);
  const candidate = await currentCandidate(request, env.DB);
  if (!candidate) return json({ error: "AUTH_REQUIRED" }, 401);
  const body = await readJson(request);
  if (!body || body.confirm !== true) return json({ error: "EXPLICIT_CONFIRMATION_REQUIRED" }, 400);
  const draft = await env.DB.prepare(`SELECT id, suggested_profile_json, source_evidence_json FROM candidate_profile_drafts WHERE candidate_id = ? AND status = 'needs_candidate_review' ORDER BY created_at DESC LIMIT 1`).bind(candidate.candidate_id).first<{id:string;suggested_profile_json:string;source_evidence_json:string}>();
  if (!draft) return json({ error: "PROFILE_DRAFT_NOT_FOUND" }, 404);
  let profile: unknown, evidence: Record<string, unknown>;
  try { profile = JSON.parse(draft.suggested_profile_json); evidence = JSON.parse(draft.source_evidence_json); } catch { return json({ error: "PROFILE_DRAFT_UNAVAILABLE" }, 500); }
  const validation = validateCandidateProfileDraft(profile);
  if (!validation.valid || !validation.normalized) return json({ error: "PROFILE_INCOMPLETE_OR_INVALID", missingRequiredFields: validation.missingRequiredFields, validationErrors: validation.errors }, 422);
  const now = new Date().toISOString();
  for (const key of Object.keys(validation.normalized)) evidence[key] = { source: "candidate_review", confirmedByCandidate: true, confirmedAt: now };
  const results = await env.DB.batch([
    env.DB.prepare("UPDATE candidates SET full_name = ?, city = ?, province = ?, profile_json = ?, updated_at = ? WHERE id = ? AND deletion_status = 'active'")
      .bind(validation.normalized.fullName, validation.normalized.city, validation.normalized.province, JSON.stringify(validation.normalized), now, candidate.candidate_id),
    env.DB.prepare(`UPDATE candidate_profile_drafts SET source_evidence_json = ?, missing_required_fields_json = '[]', status = 'confirmed', confirmed_at = ?, updated_at = ? WHERE id = ? AND candidate_id = ? AND status = 'needs_candidate_review'
      AND EXISTS (SELECT 1 FROM candidates WHERE id = ? AND deletion_status = 'active')`)
      .bind(JSON.stringify(evidence), now, now, draft.id, candidate.candidate_id, candidate.candidate_id)
  ]);
  if (results.length !== 2 || results.some(result => !result.success) ||
      (results[0].meta?.changes ?? 0) < 1 || (results[1].meta?.changes ?? 0) < 1) {
    return json({ error: "PROFILE_CONFIRMATION_FAILED" }, 409);
  }
  return json({ status: "confirmed", profile: validation.normalized });
}

async function getCandidateDeletionStatus(request: Request, env: WorkerEnv): Promise<Response> {
  if (!env.DB) return json({ error: "SERVICE_NOT_READY" }, 503);
  const candidate = await candidateForDeletion(request, env.DB);
  if (!candidate) return json({ error: "AUTH_REQUIRED" }, 401);
  const deletion = await env.DB.prepare(
    "SELECT status, failure_code, created_at, updated_at FROM candidate_deletion_requests WHERE candidate_id = ? LIMIT 1"
  ).bind(candidate.candidate_id).first<{ status: string; failure_code: string | null; created_at: string; updated_at: string }>();
  if (!deletion || deletion.status !== "pending") return json({ status: "active" });
  return json({
    status: "deletion_pending",
    retryable: true,
    failureCode: deletion.failure_code,
    requestedAt: deletion.created_at,
    updatedAt: deletion.updated_at
  });
}

async function deleteCandidateData(request: Request, env: WorkerEnv): Promise<Response> {
  if (!env.DB) return json({ error: "SERVICE_NOT_READY" }, 503);
  if (!validOrigin(request)) return json({ error: "ORIGIN_NOT_ALLOWED" }, 403);
  const body = await readJson(request);
  if (!body || body.confirm !== true) return json({ error: "EXPLICIT_DELETION_CONFIRMATION_REQUIRED" }, 400);

  const candidate = await candidateForDeletion(request, env.DB);
  if (!candidate) return json({ error: "AUTH_REQUIRED" }, 401);
  const now = new Date().toISOString();

  try {
    const state = await env.DB.prepare(
      "SELECT deletion_status FROM candidates WHERE id = ? LIMIT 1"
    ).bind(candidate.candidate_id).first<{ deletion_status: string }>();
    if (!state) return json({ error: "ACCOUNT_NOT_FOUND" }, 404);

    if (state.deletion_status === "active") {
      const marked = await env.DB.batch([
        env.DB.prepare(
          "UPDATE candidates SET deletion_status = 'pending', updated_at = ? WHERE id = ? AND deletion_status = 'active'"
        ).bind(now, candidate.candidate_id),
        env.DB.prepare(
          "INSERT OR IGNORE INTO candidate_deletion_requests (id, candidate_id, status, created_at, updated_at) VALUES (?, ?, 'pending', ?, ?)"
        ).bind(crypto.randomUUID(), candidate.candidate_id, now, now)
      ]);
      if (marked.length !== 2 || marked.some((result) => !result.success)) {
        return json({ error: "DELETION_REQUEST_FAILED" }, 503);
      }
    } else if (state.deletion_status !== "pending") {
      return json({ error: "DELETION_STATE_INVALID" }, 409);
    }

    const requestRow = await env.DB.prepare(
      "SELECT status FROM candidate_deletion_requests WHERE candidate_id = ? LIMIT 1"
    ).bind(candidate.candidate_id).first<{ status: string }>();
    if (!requestRow || requestRow.status !== "pending") {
      return json({ error: "DELETION_REQUEST_UNAVAILABLE" }, 503);
    }

    const documents = await env.DB.prepare(
      "SELECT id, r2_key FROM cv_documents WHERE candidate_id = ? AND status <> 'deleted' ORDER BY id LIMIT 20"
    ).bind(candidate.candidate_id).all<{ id: string; r2_key: string }>();
    const pendingDocuments = documents.results ?? [];
    if (pendingDocuments.length > 0 && !env.CV_BUCKET) {
      await env.DB.prepare(
        "UPDATE candidate_deletion_requests SET failure_code = 'storage_binding_unavailable', updated_at = ? WHERE candidate_id = ? AND status = 'pending'"
      ).bind(new Date().toISOString(), candidate.candidate_id).run();
      return json({ status: "deletion_pending", error: "STORAGE_CLEANUP_UNAVAILABLE", retryable: true }, 503);
    }

    try {
      for (const document of pendingDocuments) {
        await env.CV_BUCKET!.delete(document.r2_key);
      }
      if (pendingDocuments.length > 0) {
        const markedDeleted = await env.DB.batch(pendingDocuments.map((document) =>
          env.DB!.prepare(
            "UPDATE cv_documents SET status = 'deleted', deleted_at = ?, updated_at = ? WHERE id = ? AND candidate_id = ? AND status <> 'deleted'"
          ).bind(new Date().toISOString(), new Date().toISOString(), document.id, candidate.candidate_id)
        ));
        if (markedDeleted.length !== pendingDocuments.length || markedDeleted.some((result) => !result.success)) {
          throw new Error("CV_METADATA_CLEANUP_FAILED");
        }
      }
    } catch {
      await env.DB.prepare(
        "UPDATE candidate_deletion_requests SET failure_code = 'storage_cleanup_failed', updated_at = ? WHERE candidate_id = ? AND status = 'pending'"
      ).bind(new Date().toISOString(), candidate.candidate_id).run();
      return json({ status: "deletion_pending", error: "STORAGE_CLEANUP_FAILED", retryable: true }, 503);
    }

    const remaining = await env.DB.prepare(
      "SELECT COUNT(*) AS count FROM cv_documents WHERE candidate_id = ? AND status <> 'deleted'"
    ).bind(candidate.candidate_id).first<{ count: number }>();
    if ((remaining?.count ?? 0) > 0) {
      return json({ status: "deletion_pending", error: "MORE_CV_FILES_TO_DELETE", retryable: true }, 202);
    }

    const identityHash = await sha256Base64Url(candidate.email);
    const completedAt = new Date().toISOString();
    const results = await env.DB.batch([
      env.DB.prepare(
        "DELETE FROM application_evidence WHERE application_id IN (SELECT id FROM applications WHERE candidate_id = ?)"
      ).bind(candidate.candidate_id),
      env.DB.prepare(
        "DELETE FROM audit_events WHERE candidate_id = ? OR application_id IN (SELECT id FROM applications WHERE candidate_id = ?)"
      ).bind(candidate.candidate_id, candidate.candidate_id),
      env.DB.prepare("DELETE FROM applications WHERE candidate_id = ?").bind(candidate.candidate_id),
      env.DB.prepare("DELETE FROM candidate_profile_drafts WHERE candidate_id = ?").bind(candidate.candidate_id),
      env.DB.prepare("DELETE FROM cv_documents WHERE candidate_id = ?").bind(candidate.candidate_id),
      env.DB.prepare("DELETE FROM candidate_consents WHERE candidate_id = ?").bind(candidate.candidate_id),
      env.DB.prepare("DELETE FROM candidate_sessions WHERE candidate_id = ?").bind(candidate.candidate_id),
      env.DB.prepare("DELETE FROM candidate_auth WHERE candidate_id = ?").bind(candidate.candidate_id),
      env.DB.prepare("DELETE FROM candidate_auth_attempts WHERE identity_hash = ?").bind(identityHash),
      env.DB.prepare(
        "UPDATE candidate_deletion_requests SET candidate_id = NULL, status = 'completed', completed_at = ?, updated_at = ?, failure_code = NULL WHERE candidate_id = ? AND status = 'pending'"
      ).bind(completedAt, completedAt, candidate.candidate_id),
      env.DB.prepare(
        "DELETE FROM candidates WHERE id = ? AND deletion_status = 'pending'"
      ).bind(candidate.candidate_id)
    ]);
    if (results.length !== 11 || results.some((result) => !result.success) ||
        (results[10].meta?.changes ?? 0) < 1) {
      throw new Error("D1_DELETION_BATCH_INCOMPLETE");
    }

    return json({ status: "deleted", completedAt }, 200, { "set-cookie": clearCookie() });
  } catch {
    try {
      await env.DB.prepare(
        "UPDATE candidate_deletion_requests SET failure_code = 'database_cleanup_failed', updated_at = ? WHERE candidate_id = ? AND status = 'pending'"
      ).bind(new Date().toISOString(), candidate.candidate_id).run();
    } catch {
      // Keep the request pending; the same authenticated request can retry the idempotent cleanup.
    }
    return json({ status: "deletion_pending", error: "DATABASE_CLEANUP_FAILED", retryable: true }, 503);
  }
}

async function exportCandidateData(request: Request, env: WorkerEnv): Promise<Response> {
  if (!env.DB) return json({ error: "SERVICE_NOT_READY" }, 503);
  const candidate = await currentCandidate(request, env.DB);
  if (!candidate) return json({ error: "AUTH_REQUIRED" }, 401);

  try {
    const account = await env.DB.prepare(
      "SELECT id, email, full_name, city, province, profile_json, created_at, updated_at FROM candidates WHERE id = ? LIMIT 1"
    ).bind(candidate.candidate_id).first<Record<string, unknown>>();
    if (!account) return json({ error: "ACCOUNT_NOT_FOUND" }, 404);

    const [consents, documents, drafts, applications, auditEvents] = await Promise.all([
      env.DB.prepare(
        "SELECT purpose, policy_version, granted_at, revoked_at FROM candidate_consents WHERE candidate_id = ? ORDER BY granted_at"
      ).bind(candidate.candidate_id).all<Record<string, unknown>>(),
      env.DB.prepare(
        "SELECT id, original_file_name, content_type, size_bytes, sha256, status, created_at, updated_at, deleted_at FROM cv_documents WHERE candidate_id = ? ORDER BY created_at"
      ).bind(candidate.candidate_id).all<Record<string, unknown>>(),
      env.DB.prepare(
        "SELECT id, cv_document_id, suggested_profile_json, source_evidence_json, missing_required_fields_json, status, created_at, updated_at, confirmed_at FROM candidate_profile_drafts WHERE candidate_id = ? ORDER BY created_at"
      ).bind(candidate.candidate_id).all<Record<string, unknown>>(),
      env.DB.prepare(
        `SELECT a.id, a.job_id, a.status, a.match_score, a.cv_version, a.submitted_at, a.created_at, a.updated_at,
          j.title AS job_title, j.company AS job_company, j.location AS job_location, j.url AS job_url
         FROM applications a JOIN jobs j ON j.id = a.job_id
         WHERE a.candidate_id = ? ORDER BY a.created_at`
      ).bind(candidate.candidate_id).all<Record<string, unknown>>(),
      env.DB.prepare(
        "SELECT event_type, actor, details_json, created_at FROM audit_events WHERE candidate_id = ? ORDER BY created_at"
      ).bind(candidate.candidate_id).all<Record<string, unknown>>()
    ]);

    const applicationRows = applications.results ?? [];
    const evidence = await Promise.all(applicationRows.map(async (application) => {
      const rows = await env.DB!.prepare(
        "SELECT evidence_kind, evidence_reference, captured_at FROM application_evidence WHERE application_id = ? ORDER BY captured_at"
      ).bind(application.id).all<Record<string, unknown>>();
      return { applicationId: application.id, items: rows.results ?? [] };
    }));

    return json({
      exportVersion: 1,
      exportedAt: new Date().toISOString(),
      account,
      consents: consents.results ?? [],
      cvDocuments: (documents.results ?? []).map((document) => ({
        id: document.id,
        original_file_name: document.original_file_name,
        content_type: document.content_type,
        size_bytes: document.size_bytes,
        sha256: document.sha256,
        status: document.status,
        created_at: document.created_at,
        updated_at: document.updated_at,
        deleted_at: document.deleted_at,
        downloadPath: `/api/privacy/cv/${document.id}`
      })),
      profileDrafts: (drafts.results ?? []).map((draft) => ({
        ...draft,
        suggestedProfile: parseJsonField(draft.suggested_profile_json),
        sourceEvidence: parseJsonField(draft.source_evidence_json),
        missingRequiredFields: parseJsonField(draft.missing_required_fields_json)
      })),
      applications: applicationRows,
      applicationEvidence: evidence,
      auditEvents: (auditEvents.results ?? []).map((event) => ({
        ...event,
        details: parseJsonField(event.details_json)
      }))
    });
  } catch {
    return json({ error: "DATA_EXPORT_FAILED" }, 500);
  }
}

function parseJsonField(value: unknown): unknown {
  if (typeof value !== "string") return null;
  try { return JSON.parse(value); } catch { return null; }
}

async function downloadCandidateCv(request: Request, env: WorkerEnv, documentId: string): Promise<Response> {
  if (!env.DB || !env.CV_BUCKET?.get) return json({ error: "SERVICE_NOT_READY" }, 503);
  const candidate = await currentCandidate(request, env.DB);
  if (!candidate) return json({ error: "AUTH_REQUIRED" }, 401);
  const document = await env.DB.prepare(
    "SELECT r2_key, original_file_name FROM cv_documents WHERE id = ? AND candidate_id = ? AND deleted_at IS NULL LIMIT 1"
  ).bind(documentId, candidate.candidate_id).first<{ r2_key: string; original_file_name: string }>();
  if (!document) return json({ error: "CV_NOT_FOUND" }, 404);

  try {
    const object = await env.CV_BUCKET.get(document.r2_key);
    if (!object) return json({ error: "CV_NOT_FOUND" }, 404);
    const safeName = document.original_file_name.replace(/[^a-zA-Z0-9._-]/g, "_").slice(0, 120) || "candidate-cv.pdf";
    const bytes = await object.arrayBuffer();
    return new Response(bytes, {
      status: 200,
      headers: {
        "content-type": "application/pdf",
        "content-disposition": `attachment; filename="${safeName}"`,
        "cache-control": "no-store",
        "x-content-type-options": "nosniff",
        "referrer-policy": "no-referrer"
      }
    });
  } catch {
    return json({ error: "CV_DOWNLOAD_FAILED" }, 500);
  }
}

function normalizeRoutePath(pathname: string): string {
  let decoded = pathname;
  try { decoded = decodeURIComponent(pathname); } catch { /* Keep malformed paths unmatched. */ }
  return decoded
    .replace(/[\\u200B-\\u200F\\u2060\\uFEFF]/g, "")
    .replace(/\\/+$/, "") || "/";
}

export async function handleRequest(request: Request, env: WorkerEnv): Promise<Response> {
  const url = new URL(request.url);
  // Normalize invisible formatting characters and trailing slashes so copied mobile links
  // cannot turn the public portal route into a false 404.
  const pathname = normalizeRoutePath(pathname);
  if ((pathname === "/" || pathname === "/candidato" || pathname === "/candidate-portal" || pathname === "/candidate-portal.html") && request.method === "GET" && env.ASSETS) {
    return env.ASSETS.fetch(new Request(new URL("/candidate-portal.html", request.url), request));
  }
  if (pathname === "/health") {
    return request.method === "GET" ? json({ status: "ok" }) : json({ error: "METHOD_NOT_ALLOWED" }, 405);
  }
  if (pathname === "/ready") {
    if (request.method !== "GET") return json({ error: "METHOD_NOT_ALLOWED" }, 405);
    if (!env.DB) return json({ status: "not_ready" }, 503);
    try {
      await env.DB.prepare("SELECT 1 AS ready").first();
      return json({ status: "ready" });
    } catch { return json({ status: "not_ready" }, 503); }
  }
  if (pathname === "/api/privacy/deletion-status") {
    return request.method === "GET" ? getCandidateDeletionStatus(request, env) : json({ error: "METHOD_NOT_ALLOWED" }, 405);
  }
  if (pathname === "/api/privacy/delete") {
    return request.method === "POST" ? deleteCandidateData(request, env) : json({ error: "METHOD_NOT_ALLOWED" }, 405);
  }
  if (pathname === "/api/privacy/export") {
    return request.method === "GET" ? exportCandidateData(request, env) : json({ error: "METHOD_NOT_ALLOWED" }, 405);
  }
  const cvDownloadMatch = pathname.match(/^\/api\/privacy\/cv\/([A-Za-z0-9_-]{16,80})$/);
  if (cvDownloadMatch) {
    return request.method === "GET" ? downloadCandidateCv(request, env, cvDownloadMatch[1]) : json({ error: "METHOD_NOT_ALLOWED" }, 405);
  }
  if (pathname === "/api/auth/register") {
    return request.method === "POST" ? register(request, env) : json({ error: "METHOD_NOT_ALLOWED" }, 405);
  }
  if (pathname === "/api/auth/login") {
    return request.method === "POST" ? login(request, env) : json({ error: "METHOD_NOT_ALLOWED" }, 405);
  }
  if (pathname === "/api/auth/logout") {
    return request.method === "POST" ? logout(request, env) : json({ error: "METHOD_NOT_ALLOWED" }, 405);
  }
  if (pathname === "/api/cv/upload") {
    return request.method === "POST" ? uploadCv(request, env) : json({ error: "METHOD_NOT_ALLOWED" }, 405);
  }
  if (pathname === "/api/profile/draft") {
    return request.method === "POST" ? createManualProfileDraft(request, env) : json({ error: "METHOD_NOT_ALLOWED" }, 405);
  }
  if (pathname === "/api/cv/draft") {
    if (request.method === "GET") return getCvDraft(request, env);
    if (request.method === "PUT") return updateCvDraft(request, env);
    return json({ error: "METHOD_NOT_ALLOWED" }, 405);
  }
  if (pathname === "/api/profile/confirm") {
    return request.method === "POST" ? confirmCandidateProfile(request, env) : json({ error: "METHOD_NOT_ALLOWED" }, 405);
  }
  return json({ error: "NOT_FOUND" }, 404);
}

export default {
  fetch(request: Request, env: WorkerEnv): Promise<Response> {
    return handleRequest(request, env);
  }
};
