import { NextResponse } from "next/server";
import { withAuth } from "@/lib/route-auth";
import {
  REFERENCE_BUCKET,
  isOwnStoragePath,
  storagePathFileName,
} from "@/lib/storage-path";
import { extractReferenceDocument } from "@/lib/reference-extractor";

const MAX_UPLOAD_BYTES = 10 * 1024 * 1024;

function toExtractResponse(
  result: Awaited<ReturnType<typeof extractReferenceDocument>>
) {
  if (!result.ok) {
    return NextResponse.json(
      { error: result.error },
      { status: result.status }
    );
  }
  return NextResponse.json({
    extractedText: result.extractedText,
    metadata: result.metadata,
    suggestedMetadata: result.suggestedMetadata,
  });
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
        const result = await extractReferenceDocument(buf, {
          type: data.type,
          name: storagePathFileName(storagePath),
        });
        return toExtractResponse(result);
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

    const result = await extractReferenceDocument(
      Buffer.from(await file.arrayBuffer()),
      { type: file.type, name: file.name }
    );
    return toExtractResponse(result);
  } catch (error) {
    console.error("Extract API error:", error);
    return NextResponse.json(
      { error: "Gagal mengekstrak teks dari file" },
      { status: 502 }
    );
  }
});
