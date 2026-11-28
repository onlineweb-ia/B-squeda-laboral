import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { ConservativeCvFieldParser } from "../dist/services/conservative-cv-field-parser.js";
import { createCvDraft } from "../dist/services/cv-ingestion.js";

describe("ConservativeCvFieldParser", () => {
  it("extracts explicitly labelled profile facts with page evidence", async () => {
    const parser = new ConservativeCvFieldParser();
    const pages = [
      "Nombre completo: Ana Pérez\nEmail: ana@example.com\nTeléfono: 11 5555-1234\nLocalidad: González Catán\nProvincia: Buenos Aires\nHabilidades: Excel, Atención al cliente\nLicencias: Registro B1"
    ];
    const result = await parser.parse(pages);
    assert.equal(result.fullName.value, "Ana Pérez");
    assert.equal(result.email.value, "ana@example.com");
    assert.equal(result.phone.value, "11 5555-1234");
    assert.equal(result.city.value, "González Catán");
    assert.deepEqual(result.skills.value, ["Excel", "Atención al cliente"]);
    assert.equal(result.fullName.page, 1);
    assert.equal(result.fullName.evidence, "Nombre completo: Ana Pérez");
  });

  it("does not invent fields from free text or infer experience duration", async () => {
    const result = await new ConservativeCvFieldParser().parse([
      "Soy una persona responsable y trabajadora.\nTrabajé muchos años en depósitos."
    ]);
    assert.deepEqual(Object.keys(result), []);
  });

  it("keeps first occurrence and records its original page", async () => {
    const result = await new ConservativeCvFieldParser().parse([
      "Localidad: Morón",
      "Localidad: Ituzaingó"
    ]);
    assert.equal(result.city.value, "Morón");
    assert.equal(result.city.page, 1);
  });

  it("feeds extracted fields into an unconfirmed candidate review draft", async () => {
    const source = "Nombre completo: Ana Pérez\nEmail: ana@example.com";
    const draft = await createCvDraft({
      fileName: "cv.pdf",
      mimeType: "application/pdf",
      declaredSize: 10,
      bytes: new Uint8Array([...new TextEncoder().encode("%PDF-"), 1, 2, 3, 4, 5])
    }, {
      async extract() { return { pages: [source] }; }
    }, new ConservativeCvFieldParser());
    assert.equal(draft.status, "needs_review");
    assert.equal(draft.fields.fullName.confirmedByCandidate, false);
    assert.equal(draft.fields.email.value, "ana@example.com");
  });

  it("rejects an invalid page count", async () => {
    await assert.rejects(
      () => new ConservativeCvFieldParser().parse([]),
      /CV_PARSER_PAGE_COUNT_INVALID/
    );
  });
});
