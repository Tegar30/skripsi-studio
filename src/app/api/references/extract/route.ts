import { NextResponse } from "next/server";
import * as mammoth from "mammoth";
import { PDFParse } from "pdf-parse";

function guessMetadata(text: string, fileName: string) {
  const head = text.slice(0, 12_000);
  const lines = head
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean);
  const baseName = fileName.replace(/\.[^.]+$/, "").replace(/[_-]+/g, " ").trim();

  const title =
    lines.find(
      (line) =>
        line.length >= 20 &&
        line.length <= 300 &&
        !/^(abstract|abstrak|doi|keywords|kata kunci|issn|isbn|vol\.?|no\.?)\b/i.test(line)
    ) || baseName;

  const yearMatch = head.match(/\b(19|20)\d{2}\b/);
  const year = yearMatch ? Number(yearMatch[0]) : null;

  const lower = head.toLowerCase();
  const sourceType = /undang-undang|peraturan (pemerintah|menteri|daerah)|keputusan menteri/.test(lower)
    ? "regulation"
    : /doi\.org|abstract|keywords|jurnal|journal/.test(lower)
      ? "journal"
      : /isbn|penerbit|publisher|edisi|edition/.test(lower)
        ? "book"
        : "web";

  const authorLine = lines.find(
    (line) => line !== title && /^[A-Z][A-Za-z.'-]+(?:\s+[A-Z][A-Za-z.'-]+){1,3}(?:,\s*|$)/.test(line)
  );
  const authors = authorLine
    ? authorLine.split(/\s*(?:,|;|&|\band\b)\s*/).map((name) => name.trim()).filter(Boolean).slice(0, 6)
    : [];

  return {
    title,
    authors,
    year,
    sourceType,
    fileName,
  };
}

export async function POST(request: Request) {
  try {
    const formData = await request.formData();
    const file = formData.get("file") as File | null;

    if (!file) {
      return NextResponse.json(
        { error: "File tidak ditemukan" },
        { status: 400 }
      );
    }

    const buffer = Buffer.from(await file.arrayBuffer());
    const fileType = file.type;
    const fileName = file.name;

    if (fileType === "application/pdf" || fileName.toLowerCase().endsWith(".pdf")) {
      const parser = new PDFParse({ data: new Uint8Array(buffer) });
      const textResult = await parser.getText();
      await parser.destroy();

      const extracted = textResult.text || "";
      const pageCount = textResult.total || 0;

      if (pageCount > 0 && !extracted.trim()) {
        return NextResponse.json(
          { error: "File PDF hasil scan tanpa teks. Mohon unggah PDF berteks." },
          { status: 400 }
        );
      }

      return NextResponse.json({
        extractedText: extracted,
        metadata: {
          pages: pageCount,
          fileName,
        },
        suggestedMetadata: guessMetadata(extracted, fileName),
      });
    }

    if (
      fileType ===
        "application/vnd.openxmlformats-officedocument.wordprocessingml.document" ||
      fileName.toLowerCase().endsWith(".docx")
    ) {
      const result = await mammoth.extractRawText({ buffer });

      if (!result.value.trim()) {
        return NextResponse.json(
          { error: "File DOCX tidak mengandung teks. Mohon unggah file yang valid." },
          { status: 400 }
        );
      }

      return NextResponse.json({
        extractedText: result.value,
        metadata: {
          fileName,
          messages: result.messages,
        },
        suggestedMetadata: guessMetadata(result.value, fileName),
      });
    }

    return NextResponse.json(
      { error: "Format file tidak didukung. Hanya PDF atau DOCX yang diperbolehkan." },
      { status: 400 }
    );
  } catch (error) {
    console.error("Extract API error:", error);
    return NextResponse.json(
      { error: "Gagal mengekstrak teks dari file" },
      { status: 502 }
    );
  }
}
