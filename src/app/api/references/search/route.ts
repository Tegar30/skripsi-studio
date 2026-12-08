import { NextResponse } from "next/server";
import { withAuth } from "@/lib/route-auth";
import {
  cleanText,
  clampInt,
  isUuid,
  jsonError,
} from "@/lib/server-validation";
import { searchAcademicSources } from "@/lib/academic/source-search";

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

    const found = await searchAcademicSources(query, {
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
    const seenDoi = new Set<string>();
    const seenTitle = new Set<string>();
    for (const row of existingRows) {
      const meta = row.metadata ?? {};
      const doi = String(meta.doi ?? "")
        .toLowerCase()
        .trim();
      const title = String(meta.title ?? "")
        .toLowerCase()
        .replace(/[^a-z0-9]/g, "")
        .slice(0, 200);
      if (doi) seenDoi.add(doi);
      if (title) seenTitle.add(title);
    }

    const toInsert = found
      .filter((item) => {
        const doi = (item.doi ?? "").toLowerCase().trim();
        const title = item.title
          .toLowerCase()
          .replace(/[^a-z0-9]/g, "")
          .slice(0, 200);
        if (doi && seenDoi.has(doi)) return false;
        if (!doi && title && seenTitle.has(title)) return false;
        if (doi) seenDoi.add(doi);
        if (title) seenTitle.add(title);
        return true;
      })
      .map((item) => ({
        project_id: projectId,
        file_url:
          item.url ||
          (item.doi
            ? `https://doi.org/${item.doi}`
            : `search://${encodeURIComponent(item.title)}`),
        extracted_text: `${item.title}\n\n${item.snippet}`.slice(0, 100_000),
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
      }));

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
