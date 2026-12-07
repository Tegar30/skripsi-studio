import { NextResponse, type NextRequest } from "next/server";
import { getRouteAuth } from "@/lib/supabase";
import { assertSafeExternalUrl, isUuid, jsonError, parseJsonObject } from "@/lib/server-validation";

const VALID_STAGES = new Set(["pra_proposal", "proposal", "full"]);

function sanitizeStage(value: unknown): string {
  return typeof value === "string" && VALID_STAGES.has(value) ? value : "proposal";
}

function sanitizeLogoUrl(value: unknown): string | null {
  if (typeof value !== "string" || !value.trim()) return null;
  const trimmed = value.trim();
  if (/^data:image\/(?:png|jpeg|jpg|webp);base64,/i.test(trimmed)) return trimmed;
  try {
    return assertSafeExternalUrl(trimmed).toString();
  } catch {
    return null;
  }
}

export async function GET(request: NextRequest) {
  try {
    const { supabase, user } = await getRouteAuth(request);
    if (!user) {
      return NextResponse.json({ error: "Sesi login tidak ditemukan" }, { status: 401 });
    }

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
    return NextResponse.json({ error: "Gagal memuat daftar proyek" }, { status: 502 });
  }
}

export async function POST(request: NextRequest) {
  try {
    const { supabase, user } = await getRouteAuth(request);
    if (!user) {
      return NextResponse.json({ error: "Sesi login tidak ditemukan" }, { status: 401 });
    }

    const body = await parseJsonObject(request);
    if (!body) return jsonError("Body JSON tidak valid", 400);

    const projectPayload = (body.project && typeof body.project === "object" ? body.project : {}) as Record<string, unknown>;
    const chapters = Array.isArray(body.chapters) ? body.chapters : [];
    const guidelineId = typeof projectPayload.guideline_id === "string" && isUuid(projectPayload.guideline_id)
      ? projectPayload.guideline_id
      : null;
    const stage = sanitizeStage(projectPayload.stage);

    const basePayload = {
      user_id: user.id,
      guideline_id: guidelineId,
      title: projectPayload.title,
      research_type: projectPayload.research_type,
      method: projectPayload.method,
      stage,
      custom_outline: projectPayload.custom_outline ?? null,
      student_name: projectPayload.student_name ?? "",
      student_nim: projectPayload.student_nim ?? "",
      university_name: projectPayload.university_name ?? "",
      major: projectPayload.major ?? "",
      faculty: projectPayload.faculty ?? "",
      logo_url: sanitizeLogoUrl(projectPayload.logo_url),
      citation_style: projectPayload.citation_style ?? "APA 7th",
      initial_data_text: projectPayload.initial_data_text ?? "",
      ref_settings: projectPayload.ref_settings ?? {},
      layout_preferences: projectPayload.layout_preferences ?? {},
      writing_style_prompts: projectPayload.writing_style_prompts ?? {},
      updated_at: new Date().toISOString(),
    };

    const extendedPayload = {
      ...basePayload,
      tahap_pengerjaan: projectPayload.tahap_pengerjaan ?? projectPayload.stage,
      data_awal: projectPayload.data_awal ?? projectPayload.initial_data_text ?? "",
      sumber_referensi: projectPayload.sumber_referensi ?? ["Umum"],
      pedoman_snapshot: projectPayload.pedoman_snapshot ?? null,
      research_blueprint: projectPayload.research_blueprint ?? null,
    };

    let { data: row, error } = await supabase
      .from("projects")
      .insert(extendedPayload)
      .select("id")
      .single();

    if (error && /column .* does not exist/i.test(error.message || "")) {
      ({ data: row, error } = await supabase
        .from("projects")
        .insert(basePayload)
        .select("id")
        .single());
    }

    if (error || !row) throw error || new Error("Gagal membuat proyek");

    if (chapters.length > 0) {
      const { error: chError } = await supabase.from("chapters").insert(
        chapters.slice(0, 10).map((ch: Record<string, unknown>, idx: number) => ({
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
    return NextResponse.json({ error: "Gagal menyimpan proyek" }, { status: 502 });
  }
}

export async function PUT(request: NextRequest) {
  try {
    const { supabase, user } = await getRouteAuth(request);
    if (!user) {
      return NextResponse.json({ error: "Sesi login tidak ditemukan" }, { status: 401 });
    }

    const body = await parseJsonObject(request);
    if (!body) return jsonError("Body JSON tidak valid", 400);
    const id = body.id;
    if (!isUuid(id)) {
      return NextResponse.json({ error: "ID proyek wajib valid" }, { status: 400 });
    }

    const projectPayload = (body.project && typeof body.project === "object" ? body.project : {}) as Record<string, unknown>;
    const hasChaptersField = Array.isArray(body.chapters);
    const chapters = hasChaptersField ? (body.chapters as Record<string, unknown>[]) : [];
    const stage = sanitizeStage(projectPayload.stage);

    const basePayload = {
      title: projectPayload.title,
      research_type: projectPayload.research_type,
      method: projectPayload.method,
      stage,
      custom_outline: projectPayload.custom_outline ?? null,
      student_name: projectPayload.student_name ?? "",
      student_nim: projectPayload.student_nim ?? "",
      university_name: projectPayload.university_name ?? "",
      major: projectPayload.major ?? "",
      faculty: projectPayload.faculty ?? "",
      logo_url: sanitizeLogoUrl(projectPayload.logo_url),
      citation_style: projectPayload.citation_style ?? "APA 7th",
      initial_data_text: projectPayload.initial_data_text ?? "",
      ref_settings: projectPayload.ref_settings ?? {},
      layout_preferences: projectPayload.layout_preferences ?? {},
      writing_style_prompts: projectPayload.writing_style_prompts ?? {},
      updated_at: new Date().toISOString(),
    };

    const extendedPayload = {
      ...basePayload,
      tahap_pengerjaan: projectPayload.tahap_pengerjaan ?? stage,
      data_awal: projectPayload.data_awal ?? projectPayload.initial_data_text ?? "",
      sumber_referensi: projectPayload.sumber_referensi ?? ["Umum"],
      pedoman_snapshot: projectPayload.pedoman_snapshot ?? null,
      research_blueprint: projectPayload.research_blueprint ?? null,
    };

    let { data: updatedRow, error } = await supabase
      .from("projects")
      .update(extendedPayload)
      .eq("id", id)
      .eq("user_id", user.id)
      .select("id")
      .maybeSingle();

    if (error && /column .* does not exist/i.test(error.message || "")) {
      ({ data: updatedRow, error } = await supabase
        .from("projects")
        .update(basePayload)
        .eq("id", id)
        .eq("user_id", user.id)
        .select("id")
        .maybeSingle());
    }

    if (error) throw error;
    if (!updatedRow) return jsonError("Proyek tidak ditemukan", 404);

    if (hasChaptersField) {
      if (chapters.length > 0) {
        const normalized = chapters.slice(0, 10).map((ch, idx) => ({
          project_id: id,
          chapter_number: Number(ch.chapter_number) || idx + 1,
          title: String(ch.title || `BAB ${idx + 1}`),
          subchapters: Array.isArray(ch.subchapters) ? ch.subchapters : [],
          is_locked: Boolean(ch.is_locked),
        }));
        const { error: upsertErr } = await supabase
          .from("chapters")
          .upsert(normalized, { onConflict: "project_id,chapter_number" });
        if (upsertErr) throw upsertErr;

        const numbers = normalized.map((c) => c.chapter_number);
        const { error: delErr } = await supabase
          .from("chapters")
          .delete()
          .eq("project_id", id)
          .not("chapter_number", "in", `(${numbers.join(",")})`);
        if (delErr) throw delErr;
      } else {
        const { error: delErr } = await supabase
          .from("chapters")
          .delete()
          .eq("project_id", id);
        if (delErr) throw delErr;
      }
    }

    return NextResponse.json({ id, success: true });
  } catch (error) {
    console.error("Projects PUT error:", error);
    return NextResponse.json({ error: "Gagal memperbarui proyek" }, { status: 502 });
  }
}

export async function DELETE(request: NextRequest) {
  try {
    const { supabase, user } = await getRouteAuth(request);
    if (!user) {
      return NextResponse.json({ error: "Sesi login tidak ditemukan" }, { status: 401 });
    }

    const id = request.nextUrl.searchParams.get("id");
    if (!isUuid(id)) {
      return NextResponse.json({ error: "ID proyek wajib valid" }, { status: 400 });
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
    return NextResponse.json({ error: "Gagal menghapus proyek" }, { status: 502 });
  }
}
