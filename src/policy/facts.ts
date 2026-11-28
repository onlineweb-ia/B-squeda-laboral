import type { CandidateFact } from "../domain/types.js";

export function assertFactsAreGrounded(claims: string[], facts: CandidateFact[]): void {
  const confirmed = new Set(
    facts
      .filter((fact) => fact.confirmedByCandidate)
      .map((fact) => fact.value.trim().toLocaleLowerCase("es-AR"))
  );

  const unsupported = claims.filter(
    (claim) => !confirmed.has(claim.trim().toLocaleLowerCase("es-AR"))
  );

  if (unsupported.length) {
    throw new Error(`UNSUPPORTED_CANDIDATE_FACTS: ${unsupported.join("; ")}`);
  }
}
