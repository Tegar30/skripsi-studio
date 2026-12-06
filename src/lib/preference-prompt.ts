import type { LayoutPreferences, WritingStylePrompts } from "./preferences";
import { parseLayoutPreferences, parseWritingStylePrompts } from "./preferences";
import type { SupabaseClient } from "@supabase/supabase-js";

const NUMBERING_LABELS: Record<LayoutPreferences["numbering_style"], string> = {
  roman_dash: "Romawi Bab + Tanda Hubung (Tabel V-1 / Gambar V-1)",
  roman_dot: "Romawi Bab + Tanda Titik (Tabel V.1 / Gambar V.1)",
  roman_plain: "Romawi Bab Tanpa Pemisah (Tabel V1 / Gambar V1)",
  arab_dash: "Angka Arab Bab + Tanda Hubung (Tabel 5-1 / Gambar 5-1)",
  arab_dot: "Angka Arab Bab + Tanda Titik (Tabel 5.1 / Gambar 5.1)",
  global: "Nomor Urut Global Tanpa Bab (Tabel 1 / Gambar 1)",
};

const CATEGORY_TITLES: Record<keyof WritingStylePrompts, string> = {
  cat1: "Sudut Pandang dan Diksi Akademik",
  cat2: "Istilah Asing dan Penulisan Angka",
  cat3: "Sitasi dan Aturan Referensi",
  cat4: "Penyajian Data, Tabel, dan Peta",
  cat5: "Kerangka dan Keselarasan Antarbab",
};

export function buildSystemInstruction(layout: LayoutPreferences, prompts: WritingStylePrompts): string {
  const lines: string[] = [
    "## Preferensi Tata Letak & Gaya",
    `Font utama: ${layout.font_body} ${layout.size_body}pt; spasi ${layout.line_spacing}`,
    `Penomoran tabel/gambar: ${layout.numbering_style}`,
    `Keterangan penomoran: ${NUMBERING_LABELS[layout.numbering_style]}`,
    `Posisi judul tabel: ${layout.table_caption_position === "above" ? "di atas" : "di bawah"} tabel; gambar: ${layout.image_caption_position === "above" ? "di atas" : "di bawah"} gambar; awalan sumber: ${layout.source_prefix}`,
    `Perataan teks: ${layout.text_align}; inden baris pertama: ${layout.first_line_indent}cm`,
    `Gaya sitasi: ${layout.citation_style}`,
  ];

  const activeKeys = (Object.keys(prompts) as (keyof WritingStylePrompts)[]).filter((k) => prompts[k].enabled);
  if (activeKeys.length > 0) {
    lines.push("", "## Instruksi Gaya Penulisan (aktif)");
    for (const key of activeKeys) {
      const item = prompts[key];
      if (!item.text.trim()) continue;
      lines.push(`### ${CATEGORY_TITLES[key]}`, item.text.trim());
    }
  }

  return lines.join("\n");
}

/**
 * Loads saved layout/prompt prefs and composes the instruction.
 * Falls back to defaults when the user has no saved preferences.
 */
export async function loadPreferenceInstruction(
  supabase: SupabaseClient,
  userId: string
): Promise<string> {
  const { data } = await supabase
    .from("user_account_settings")
    .select("layout_preferences, writing_style_prompts")
    .eq("user_id", userId)
    .maybeSingle();

  return buildSystemInstruction(
    parseLayoutPreferences(data?.layout_preferences),
    parseWritingStylePrompts(data?.writing_style_prompts)
  );
}
