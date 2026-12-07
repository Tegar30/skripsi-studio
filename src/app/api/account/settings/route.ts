import { NextResponse, type NextRequest } from "next/server";
import { getRouteAuth } from "@/lib/supabase";
import { cleanText, jsonError, parseJsonObject } from "@/lib/server-validation";
import type { AccountSettings } from "@/lib/account";
import { parseAccountSettings } from "@/lib/account";

export async function GET(request: NextRequest) {
  try {
    const { supabase, user } = await getRouteAuth(request);
    if (!user) {
      return NextResponse.json({ error: "Sesi login tidak ditemukan" }, { status: 401 });
    }

    const { data } = await supabase
      .from("user_account_settings")
      .select("full_name, nim, university_name, faculty, major, citation_style, layout_preferences, writing_style_prompts")
      .eq("user_id", user.id)
      .maybeSingle();

    const settings: AccountSettings = parseAccountSettings(data);

    return NextResponse.json({ settings });
  } catch (error) {
    console.error("Account settings GET error:", error);
    return NextResponse.json({ error: "Gagal memuat pengaturan akun" }, { status: 502 });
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

    if (
      (body.layout_preferences !== undefined && JSON.stringify(body.layout_preferences).length > 64_000) ||
      (body.writing_style_prompts !== undefined && JSON.stringify(body.writing_style_prompts).length > 64_000)
    ) {
      return jsonError("Ukuran preferensi melebihi batas (64 KB)", 400);
    }

    // Load existing to allow partial updates (e.g. only citation_style)
    const { data: existing } = await supabase
      .from("user_account_settings")
      .select("full_name, nim, university_name, faculty, major, citation_style, layout_preferences, writing_style_prompts")
      .eq("user_id", user.id)
      .maybeSingle();
    const current = parseAccountSettings(existing);

    const next: AccountSettings = {
      full_name: body.full_name !== undefined ? cleanText(body.full_name, 200) : current.full_name,
      nim: body.nim !== undefined ? cleanText(body.nim, 50) : current.nim,
      university_name: body.university_name !== undefined ? cleanText(body.university_name, 200) : current.university_name,
      faculty: body.faculty !== undefined ? cleanText(body.faculty, 200) : current.faculty,
      major: body.major !== undefined ? cleanText(body.major, 200) : current.major,
      citation_style: body.citation_style !== undefined ? cleanText(body.citation_style, 50) : current.citation_style,
      layout_preferences: body.layout_preferences !== undefined ? body.layout_preferences : current.layout_preferences,
      writing_style_prompts: body.writing_style_prompts !== undefined ? body.writing_style_prompts : current.writing_style_prompts,
    };

    const { error } = await supabase
      .from("user_account_settings")
      .upsert(
        {
          user_id: user.id,
          ...next,
          updated_at: new Date().toISOString(),
        },
        { onConflict: "user_id" }
      );

    if (error) throw error;

    return NextResponse.json({ success: true, settings: next });
  } catch (error) {
    console.error("Account settings PUT error:", error);
    return NextResponse.json({ error: "Gagal menyimpan pengaturan akun" }, { status: 502 });
  }
}