import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { validateCvUpload, MAX_CV_BYTES } from "../dist/policy/cv-upload.js";
import { createCvDraft } from "../dist/services/cv-ingestion.js";

function pdfBytes(text = "CV") {
  return new TextEncoder().encode(`%PDF-1.7\n${text}\n%%EOF`);
}
function upload(bytes = pdfBytes()) {
  return { fileName: "candidato.pdf", mimeType: "application/pdf", declaredSize: bytes.byteLength, bytes };
}

describe("CV upload validation", () => {
  it("accepts a PDF with a valid signature", () => {
    assert.deepEqual(validateCvUpload(upload()), { valid: true, errors: [] });
  });
  it("rejects extension and MIME spoofing", () => {
    const value = upload(new TextEncoder().encode("<html>not a pdf</html>"));
    value.fileName = "cv.pdf";
    value.mimeType = "text/html";
    assert.equal(validateCvUpload(value).valid, false);
    assert.ok(validateCvUpload(value).errors.includes("PDF_SIGNATURE_INVALID"));
    assert.ok(validateCvUpload(value).errors.includes("MIME_TYPE_INVALID"));
  });
  it("rejects size mismatch, empty and oversized files", () => {
    assert.ok(validateCvUpload({ ...upload(), declaredSize: 2 }).errors.includes("FILE_SIZE_MISMATCH"));
    assert.ok(validateCvUpload(upload(new Uint8Array())).errors.includes("FILE_EMPTY"));
    const bytes = new Uint8Array(MAX_CV_BYTES + 1);
    bytes.set(new TextEncoder().encode("%PDF-"));
    assert.ok(validateCvUpload(upload(bytes)).errors.includes("FILE_TOO_LARGE"));
  });
  it("accepts a PDF header within the first 1,024 bytes", () => {
    const bytes = new TextEncoder().encode(`%PDF-1.4\n${" ".repeat(100)}body`);
    assert.equal(validateCvUpload(upload(bytes)).valid, true);
  });
});

describe("CV extraction and review draft", () => {
  it("creates a review draft with page evidence and no pre-confirmed fields", async () => {
    const source = "María Pérez\nExperiencia: reposición";
    const draft = await createCvDraft(upload(), {
      async extract() { return { pages: [source] }; }
    }, {
      async parse() {
        return {
          fullName: { value: "María Pérez", page: 1, evidence: "María Pérez", confidence: 0.99 },
          experience: { value: "Reposición", page: 1, evidence: "Experiencia: reposición", confidence: 0.92 }
        };
      }
    });
    assert.equal(draft.status, "needs_review");
    assert.equal(draft.pageCount, 1);
    assert.equal(draft.fields.fullName.confirmedByCandidate, false);
    assert.equal(draft.fields.fullName.value, "María Pérez");
  });
  it("rejects extracted fields without matching evidence", async () => {
    await assert.rejects(() => createCvDraft(upload(), {
      async extract() { return { pages: ["Nombre: María"] }; }
    }, {
      async parse() {
        return { fullName: { value: "María Pérez", page: 1, evidence: "María Pérez", confidence: 0.9 } };
      }
    }), /CV_NO_VERIFIABLE_FIELDS/);
  });
  it("rejects an empty or image-only extraction until OCR is provided", async () => {
    await assert.rejects(() => createCvDraft(upload(), {
      async extract() { return { pages: ["  "] }; }
    }, { async parse() { return {}; } }), /CV_TEXT_EXTRACTION_EMPTY/);
  });
  it("rejects invalid page references and confidence values", async () => {
    const draft = await createCvDraft(upload(), {
      async extract() { return { pages: ["Nombre: Ana"] }; }
    }, {
      async parse() {
        return {
          validName: { value: "Ana", page: 1, evidence: "Nombre: Ana", confidence: 0.9 },
          inventedEmail: { value: "falso@example.com", page: 1, evidence: "Nombre: Ana", confidence: 0.9 },
          badPage: { value: "Ana", page: 2, evidence: "Ana", confidence: 0.9 },
          badConfidence: { value: "Ana", page: 1, evidence: "Ana", confidence: 2 }
        };
      }
    });
    assert.equal(Object.keys(draft.fields).length, 1);
    assert.equal(draft.warnings.length, 3);
    assert.ok(draft.warnings.includes("FIELD_VALUE_NOT_GROUNDED:inventedEmail"));
  });
});
