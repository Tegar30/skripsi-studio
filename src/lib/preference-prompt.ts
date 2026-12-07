import type { LayoutPreferences, WritingStylePrompts } from "./preferences";
import {
  parseLayoutPreferences,
  parseWritingStylePrompts,
} from "./preferences";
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
  cat4: "Penyajian Data, Tabel, dan Peta",
  supervisor: "Aturan Khusus Dosen Pembimbing (Prioritas Tambahan)",
};

export function buildSystemInstruction(
  layout: LayoutPreferences,
  prompts: WritingStylePrompts
): string {
  const lines: string[] = [
    "## Preferensi Tata Letak & Gaya",
    `Font utama: ${layout.font_body} ${layout.size_body}pt; spasi ${layout.line_spacing}`,
    `Penomoran tabel/gambar: ${layout.numbering_style}`,
    `Keterangan penomoran: ${NUMBERING_LABELS[layout.numbering_style]}`,
    `Posisi judul tabel: ${layout.table_caption_position === "above" ? "di atas" : "di bawah"} tabel; gambar: ${layout.image_caption_position === "above" ? "di atas" : "di bawah"} gambar; awalan sumber: ${layout.source_prefix}`,
    `Aturan wajib sumber: Setiap tabel dan gambar wajib disertai 1 baris keterangan sumber tepat di bawahnya diawali "${layout.source_prefix}" (misal "${layout.source_prefix} Olahan Peneliti" atau "${layout.source_prefix} Nama Penulis, Tahun").`,
    `Perataan teks: ${layout.text_align}; inden baris pertama: ${layout.first_line_indent}cm`,
    `Gaya sitasi: ${layout.citation_style}`,
  ];

  const orderedKeys: (keyof WritingStylePrompts)[] = [
    "cat1",
    "cat2",
    "cat4",
    "supervisor",
  ];
  const activeKeys = orderedKeys.filter(
    (k) => prompts[k]?.enabled && prompts[k]?.text.trim()
  );
  if (activeKeys.length > 0) {
    lines.push("", "## Instruksi Gaya Penulisan (aktif)");
    for (const key of activeKeys) {
      lines.push(`### ${CATEGORY_TITLES[key]}`, prompts[key].text.trim());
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
