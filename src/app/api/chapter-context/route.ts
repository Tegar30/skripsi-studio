import { NextResponse } from "next/server";
import { withAuth } from "@/lib/route-auth";
import { extractPreviousChapterContext } from "@/lib/project-store";
import { createSupabaseProjectRepository } from "@/lib/project-repository";
import {
  clampInt,
  isUuid,
  jsonError,
  parseJsonObject,
} from "@/lib/server-validation";

export const POST = withAuth(async (request, { supabase, user }) => {
  try {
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
        .update({
          research_blueprint: blueprint,
          updated_at: new Date().toISOString(),
        })
        .eq("id", projectId)
        .eq("user_id", user.id);
      if (bpErr && !/column .* does not exist/i.test(bpErr.message || "")) {
        console.warn("Blueprint update warning:", bpErr.message);
      }
    }

    const project = await createSupabaseProjectRepository(supabase).get(
      projectId,
      {
        userId: user.id,
      }
    );
    if (!project) {
      return jsonError("Proyek tidak ditemukan", 404);
    }

    const context = extractPreviousChapterContext(
      project,
      currentChapterNumber
    );

    return NextResponse.json({ context });
  } catch (error: unknown) {
    console.error(
      "Chapter context error:",
      error instanceof Error ? error.message : String(error)
    );
    return jsonError("Gagal mengambil konteks bab", 502);
  }
});
