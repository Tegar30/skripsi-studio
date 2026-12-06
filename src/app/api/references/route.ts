import { NextResponse, type NextRequest } from "next/server";
import { getRouteAuth } from "@/lib/supabase";
import {
  cleanText,
  clampInt,
  isUuid,
  jsonError,
  optionalCleanText,
} from "@/lib/server-validation";

const SOURCE_TYPES = ["journal", "book", "regulation", "web"] as const;
type SourceType = (typeof SOURCE_TYPES)[number];

interface ReferenceMetadata {
  title: string;
  authors: string[];
  year: number;
  sourceType: SourceType;
  doi?: string;
  url?: string;
  fileName?: string;
  pages?: number;
}

function parseMetadata(value: unknown): ReferenceMetadata | null {
  if (!value || typeof value !== "object") return null;
  const raw = value as Record<string, unknown>;
  const sourceType = cleanText(raw.sourceType, 20) as SourceType;
  if (!SOURCE_TYPES.includes(sourceType)) return null;

  const year = clampInt(raw.year, 1500, new Date().getFullYear() + 1);
  const title = cleanText(raw.title, 300);
  if (!year || !title) return null;

  const authorsValue = Array.isArray(raw.authors) ? raw.authors : raw.authors ? [raw.authors] : [];
  const authors = authorsValue
    .map((author) => cleanText(author, 200))
    .filter(Boolean)
    .slice(0, 20);

  return {
    title,
    authors,
    year,
    sourceType,
    doi: optionalCleanText(raw.doi, 500),
    url: optionalCleanText(raw.url, 1000),
    fileName: optionalCleanText(raw.fileName, 255),
    pages: typeof raw.pages === "number" ? raw.pages : undefined,
  };
}

export async function GET(request: NextRequest) {
  try {
    const { supabase, user } = await getRouteAuth(request);
    if (!user) return jsonError("Sesi login tidak ditemukan", 401);

    const projectId = request.nextUrl.searchParams.get("projectId");
    if (!isUuid(projectId)) return jsonError("projectId tidak valid", 400);

    let { data, error } = await supabase
      .from("project_references")
      .select("id,file_url,url,source_type,metadata,is_verified,created_at")
      .eq("project_id", projectId)
      .order("created_at", { ascending: false })
      .limit(100);

    if (error && /column .* does not exist/i.test(error.message || "")) {
      const fb = await supabase
        .from("project_references")
        .select("id,file_url,metadata,is_verified,created_at")
        .eq("project_id", projectId)
        .order("created_at", { ascending: false })
        .limit(100);
      error = fb.error;
      data = (fb.data ?? []).map((r) => ({ ...r, url: null, source_type: null }));
    }

    if (error) throw error;
    return NextResponse.json({ references: data ?? [] });
  } catch (error) {
    console.error("References GET error:", error);
    return jsonError("Gagal memuat referensi", 502);
  }
}

export async function POST(request: NextRequest) {
  try {
    const { supabase, user } = await getRouteAuth(request);
    if (!user) return jsonError("Sesi login tidak ditemukan", 401);

    const body = await request.json();
    const projectId = body?.projectId;
    if (!isUuid(projectId)) return jsonError("projectId tidak valid", 400);

    const extractedText = cleanText(body?.extractedText, 1_500_000);
    if (!extractedText) return jsonError("Teks referensi kosong", 400);

    const metadata = parseMetadata(body?.metadata);
    if (!metadata) return jsonError("Metadata referensi tidak lengkap", 400);

    const fileUrl =
      optionalCleanText(body?.fileUrl, 1000) ||
      `upload://${metadata.fileName || "referensi"}`;
    const isVerified = Boolean(metadata.title && metadata.year && extractedText);

    const refUrl = metadata.url || (fileUrl.startsWith("http") ? fileUrl : null);

    let { data, error } = await supabase
      .from("project_references")
      .insert({
        project_id: projectId,
        file_url: fileUrl,
        url: refUrl,
        source_type: metadata.sourceType,
        extracted_text: extractedText,
        metadata,
        is_verified: isVerified,
      })
      .select("id,file_url,url,source_type,metadata,is_verified,created_at")
      .single();

    if (error && /column .* does not exist/i.test(error.message || "")) {
      const fb = await supabase
        .from("project_references")
        .insert({
          project_id: projectId,
          file_url: fileUrl,
          extracted_text: extractedText,
          metadata,
          is_verified: isVerified,
        })
        .select("id,file_url,metadata,is_verified,created_at")
        .single();
      error = fb.error;
      data = fb.data ? { ...fb.data, url: refUrl, source_type: metadata.sourceType } : null;
    }

    if (error) throw error;
    return NextResponse.json({ reference: data }, { status: 201 });
  } catch (error) {
    console.error("References POST error:", error);
    return jsonError("Gagal menyimpan referensi", 502);
  }
}

export async function DELETE(request: NextRequest) {
  try {
    const { supabase, user } = await getRouteAuth(request);
    if (!user) return jsonError("Sesi login tidak ditemukan", 401);

    const id = request.nextUrl.searchParams.get("id");
    const projectId = request.nextUrl.searchParams.get("projectId");
    if (!isUuid(id) || !isUuid(projectId)) {
      return jsonError("id dan projectId wajib valid", 400);
    }

    const { data, error } = await supabase
      .from("project_references")
      .delete()
      .eq("id", id)
      .eq("project_id", projectId)
      .select("id")
      .maybeSingle();

    if (error) throw error;
    if (!data) return jsonError("Referensi tidak ditemukan", 404);
    return NextResponse.json({ deleted: data.id });
  } catch (error) {
    console.error("References DELETE error:", error);
    return jsonError("Gagal menghapus referensi", 502);
  }
}