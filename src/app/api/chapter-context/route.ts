import { NextResponse, type NextRequest } from "next/server";
import { getRouteAuth } from "@/lib/supabase";
import { loadProject, extractPreviousChapterContext } from "@/lib/project-store";

export async function POST(request: NextRequest) {
  try {
    const { supabase, user } = await getRouteAuth(request);
    if (!user) {
      return NextResponse.json({ error: "Sesi login tidak ditemukan" }, { status: 401 });
    }

    const body = await request.json();
    const projectId = body?.projectId;
    const currentChapterNumber = body?.chapterNumber || 1;

    if (!projectId) {
      return NextResponse.json({ error: "Project ID wajib diisi" }, { status: 400 });
    }

    const project = await loadProject(projectId);
    if (!project) {
      return NextResponse.json({ error: "Proyek tidak ditemukan" }, { status: 404 });
    }

    const context = extractPreviousChapterContext(project, currentChapterNumber);

    return NextResponse.json({ context });
  } catch (error: unknown) {
    console.error("Chapter context error:", error instanceof Error ? error.message : String(error));
    return NextResponse.json({ error: error instanceof Error ? error.message : "Gagal mengambil konteks bab" }, { status: 502 });
  }
}