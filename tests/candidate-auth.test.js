import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  hashCandidatePassword,
  verifyCandidatePassword,
  validateNewPassword,
  createCandidateSession,
  hashCandidateSessionToken,
  CANDIDATE_SESSION_TTL_SECONDS
} from "../dist/security/candidate-auth.js";

describe("candidate authentication primitives", () => {
  it("enforces a bounded password policy", () => {
    assert.equal(validateNewPassword("short"), false);
    assert.equal(validateNewPassword("correct horse battery staple"), true);
    assert.equal(validateNewPassword("a".repeat(129)), false);
  });

  it("hashes passwords with unique salts and verifies without storing plaintext", async () => {
    const first = await hashCandidatePassword("correct horse battery staple");
    const second = await hashCandidatePassword("correct horse battery staple");
    assert.notEqual(first.salt, second.salt);
    assert.notEqual(first.hash, "correct horse battery staple");
    assert.equal(first.iterations >= 310000, true);
    assert.equal(await verifyCandidatePassword("correct horse battery staple", first), true);
    assert.equal(await verifyCandidatePassword("incorrect password", first), false);
  });

  it("rejects malformed or weak stored credentials safely", async () => {
    assert.equal(await verifyCandidatePassword("anything", {
      salt: "bad!", hash: "bad!", iterations: 1
    }), false);
  });

  it("creates opaque sessions and persists only a token digest", async () => {
    const now = new Date("2026-11-28T12:00:00.000Z");
    const session = await createCandidateSession(now);
    assert.notEqual(session.token, session.tokenHash);
    assert.equal(await hashCandidateSessionToken(session.token), session.tokenHash);
    assert.equal(
      new Date(session.expiresAt).getTime() - now.getTime(),
      CANDIDATE_SESSION_TTL_SECONDS * 1000
    );
    assert.equal(await hashCandidateSessionToken("not-a-session"), null);
  });
});
