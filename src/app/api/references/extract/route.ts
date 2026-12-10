import { NextResponse } from "next/server";
import * as mammoth from "mammoth";
import { PDFParse } from "pdf-parse";
import { withAuth } from "@/lib/route-auth";
import {
  REFERENCE_BUCKET,
  isOwnStoragePath,
  storagePathFileName,
} from "@/lib/storage-path";

const MAX_UPLOAD_BYTES = 10 * 1024 * 1024;

function isPdfBuffer(buf: Buffer): boolean {
  return buf.length >= 5 && buf.subarray(0, 5).toString("ascii") === "%PDF-";
}

function isZipBuffer(buf: Buffer): boolean {
  return (
    buf.length >= 4 &&
    buf[0] === 0x50 &&
    buf[1] === 0x4b &&
    buf[2] === 0x03 &&
    buf[3] === 0x04
  );
}

function guessMetadata(text: string, fileName: string) {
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
  const sourceType =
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

async function extractBuffer(
  buffer: Buffer,
  fileType: string,
  fileName: string
) {
  if (
    fileType === "application/pdf" ||
    fileName.toLowerCase().endsWith(".pdf")
  ) {
    if (!isPdfBuffer(buffer)) {
      return NextResponse.json(
        { error: "Isi file tidak sesuai format PDF yang valid." },
        { status: 400 }
      );
    }

    const parser = new PDFParse({ data: new Uint8Array(buffer) });
    let textResult;
    try {
      textResult = await parser.getText();
    } finally {
      await parser.destroy().catch(() => {});
    }

    const extracted = textResult.text || "";
    const pageCount = textResult.total || 0;

    if (pageCount > 0 && !extracted.trim()) {
      return NextResponse.json(
        {
          error: "File PDF hasil scan tanpa teks. Mohon unggah PDF berteks.",
        },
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
    if (!isZipBuffer(buffer)) {
      return NextResponse.json(
        { error: "Isi file tidak sesuai format DOCX yang valid." },
        { status: 400 }
      );
    }
    const result = await mammoth.extractRawText({ buffer });

    if (!result.value.trim()) {
      return NextResponse.json(
        {
          error:
            "File DOCX tidak mengandung teks. Mohon unggah file yang valid.",
        },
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
    {
      error:
        "Format file tidak didukung. Hanya PDF atau DOCX yang diperbolehkan.",
    },
    { status: 400 }
  );
}

export const POST = withAuth(async (request, { supabase, user }) => {
  try {
    const contentType = request.headers.get("content-type") || "";

    // File besar: klien mengunggahnya ke Storage, lalu hanya mengirim path
    // (body kecil) karena Vercel menolak body fungsi > 4,5 MB dengan 413.
    if (contentType.includes("application/json")) {
      const body = (await request.json().catch(() => null)) as {
        storagePath?: string;
      } | null;
      const storagePath = String(body?.storagePath || "");
      if (!isOwnStoragePath(storagePath, user.id)) {
        return NextResponse.json(
          { error: "Path file tidak valid" },
          { status: 400 }
        );
      }

      const { data, error } = await supabase.storage
        .from(REFERENCE_BUCKET)
        .download(storagePath);
      if (error || !data) {
        return NextResponse.json(
          { error: "Gagal mengambil file dari penyimpanan" },
          { status: 400 }
        );
      }
      const buf = Buffer.from(await data.arrayBuffer());
      if (buf.length > MAX_UPLOAD_BYTES) {
        return NextResponse.json(
          { error: "Ukuran file melebihi batas maksimum 10 MB." },
          { status: 413 }
        );
      }

      try {
        return await extractBuffer(
          buf,
          data.type,
          storagePathFileName(storagePath)
        );
      } finally {
        // Salinan sementara hanya untuk ekstraksi; jangan menumpuk di Storage.
        await supabase.storage
          .from(REFERENCE_BUCKET)
          .remove([storagePath])
          .catch(() => {});
      }
    }

    const formData = await request.formData();
    const file = formData.get("file") as File | null;

    if (!file) {
      return NextResponse.json(
        { error: "File tidak ditemukan" },
        { status: 400 }
      );
    }

    if (file.size > MAX_UPLOAD_BYTES) {
      return NextResponse.json(
        { error: "Ukuran file melebihi batas maksimum 10 MB." },
        { status: 413 }
      );
    }

    return await extractBuffer(
      Buffer.from(await file.arrayBuffer()),
      file.type,
      file.name
    );
  } catch (error) {
    console.error("Extract API error:", error);
    return NextResponse.json(
      { error: "Gagal mengekstrak teks dari file" },
      { status: 502 }
    );
  }
});
