const PBKDF2_ITERATIONS = 310_000;
const SALT_BYTES = 16;
const HASH_BYTES = 32;
const SESSION_BYTES = 32;
const SESSION_TTL_SECONDS = 60 * 60 * 24 * 7;

export interface PasswordCredential {
  salt: string;
  hash: string;
  iterations: number;
}

export interface NewSessionToken {
  token: string;
  tokenHash: string;
  expiresAt: string;
}

function toBase64Url(bytes: Uint8Array): string {
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/g, "");
}

function fromBase64Url(value: string): Uint8Array {
  if (!/^[A-Za-z0-9_-]+$/.test(value)) throw new Error("AUTH_ENCODING_INVALID");
  const base64 = value.replace(/-/g, "+").replace(/_/g, "/");
  const binary = atob(base64 + "=".repeat((4 - base64.length % 4) % 4));
  return Uint8Array.from(binary, (character) => character.charCodeAt(0));
}

function constantTimeEqual(left: Uint8Array, right: Uint8Array): boolean {
  if (left.length !== right.length) return false;
  let difference = 0;
  for (let index = 0; index < left.length; index += 1) {
    difference |= left[index] ^ right[index];
  }
  return difference === 0;
}

async function derivePasswordHash(password: string, salt: Uint8Array, iterations: number): Promise<Uint8Array> {
  const material = await crypto.subtle.importKey(
    "raw", new TextEncoder().encode(password), "PBKDF2", false, ["deriveBits"]
  );
  const saltBuffer = new ArrayBuffer(salt.byteLength);
  new Uint8Array(saltBuffer).set(salt);
  const bits = await crypto.subtle.deriveBits(
    { name: "PBKDF2", hash: "SHA-256", salt: saltBuffer, iterations },
    material,
    HASH_BYTES * 8
  );
  return new Uint8Array(bits);
}

export function validateNewPassword(password: string): boolean {
  const length = new TextEncoder().encode(password).length;
  return length >= 12 && length <= 128;
}

export async function hashCandidatePassword(password: string): Promise<PasswordCredential> {
  if (!validateNewPassword(password)) throw new Error("AUTH_PASSWORD_POLICY");
  const salt = crypto.getRandomValues(new Uint8Array(SALT_BYTES));
  const hash = await derivePasswordHash(password, salt, PBKDF2_ITERATIONS);
  return {
    salt: toBase64Url(salt),
    hash: toBase64Url(hash),
    iterations: PBKDF2_ITERATIONS
  };
}

export async function verifyCandidatePassword(
  password: string,
  credential: PasswordCredential
): Promise<boolean> {
  if (new TextEncoder().encode(password).length > 128) return false;
  if (!Number.isInteger(credential.iterations) ||
      credential.iterations < PBKDF2_ITERATIONS ||
      credential.iterations > 2_000_000) return false;
  try {
    const salt = fromBase64Url(credential.salt);
    const expected = fromBase64Url(credential.hash);
    if (salt.length !== SALT_BYTES || expected.length !== HASH_BYTES) return false;
    const actual = await derivePasswordHash(password, salt, credential.iterations);
    return constantTimeEqual(actual, expected);
  } catch {
    return false;
  }
}

export async function createCandidateSession(now = new Date()): Promise<NewSessionToken> {
  const tokenBytes = crypto.getRandomValues(new Uint8Array(SESSION_BYTES));
  const token = toBase64Url(tokenBytes);
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(token));
  return {
    token,
    tokenHash: toBase64Url(new Uint8Array(digest)),
    expiresAt: new Date(now.getTime() + SESSION_TTL_SECONDS * 1000).toISOString()
  };
}

export async function hashCandidateSessionToken(token: string): Promise<string | null> {
  if (!/^[A-Za-z0-9_-]{40,50}$/.test(token)) return null;
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(token));
  return toBase64Url(new Uint8Array(digest));
}

export const CANDIDATE_SESSION_TTL_SECONDS = SESSION_TTL_SECONDS;
