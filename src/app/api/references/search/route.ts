import { NextResponse } from "next/server";
import { withAuth } from "@/lib/route-auth";
import {
  cleanText,
  clampInt,
  isUuid,
  jsonError,
} from "@/lib/server-validation";
import { searchAcademicViaRouter } from "@/lib/search/academic";
import {
  buildDeduplicationSets,
  filterDuplicates,
} from "@/lib/reference-dedup";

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
    const limit = clampInt(body?.limit, 1, 20) ?? 10;

    const found = await searchAcademicViaRouter(query, {
      minYear,
      language,
      limit,
    });

    const { data: existing } = await supabase
      .from("project_references")
      .select("id,metadata")
      .eq("project_id", projectId);

    const existingRows = (existing ?? []) as Array<{
      id: string;
      metadata?: Record<string, unknown> | null;
    }>;
    const { seenDoi, seenTitle } = buildDeduplicationSets(existingRows);
    const toInsert = filterDuplicates(found, seenDoi, seenTitle).map(
      (item) => ({
        project_id: projectId,
        file_url:
          item.url ||
          (item.doi
            ? `https://doi.org/${item.doi}`
            : `search://${encodeURIComponent(item.title)}`),
        extracted_text: `${item.title}\n\n${item.snippet ?? ""}`.slice(
          0,
          100_000
        ),
        metadata: {
          title: item.title,
          authors: item.authors,
          year: item.year,
          journal: item.journal,
          doi: item.doi,
          url: item.url,
          sourceType:
            item.sourceType === "journal"
              ? "journal"
              : item.sourceType === "book"
                ? "book"
                : "web",
        },
        is_verified: true,
      })
    );

    if (toInsert.length > 0) {
      const { error } = await supabase
        .from("project_references")
        .insert(toInsert);
      if (error) throw error;
    }

    const { data: allRefs, error: listError } = await supabase
      .from("project_references")
      .select("id,file_url,metadata,is_verified,created_at")
      .eq("project_id", projectId)
      .order("created_at", { ascending: false })
      .limit(200);
    if (listError) throw listError;

    return NextResponse.json({
      added: toInsert.length,
      references: allRefs ?? [],
    });
  } catch (error) {
    console.error("References search error:", error);
    return jsonError("Gagal mencari referensi", 502);
  }
});
