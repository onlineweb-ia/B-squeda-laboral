import type { CandidateProfile } from "../domain/candidate.js";
import type { CvFieldParser, CvExtractedField } from "../domain/cv.js";

const PROFILE_FIELDS = [
  "fullName", "email", "phone", "city", "province",
  "skills", "licenses", "experienceSummary", "educationSummary"
] as const satisfies readonly (keyof CandidateProfile)[];

type SupportedField = typeof PROFILE_FIELDS[number];

const MAX_PAGES = 100;
const MAX_LINE_LENGTH = 500;

function normalizeLabel(value: string): string {
  return value.normalize("NFD").replace(/[\u0300-\u036f]/g, "")
    .toLocaleLowerCase("es-AR").replace(/[^a-z0-9]+/g, " ").trim();
}

function labelledValue(line: string, labels: string[]): string | undefined {
  const separator = line.search(/[:\-]/);
  if (separator < 1) return undefined;
  const label = normalizeLabel(line.slice(0, separator));
  if (!labels.some((candidate) => label === normalizeLabel(candidate))) return undefined;
  const value = line.slice(separator + 1).trim();
  return value.length > 0 && value.length <= MAX_LINE_LENGTH ? value : undefined;
}

function field(value: string | string[], page: number, evidence: string, confidence: number): CvExtractedField {
  return { value, page, evidence, confidence };
}

/**
 * Conservative, deterministic parser. It only extracts explicitly labelled facts
 * (except email, which must match a complete email token). It never infers dates,
 * job titles, experience duration, education status, availability or preferences.
 */
export class ConservativeCvFieldParser implements CvFieldParser {
  async parse(pages: string[]): Promise<Record<SupportedField, CvExtractedField>> {
    if (!Array.isArray(pages) || pages.length === 0 || pages.length > MAX_PAGES) {
      throw new Error("CV_PARSER_PAGE_COUNT_INVALID");
    }

    const output: Partial<Record<SupportedField, CvExtractedField>> = {};
    const add = (key: SupportedField, value: string | string[], page: number, evidence: string, confidence: number) => {
      if (output[key] === undefined) output[key] = field(value, page, evidence, confidence);
    };

    for (const [pageIndex, pageText] of pages.entries()) {
      if (typeof pageText !== "string") continue;
      const lines = pageText.split(/\r?\n/).map((line) => line.trim())
        .filter((line) => line.length > 0 && line.length <= MAX_LINE_LENGTH);

      for (const line of lines) {
        const emailMatches = line.match(/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/ig);
        if (emailMatches?.length === 1) {
          add("email", emailMatches[0], pageIndex + 1, emailMatches[0], 0.99);
        }

        const rules: Array<[SupportedField, string[]]> = [
          ["fullName", ["nombre", "nombre completo", "apellido y nombre"]],
          ["phone", ["telefono", "celular", "telefono de contacto"]],
          ["city", ["localidad", "ciudad"]],
          ["province", ["provincia"]],
          ["experienceSummary", ["experiencia", "experiencia laboral", "perfil profesional"]],
          ["educationSummary", ["educacion", "formacion", "formacion academica"]],
        ];
        for (const [key, labels] of rules) {
          const value = labelledValue(line, labels);
          if (value) add(key, value, pageIndex + 1, line, key === "fullName" ? 0.95 : 0.88);
        }

        for (const [key, labels] of [
          ["skills", ["habilidades", "competencias", "conocimientos"]],
          ["licenses", ["licencias", "registros", "certificaciones", "matriculas"]]
        ] as const) {
          const value = labelledValue(line, [...labels]);
          if (value) {
            const items = value.split(/[,;|]/).map((item) => item.trim())
              .filter((item) => item.length > 0 && item.length <= 80).slice(0, 40);
            if (items.length > 0) add(key, items, pageIndex + 1, line, 0.85);
          }
        }
      }
    }

    return output as Record<SupportedField, CvExtractedField>;
  }
}
