import { NextResponse } from "next/server";
import { withAuth } from "@/lib/route-auth";
import {
  cleanText,
  isUuid,
  jsonError,
  parseJsonObject,
} from "@/lib/server-validation";

export const GET = withAuth(async (_request, { supabase }) => {
  try {
    const { data, error } = await supabase
      .from("writing_guidelines")
      .select(
        "id, user_id, campus_name, is_public_template, typography, page_setup, numbering_rules, chapter_templates, metadata, created_at"
      )
      .order("created_at", { ascending: false })
      .limit(100);

    if (error) throw error;
    return NextResponse.json({ guidelines: data ?? [] });
  } catch (error) {
    console.error("Guidelines GET error:", error);
    return jsonError("Gagal memuat pedoman", 502);
  }
});

export const POST = withAuth(async (request, { supabase, user }) => {
  try {
    const body = await parseJsonObject(request);
    if (!body) return jsonError("Body JSON tidak valid", 400);
    const extractedText = cleanText(
      body.extractedTextValue ?? body.extractedText,
      1_500_000
    );
    const filename =
      typeof body.filename === "string" ? body.filename : undefined;

    if (!extractedText) {
      return jsonError("Teks kosong", 400);
    }

    // Guess metadata from extracted text
    const lines = extractedText
      .split(/\r?\n/)
      .map((t: string) => t.trim())
      .filter(Boolean);
    const baseName = (filename || "pedoman")
      .replace(/\.[^.]+$/, "")
      .replace(/[_-]+/g, " ")
      .trim();

    const title =
      cleanText(body.campusName, 300) ||
      lines.find(
        (line) =>
          line.length >= 20 &&
          line.length <= 300 &&
          !/^(abstrak|kata kunci|doi|keywords|issn|isbn|vol\.?|no\.?)\b/i.test(
            line
          )
      ) ||
      baseName;

    const yearMatch = extractedText.match(/\b(19|20)\d{2}\b/);
    const year = yearMatch ? Number(yearMatch[0]) : null;

    // Simple source type detection
    const lower = extractedText.toLowerCase();
    let sourceType = "web";
    if (
      /undang-undang|peraturan (pemerintah|menteri|daerah)|keputusan menteri/.test(
        lower
      )
    )
      sourceType = "regulation";
    else if (/doi\.org|jurnal|journal/.test(lower)) sourceType = "journal";
    else if (/isbn|penerbit|publisher|edisi|edition/.test(lower))
      sourceType = "book";

    const { data, error } = await supabase
      .from("writing_guidelines")
      .insert({
        id: crypto.randomUUID(),
        user_id: user.id,
        campus_name: title || "Pedoman Baru",
        is_public_template: false,
        typography: { font_family: "Times New Roman", body_size: 12 },
        page_setup: {
          paper_size: "A4",
          margin_top: 4,
          margin_bottom: 3,
          margin_left: 4,
          margin_right: 3,
          first_line_indent: 1.25,
        },
        numbering_rules: {},
        chapter_templates: {},
        extracted_text: extractedText,
        metadata: {
          title,
          year,
          sourceType,
          extractedTextLength: extractedText.length,
        },
      })
      .select("id, campus_name, is_public_template, created_at")
      .single();

    if (error) throw error;
    return NextResponse.json({ guideline: data }, { status: 201 });
  } catch (error) {
    console.error("Guidelines POST error:", error);
    return jsonError("Gagal menyimpan pedoman", 502);
  }
});

export const PATCH = withAuth(async (request, { supabase, user }) => {
  try {
    const body = await parseJsonObject(request);
    if (!body) return jsonError("Body JSON tidak valid", 400);
    const id = cleanText(body.id, 100);
    if (!isUuid(id)) return jsonError("id pedoman tidak valid", 400);

    const patch: Record<string, unknown> = {};
    if (typeof body.campusName === "string") {
      const name = cleanText(body.campusName, 300);
      if (name) patch.campus_name = name;
    }

    const typography: Record<string, unknown> = {};
    if (typeof body.font === "string" && cleanText(body.font, 100))
      typography.font_family = cleanText(body.font, 100);
    if (typeof body.fontSize === "number" && Number.isFinite(body.fontSize))
      typography.body_size = Math.round(body.fontSize);
    if (
      typeof body.lineSpacing === "number" &&
      Number.isFinite(body.lineSpacing)
    )
      typography.line_spacing = body.lineSpacing;

    const pageSetup: Record<string, unknown> = {};
    for (const key of [
      "marginTop",
      "marginBottom",
      "marginLeft",
      "marginRight",
    ] as const) {
      const value = body[key];
      if (
        typeof value === "number" &&
        Number.isFinite(value) &&
        value >= 0 &&
        value <= 10
      ) {
        const snake = key.replace(/[A-Z]/g, (m) => `_${m.toLowerCase()}`);
        pageSetup[snake] = value;
      }
    }

    const { data: current, error: fetchError } = await supabase
      .from("writing_guidelines")
      .select("typography,page_setup,chapter_templates,metadata")
      .eq("id", id)
      .eq("user_id", user.id)
      .maybeSingle();
    if (fetchError) throw fetchError;
    if (!current) return jsonError("Pedoman tidak ditemukan", 404);

    if (Object.keys(typography).length > 0) {
      patch.typography = {
        ...(current.typography as Record<string, unknown>),
        ...typography,
      };
    }
    if (Object.keys(pageSetup).length > 0) {
      patch.page_setup = {
        ...(current.page_setup as Record<string, unknown>),
        ...pageSetup,
      };
    }
    if (typeof body.structureNotes === "string") {
      const metadata = {
        ...((current.metadata as Record<string, unknown>) ?? {}),
        structureNotes: cleanText(body.structureNotes, 3000),
      };
      patch.metadata = metadata;
    }

    if (Object.keys(patch).length === 0)
      return jsonError("Tidak ada perubahan", 400);

    const { data, error } = await supabase
      .from("writing_guidelines")
      .update(patch)
      .eq("id", id)
      .eq("user_id", user.id)
      .select(
        "id, campus_name, is_public_template, typography, page_setup, metadata"
      )
      .single();
    if (error) throw error;

    return NextResponse.json({ guideline: data });
  } catch (error) {
    console.error("Guidelines PATCH error:", error);
    return jsonError("Gagal memperbarui pedoman", 502);
  }
});

export const DELETE = withAuth(async (request, { supabase, user }) => {
  try {
    const id = request.nextUrl.searchParams.get("id");
    if (!isUuid(id)) return jsonError("id pedoman tidak valid", 400);

    const { data, error } = await supabase
      .from("writing_guidelines")
      .delete()
      .eq("id", id)
      .eq("user_id", user.id)
      .select("id")
      .maybeSingle();
    if (error) throw error;
    if (!data) return jsonError("Pedoman tidak ditemukan", 404);

    return NextResponse.json({ deleted: data.id });
  } catch (error) {
    console.error("Guidelines DELETE error:", error);
    return jsonError("Gagal menghapus pedoman", 502);
  }
});
