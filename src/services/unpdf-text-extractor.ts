import { extractText, getDocumentProxy } from "unpdf";
import type { CvTextDocument, CvTextExtractor } from "../domain/cv.js";

const MAX_CV_PAGES = 100;
const MAX_PDF_IMAGE_PIXELS = 16_777_216;

/**
 * Extracts the selectable text layer from a PDF using unpdf's serverless PDF.js build.
 * This adapter is compatible with edge/serverless runtimes such as Cloudflare Workers.
 * It does not perform OCR: image-only pages are returned with empty text.
 */
export class UnpdfTextExtractor implements CvTextExtractor {
  async extract(bytes: Uint8Array): Promise<CvTextDocument> {
    // PDF.js takes ownership of its input buffer; never transfer the caller's buffer.
    const ownedBytes = new Uint8Array(bytes);
    let document: Awaited<ReturnType<typeof getDocumentProxy>> | undefined;

    try {
      document = await getDocumentProxy(ownedBytes, {
        isEvalSupported: false,
        maxImageSize: MAX_PDF_IMAGE_PIXELS
      });

      if (document.numPages < 1) {
        throw new Error("CV_PDF_EMPTY");
      }
      if (document.numPages > MAX_CV_PAGES) {
        throw new Error("CV_PAGE_LIMIT_EXCEEDED");
      }

      const result = await extractText(document, { mergePages: false });
      if (!Array.isArray(result.text)) {
        throw new Error("CV_PDF_TEXT_RESULT_INVALID");
      }
      if (result.totalPages !== document.numPages || result.text.length !== document.numPages) {
        throw new Error("CV_PDF_PAGE_COUNT_MISMATCH");
      }

      return { pages: result.text };
    } catch (error) {
      if (error instanceof Error && error.message.startsWith("CV_")) {
        throw error;
      }
      // Avoid returning parser internals or PDF content in public error messages.
      throw new Error("CV_PDF_PARSE_FAILED");
    } finally {
      if (document) {
        await document.destroy().catch(() => undefined);
      }
    }
  }
}
