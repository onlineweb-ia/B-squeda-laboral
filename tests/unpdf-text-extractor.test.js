import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { UnpdfTextExtractor } from "../dist/services/unpdf-text-extractor.js";
import { createCvDraft } from "../dist/services/cv-ingestion.js";

// Build a small, standards-compliant PDF with a real selectable text layer.
// The fixture is synthetic and contains no personal data.
function createTextPdf(lines) {
  const escaped = lines.map((line) => line.replace(/[\\\\()]/g, "\\\\const escaped = lines.map((line) => line.replaceAll("\\\\", "\\\\\\\\").replaceAll("(", "\\\\(").replaceAll(")", "\\\\)"));"));
  const commands = ["BT", "/F1 12 Tf", "72 720 Td"];
  escaped.forEach((line, index) => {
    if (index > 0) commands.push("0 -18 Td");
    commands.push(`(${line}) Tj`);
  });
  commands.push("ET");
  const stream = commands.join("\n");
  const objects = [
    "<< /Type /Catalog /Pages 2 0 R >>",
    "<< /Type /Pages /Kids [3 0 R] /Count 1 >>",
    "<< /Type /Page /Parent 2 0 R /Resources << /Font << /F1 4 0 R >> >> /MediaBox [0 0 612 792] /Contents 5 0 R >>",
    "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>",
    `<< /Length ${Buffer.byteLength(stream)} >>\nstream\n${stream}\nendstream`
  ];
  let pdf = "%PDF-1.4\n";
  const offsets = [0];
  for (const [index, body] of objects.entries()) {
    offsets.push(Buffer.byteLength(pdf));
    pdf += `${index + 1} 0 obj\n${body}\nendobj\n`;
  }
  const xrefOffset = Buffer.byteLength(pdf);
  pdf += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`;
  for (const offset of offsets.slice(1)) {
    pdf += `${String(offset).padStart(10, "0")} 00000 n \n`;
  }
  pdf += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xrefOffset}\n%%EOF`;
  return new Uint8Array(Buffer.from(pdf, "binary"));
}

describe("UnpdfTextExtractor", () => {
  it("extracts actual selectable text from a generated PDF page", async () => {
    const bytes = createTextPdf(["Carlos Perez", "Experiencia: reposicion"]);
    const result = await new UnpdfTextExtractor().extract(bytes);
    assert.equal(result.pages.length, 1);
    assert.match(result.pages[0], /Carlos Perez/);
    assert.match(result.pages[0], /Experiencia: reposicion/);
  });

  it("passes extracted PDF text into the candidate review draft flow", async () => {
    const bytes = createTextPdf(["Carlos Perez", "Experiencia: reposicion"]);
    const draft = await createCvDraft({
      fileName: "synthetic-cv.pdf",
      mimeType: "application/pdf",
      declaredSize: bytes.byteLength,
      bytes
    }, new UnpdfTextExtractor(), {
      async parse(pages) {
        return {
          fullName: {
            value: "Carlos Perez",
            page: 1,
            evidence: "Carlos Perez",
            confidence: 0.99
          }
        };
      }
    });
    assert.equal(draft.status, "needs_review");
    assert.equal(draft.fields.fullName.value, "Carlos Perez");
    assert.equal(draft.fields.fullName.confirmedByCandidate, false);
  });

  it("rejects malformed PDF bytes with a stable error", async () => {
    await assert.rejects(
      () => new UnpdfTextExtractor().extract(new TextEncoder().encode("%PDF-not-valid")),
      /CV_PDF_PARSE_FAILED/
    );
  });
});
