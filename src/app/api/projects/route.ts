import { NextResponse } from "next/server";
import { withAuth } from "@/lib/route-auth";
import { isUuid, jsonError, parseJsonObject } from "@/lib/server-validation";
import {
  buildProjectInsertPayload,
  buildProjectUpdatePayload,
} from "@/lib/project-payload";
import { createSupabaseProjectRepository } from "@/lib/project-repository";

export const GET = withAuth(async (_request, { supabase, user }) => {
  try {
    const { data, error } = await supabase
      .from("projects")
      .select("id,title,method,stage,updated_at")
      .eq("user_id", user.id)
      .order("updated_at", { ascending: false })
      .limit(100);

    if (error) throw error;

    return NextResponse.json({ projects: data || [] });
  } catch (error) {
    console.error("Projects GET error:", error);
    return NextResponse.json(
      { error: "Gagal memuat daftar proyek" },
      { status: 502 }
    );
  }
});

export const POST = withAuth(async (request, { supabase, user }) => {
  try {
    const body = await parseJsonObject(request);
    if (!body) return jsonError("Body JSON tidak valid", 400);

    const projectPayload = (
      body.project && typeof body.project === "object" ? body.project : {}
    ) as Record<string, unknown>;
    const chapters = Array.isArray(body.chapters) ? body.chapters : [];
    const basePayload = buildProjectInsertPayload(user.id, projectPayload);

    const { data: row, error } = await supabase
      .from("projects")
      .insert(basePayload)
      .select("id")
      .single();

    if (error || !row) throw error || new Error("Gagal membuat proyek");

    if (chapters.length > 0) {
      const { error: chError } = await supabase.from("chapters").insert(
        chapters
          .slice(0, 10)
          .map((ch: Record<string, unknown>, idx: number) => ({
            project_id: row.id,
            chapter_number: Number(ch.chapter_number) || idx + 1,
            title: String(ch.title || `BAB ${idx + 1}`),
            subchapters: Array.isArray(ch.subchapters) ? ch.subchapters : [],
            is_locked: Boolean(ch.is_locked),
          }))
      );
      if (chError) throw chError;
    }

    return NextResponse.json({ id: row.id }, { status: 201 });
  } catch (error) {
    console.error("Projects POST error:", error);
    return NextResponse.json(
      { error: "Gagal menyimpan proyek" },
      { status: 502 }
    );
  }
});

export const PUT = withAuth(async (request, { supabase, user }) => {
  try {
    const body = await parseJsonObject(request);
    if (!body) return jsonError("Body JSON tidak valid", 400);
    const id = body.id;
    if (!isUuid(id)) {
      return NextResponse.json(
        { error: "ID proyek wajib valid" },
        { status: 400 }
      );
    }

    const projectPayload = (
      body.project && typeof body.project === "object" ? body.project : {}
    ) as Record<string, unknown>;
    const hasChaptersField = Array.isArray(body.chapters);
    const chapters = hasChaptersField
      ? (body.chapters as Record<string, unknown>[])
      : [];
    const basePayload = buildProjectUpdatePayload(projectPayload);

    const { data: updatedRow, error } = await supabase
      .from("projects")
      .update(basePayload)
      .eq("id", id)
      .eq("user_id", user.id)
      .select("id")
      .maybeSingle();

    if (error) throw error;
    if (!updatedRow) return jsonError("Proyek tidak ditemukan", 404);

    if (hasChaptersField) {
      const normalized = chapters.slice(0, 10).map((ch, idx) => ({
        chapter_number: Number(ch.chapter_number) || idx + 1,
        title: String(ch.title || `BAB ${idx + 1}`),
        subchapters: Array.isArray(ch.subchapters) ? ch.subchapters : [],
        is_locked: Boolean(ch.is_locked),
      }));
      await createSupabaseProjectRepository(supabase).saveChapters(
        id,
        normalized
      );
    }

    return NextResponse.json({ id, success: true });
  } catch (error) {
    console.error("Projects PUT error:", error);
    return NextResponse.json(
      { error: "Gagal memperbarui proyek" },
      { status: 502 }
    );
  }
});

export const DELETE = withAuth(async (request, { supabase, user }) => {
  try {
    const id = request.nextUrl.searchParams.get("id");
    if (!isUuid(id)) {
      return NextResponse.json(
        { error: "ID proyek wajib valid" },
        { status: 400 }
      );
    }

    const { data: deleted, error } = await supabase
      .from("projects")
      .delete()
      .eq("id", id)
      .eq("user_id", user.id)
      .select("id")
      .maybeSingle();

    if (error) throw error;
    if (!deleted) return jsonError("Proyek tidak ditemukan", 404);

    return NextResponse.json({ success: true });
  } catch (error) {
    console.error("Projects DELETE error:", error);
    return NextResponse.json(
      { error: "Gagal menghapus proyek" },
      { status: 502 }
    );
  }
});
