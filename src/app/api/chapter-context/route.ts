import { NextResponse, type NextRequest } from "next/server";
import { getRouteAuth } from "@/lib/supabase";
import { extractPreviousChapterContext } from "@/lib/project-store";
import { clampInt, isUuid, jsonError, parseJsonObject } from "@/lib/server-validation";
import type { Chapter, Project, SubChapter } from "@/lib/types";

export async function POST(request: NextRequest) {
  try {
    const { supabase, user } = await getRouteAuth(request);
    if (!user) {
      return jsonError("Sesi login tidak ditemukan", 401);
    }

    const body = await parseJsonObject(request);
    if (!body) return jsonError("Body JSON tidak valid", 400);

    const projectId = body.projectId;
    if (!isUuid(projectId)) {
      return jsonError("Project ID wajib valid", 400);
    }

    const currentChapterNumber = clampInt(body.chapterNumber, 1, 10) ?? 1;
    const blueprint = body.blueprint;

    if (blueprint && typeof blueprint === "object") {
      const { error: bpErr } = await supabase
        .from("projects")
        .update({ research_blueprint: blueprint, updated_at: new Date().toISOString() })
        .eq("id", projectId)
        .eq("user_id", user.id);
      if (bpErr && !/column .* does not exist/i.test(bpErr.message || "")) {
        console.warn("Blueprint update warning:", bpErr.message);
      }
    }

    const { data: row, error } = await supabase
      .from("projects")
      .select("*, chapters(*)")
      .eq("id", projectId)
      .eq("user_id", user.id)
      .maybeSingle();

    if (error) throw error;
    if (!row) {
      return jsonError("Proyek tidak ditemukan", 404);
    }

    const chapters: Chapter[] = (row.chapters || []).map((c: Record<string, unknown>) => ({
      id: c.id as string,
      chapter_number: c.chapter_number as number,
      title: c.title as string,
      subchapters: (c.subchapters as SubChapter[]) || [],
      content: (c.content as string) || "",
      is_locked: (c.is_locked as boolean) || false,
    }));

    const project = { ...row, chapters } as Project;
    const context = extractPreviousChapterContext(project, currentChapterNumber);

    return NextResponse.json({ context });
  } catch (error: unknown) {
    console.error("Chapter context error:", error instanceof Error ? error.message : String(error));
    return jsonError("Gagal mengambil konteks bab", 502);
  }
}