import * as mammoth from "mammoth";
import { PDFParse } from "pdf-parse";

export interface SuggestedReferenceMetadata {
  title: string;
  authors: string[];
  year: number | null;
  sourceType: "regulation" | "journal" | "book" | "web";
  fileName: string;
}

export type ExtractReferenceResult =
  | {
      ok: true;
      extractedText: string;
      metadata: {
        fileName: string;
        pages?: number;
        messages?: unknown[];
      };
      suggestedMetadata: SuggestedReferenceMetadata;
    }
  | {
      ok: false;
      status: number;
      error: string;
    };

export interface ReferenceExtractorDeps {
  parsePdf?: (data: Uint8Array) => Promise<{ text: string; total: number }>;
  parseDocx?: (
    buffer: Buffer
  ) => Promise<{ value: string; messages: unknown[] }>;
}

export function isPdfBuffer(buf: Buffer): boolean {
  return buf.length >= 5 && buf.subarray(0, 5).toString("ascii") === "%PDF-";
}

export function isZipBuffer(buf: Buffer): boolean {
  return (
    buf.length >= 4 &&
    buf[0] === 0x50 &&
    buf[1] === 0x4b &&
    buf[2] === 0x03 &&
    buf[3] === 0x04
  );
}

export function guessReferenceMetadata(
  text: string,
  fileName: string
): SuggestedReferenceMetadata {
  const head = text.slice(0, 12_000);
  const lines = head
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean);
  const baseName = fileName
    .replace(/\.[^.]+$/, "")
    .replace(/[_-]+/g, " ")
    .trim();

  const title =
    lines.find(
      (line) =>
        line.length >= 20 &&
        line.length <= 300 &&
        !/^(abstract|abstrak|doi|keywords|kata kunci|issn|isbn|vol\.?|no\.?)\b/i.test(
          line
        )
    ) || baseName;

  const yearMatch = head.match(/\b(19|20)\d{2}\b/);
  const year = yearMatch ? Number(yearMatch[0]) : null;

  const lower = head.toLowerCase();
  const sourceType: SuggestedReferenceMetadata["sourceType"] =
    /undang-undang|peraturan (pemerintah|menteri|daerah)|keputusan menteri/.test(
      lower
    )
      ? "regulation"
      : /doi\.org|abstract|keywords|jurnal|journal/.test(lower)
        ? "journal"
        : /isbn|penerbit|publisher|edisi|edition/.test(lower)
          ? "book"
          : "web";

  const authorLine = lines.find(
    (line) =>
      line !== title &&
      /^[A-Z][A-Za-z.'-]+(?:\s+[A-Z][A-Za-z.'-]+){1,3}(?:,\s*|$)/.test(line)
  );
  const authors = authorLine
    ? authorLine
        .split(/\s*(?:,|;|&|\band\b)\s*/)
        .map((name) => name.trim())
        .filter(Boolean)
        .slice(0, 6)
    : [];

  return {
    title,
    authors,
    year,
    sourceType,
    fileName,
  };
}

async function defaultParsePdf(
  data: Uint8Array
): Promise<{ text: string; total: number }> {
  const parser = new PDFParse({ data });
  try {
    const result = await parser.getText();
    return { text: result.text || "", total: result.total || 0 };
  } finally {
    await parser.destroy().catch(() => {});
  }
}

async function defaultParseDocx(
  buffer: Buffer
): Promise<{ value: string; messages: unknown[] }> {
  return mammoth.extractRawText({ buffer });
}

/**
 * Ekstrak teks dan metadata dari buffer dokumen PDF atau DOCX.
 */
export async function extractReferenceDocument(
  buffer: Buffer,
  file: { type: string; name: string },
  deps: ReferenceExtractorDeps = {}
): Promise<ExtractReferenceResult> {
  const { type: fileType, name: fileName } = file;
  const parsePdf = deps.parsePdf ?? defaultParsePdf;
  const parseDocx = deps.parseDocx ?? defaultParseDocx;

  if (
    fileType === "application/pdf" ||
    fileName.toLowerCase().endsWith(".pdf")
  ) {
    if (!isPdfBuffer(buffer)) {
      return {
        ok: false,
        status: 400,
        error: "Isi file tidak sesuai format PDF yang valid.",
      };
    }

    const textResult = await parsePdf(new Uint8Array(buffer));
    const extracted = textResult.text || "";
    const pageCount = textResult.total || 0;

    if (pageCount > 0 && !extracted.trim()) {
      return {
        ok: false,
        status: 400,
        error: "File PDF hasil scan tanpa teks. Mohon unggah PDF berteks.",
      };
    }

    return {
      ok: true,
      extractedText: extracted,
      metadata: {
        pages: pageCount,
        fileName,
      },
      suggestedMetadata: guessReferenceMetadata(extracted, fileName),
    };
  }

  if (
    fileType ===
      "application/vnd.openxmlformats-officedocument.wordprocessingml.document" ||
    fileName.toLowerCase().endsWith(".docx")
  ) {
    if (!isZipBuffer(buffer)) {
      return {
        ok: false,
        status: 400,
        error: "Isi file tidak sesuai format DOCX yang valid.",
      };
    }

    const result = await parseDocx(buffer);
    if (!result.value.trim()) {
      return {
        ok: false,
        status: 400,
        error: "File DOCX tidak mengandung teks. Mohon unggah file yang valid.",
      };
    }

    return {
      ok: true,
      extractedText: result.value,
      metadata: {
        fileName,
        messages: result.messages,
      },
      suggestedMetadata: guessReferenceMetadata(result.value, fileName),
    };
  }

  return {
    ok: false,
    status: 400,
    error:
      "Format file tidak didukung. Hanya PDF atau DOCX yang diperbolehkan.",
  };
}
