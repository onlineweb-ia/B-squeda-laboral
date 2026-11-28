import type { CvUploadInput, CvUploadValidation } from "../domain/cv.js";

export const MAX_CV_BYTES = 10 * 1024 * 1024;
const PDF_SIGNATURE = [0x25, 0x50, 0x44, 0x46, 0x2d]; // %PDF-

export function validateCvUpload(input: CvUploadInput): CvUploadValidation {
  const errors: string[] = [];
  if (!input || typeof input !== "object" || !(input.bytes instanceof Uint8Array)) {
    return { valid: false, errors: ["FILE_INVALID"] };
  }
  if (!input.fileName || !/\.pdf$/i.test(input.fileName)) errors.push("FILE_EXTENSION_INVALID");
  if (input.mimeType !== "application/pdf") errors.push("MIME_TYPE_INVALID");
  if (!Number.isSafeInteger(input.declaredSize) || input.declaredSize !== input.bytes.byteLength) {
    errors.push("FILE_SIZE_MISMATCH");
  }
  if (input.bytes.byteLength === 0) errors.push("FILE_EMPTY");
  if (input.bytes.byteLength > MAX_CV_BYTES) errors.push("FILE_TOO_LARGE");

  // The PDF header is permitted within the first 1,024 bytes by the PDF specification.
  const headerFound = PDF_SIGNATURE.some((_, offset) =>
    offset === 0 && input.bytes.byteLength >= PDF_SIGNATURE.length
      ? PDF_SIGNATURE.every((byte, i) => input.bytes[i] === byte)
      : false
  ) || findPdfHeader(input.bytes);
  if (!headerFound) errors.push("PDF_SIGNATURE_INVALID");
  return { valid: errors.length === 0, errors };
}

function findPdfHeader(bytes: Uint8Array): boolean {
  const limit = Math.min(bytes.byteLength - PDF_SIGNATURE.length, 1024);
  for (let start = 1; start <= limit; start += 1) {
    if (PDF_SIGNATURE.every((byte, index) => bytes[start + index] === byte)) return true;
  }
  return false;
}
