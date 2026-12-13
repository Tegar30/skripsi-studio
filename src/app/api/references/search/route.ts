import { NextResponse } from "next/server";
import { withAuth } from "@/lib/route-auth";
import {
  cleanText,
  clampInt,
  isUuid,
  jsonError,
} from "@/lib/server-validation";
import { searchAcademicViaRouter } from "@/lib/search/academic";
import { persistProjectReferences } from "@/lib/search/reference-store";

export const POST = withAuth(async (request, { supabase }) => {
  try {
    const body = await request.json();
    const projectId = body?.projectId;
    if (!isUuid(projectId)) return jsonError("projectId tidak valid", 400);

    const query = cleanText(body?.query, 500);
    if (!query) return jsonError("Query pencarian kosong", 400);

    const minYear =
      clampInt(body?.minYear, 1900, new Date().getFullYear() + 1) ?? 2015;
    const language = cleanText(body?.language, 50) || "Indonesia";
    const limit = clampInt(body?.limit, 1, 10) ?? 10;

    const found = await searchAcademicViaRouter(query, {
      minYear,
      language,
      limit,
    });

    const { added, references } = await persistProjectReferences(
      supabase,
      projectId,
      found,
      {
        isVerified: true,
        selectColumns: "id,file_url,metadata,is_verified,created_at",
      }
    );

    return NextResponse.json({
      added,
      references,
    });
  } catch (error) {
    console.error("References search error:", error);
    return jsonError("Gagal mencari referensi", 502);
  }
});
