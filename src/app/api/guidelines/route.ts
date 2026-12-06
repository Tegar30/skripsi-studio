import { NextResponse, type NextRequest } from "next/server";
import { getRouteAuth } from "@/lib/supabase";

export async function GET(request: NextRequest) {
  try {
    const { supabase, user } = await getRouteAuth(request);
    if (!user) {
      return NextResponse.json({ error: "Sesi login tidak ditemukan" }, { status: 401 });
    }

    const { data, error } = await supabase
      .from("writing_guidelines")
      .select("id, campus_name, is_public_template, created_at")
      .order("created_at", { ascending: false });

    if (error) throw error;
    return NextResponse.json({ guidelines: data ?? [] });
  } catch (error) {
    console.error("Guidelines GET error:", error);
    return NextResponse.json({ error: "Gagal memuat pedoman" }, { status: 502 });
  }
}

export async function POST(request: NextRequest) {
  try {
    const { supabase, user } = await getRouteAuth(request);
    if (!user) {
      return NextResponse.json({ error: "Sesi login tidak ditemukan" }, { status: 401 });
    }

    const body = (await request.json()) as { extractedText?: string; filename?: string };
    const { extractedText, filename } = body;

    if (!extractedText) {
      return NextResponse.json({ error: "Teks kosong" }, { status: 400 });
    }

    // Guess metadata from extracted text
    const lines = extractedText.split(/\r?\n/).map((t: string) => t.trim()).filter(Boolean);
    const baseName = (filename || "pedoman").replace(/\.[^.]+$/, "").replace(/[_-]+/g, " ").trim();

    const title = lines.find(
      (line) => line.length >= 20 && line.length <= 300 && !/^(abstrak|kata kunci|doi|keywords|issn|isbn|vol\.?|no\.?)\b/i.test(line)
    ) || baseName;

    const yearMatch = extractedText.match(/\b(19|20)\d{2}\b/);
    const year = yearMatch ? Number(yearMatch[0]) : null;

    // Simple source type detection
    const lower = extractedText.toLowerCase();
    let sourceType = "web";
    if (/undang-undang|peraturan (pemerintah|menteri|daerah)|keputusan menteri/.test(lower)) sourceType = "regulation";
    else if (/doi\.org|jurnal|journal/.test(lower)) sourceType = "journal";
    else if (/isbn|penerbit|publisher|edisi|edition/.test(lower)) sourceType = "book";

    const { data, error } = await supabase
      .from("writing_guidelines")
      .insert({
        id: crypto.randomUUID(),
        user_id: user.id,
        campus_name: title || "Pedoman Baru",
        is_public_template: false,
        typography: { font_family: "Times New Roman", body_size: 12 },
        page_setup: { paper_size: "A4", margin_top: 4, margin_bottom: 3, margin_left: 4, margin_right: 3, first_line_indent: 1.25 },
        numbering_rules: {},
        chapter_templates: {},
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
    return NextResponse.json({ error: "Gagal menyimpan pedoman" }, { status: 502 });
  }
}
