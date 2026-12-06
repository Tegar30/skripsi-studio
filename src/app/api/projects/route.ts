import { NextResponse, type NextRequest } from "next/server";
import { getRouteAuth } from "@/lib/supabase";
import { isUuid } from "@/lib/server-validation";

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
      .order("updated_at", { ascending: false });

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

    const body = await request.json();
    const projectPayload = (body?.project ?? {}) as Record<string, unknown>;
    const chapters = Array.isArray(body?.chapters) ? body.chapters : [];

    const basePayload = {
      user_id: user.id,
      guideline_id: projectPayload.guideline_id ?? null,
      title: projectPayload.title,
      research_type: projectPayload.research_type,
      method: projectPayload.method,
      stage: projectPayload.stage,
      custom_outline: projectPayload.custom_outline ?? null,
      student_name: projectPayload.student_name ?? "",
      student_nim: projectPayload.student_nim ?? "",
      university_name: projectPayload.university_name ?? "",
      major: projectPayload.major ?? "",
      faculty: projectPayload.faculty ?? "",
      logo_url: projectPayload.logo_url ?? null,
      citation_style: projectPayload.citation_style ?? "APA 7th",
      initial_data_text: projectPayload.initial_data_text ?? "",
      ref_settings: projectPayload.ref_settings ?? {},
      layout_preferences: projectPayload.layout_preferences ?? null,
      writing_style_prompts: projectPayload.writing_style_prompts ?? null,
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
      await supabase.from("chapters").insert(
        chapters.slice(0, 7).map((ch: Record<string, unknown>, idx: number) => ({
          project_id: row.id,
          chapter_number: Number(ch.chapter_number) || idx + 1,
          title: String(ch.title || `BAB ${idx + 1}`),
          subchapters: Array.isArray(ch.subchapters) ? ch.subchapters : [],
          is_locked: Boolean(ch.is_locked),
        }))
      );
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

    const body = await request.json();
    const id = body?.id;
    if (!isUuid(id)) {
      return NextResponse.json({ error: "ID proyek wajib valid" }, { status: 400 });
    }

    const projectPayload = (body?.project ?? {}) as Record<string, unknown>;
    const chapters = Array.isArray(body?.chapters) ? body.chapters : [];

    const basePayload = {
      title: projectPayload.title,
      research_type: projectPayload.research_type,
      method: projectPayload.method,
      stage: projectPayload.stage,
      custom_outline: projectPayload.custom_outline ?? null,
      student_name: projectPayload.student_name ?? "",
      student_nim: projectPayload.student_nim ?? "",
      university_name: projectPayload.university_name ?? "",
      major: projectPayload.major ?? "",
      faculty: projectPayload.faculty ?? "",
      logo_url: projectPayload.logo_url ?? null,
      citation_style: projectPayload.citation_style ?? "APA 7th",
      initial_data_text: projectPayload.initial_data_text ?? "",
      ref_settings: projectPayload.ref_settings ?? {},
      layout_preferences: projectPayload.layout_preferences ?? null,
      writing_style_prompts: projectPayload.writing_style_prompts ?? null,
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

    let { error } = await supabase
      .from("projects")
      .update(extendedPayload)
      .eq("id", id)
      .eq("user_id", user.id);

    if (error && /column .* does not exist/i.test(error.message || "")) {
      ({ error } = await supabase
        .from("projects")
        .update(basePayload)
        .eq("id", id)
        .eq("user_id", user.id));
    }

    if (error) throw error;

    if (chapters.length > 0) {
      const normalized = chapters.slice(0, 7).map((ch: Record<string, unknown>, idx: number) => ({
        project_id: id,
        chapter_number: Number(ch.chapter_number) || idx + 1,
        title: String(ch.title || `BAB ${idx + 1}`),
        subchapters: Array.isArray(ch.subchapters) ? ch.subchapters : [],
        is_locked: Boolean(ch.is_locked),
      }));
      await supabase.from("chapters").upsert(normalized, { onConflict: "project_id,chapter_number" });
      const numbers = normalized.map((c: { chapter_number: number }) => c.chapter_number);
      await supabase.from("chapters").delete().eq("project_id", id).not("chapter_number", "in", `(${numbers.join(",")})`);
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

    const { error } = await supabase
      .from("projects")
      .delete()
      .eq("id", id)
      .eq("user_id", user.id);

    if (error) throw error;

    return NextResponse.json({ success: true });
  } catch (error) {
    console.error("Projects DELETE error:", error);
    return NextResponse.json({ error: "Gagal menghapus proyek" }, { status: 502 });
  }
}
