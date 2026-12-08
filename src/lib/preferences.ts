export const FONT_SIZE_OPTIONS = [
  8, 9, 10, 11, 12, 13, 14, 16, 18, 20,
] as const;

export const FONT_BODY_OPTIONS = [
  "Times New Roman",
  "Arial",
  "Calibri",
  "Cambria",
  "Garamond",
  "Georgia",
  "Book Antiqua",
  "Palatino Linotype",
] as const;

export type NumberingStyle =
  | "roman_dash" // Tabel V-1 / Gambar V-1
  | "roman_dot" // Tabel V.1 / Gambar V.1
  | "roman_plain" // Tabel V1 / Gambar V1
  | "arab_dash" // Tabel 5-1 / Gambar 5-1
  | "arab_dot" // Tabel 5.1 / Gambar 5.1
  | "global"; // Tabel 1 / Gambar 1

export type TableCaptionPosition = "above" | "below";
export type ImageCaptionPosition = "below" | "above";
export type SourcePrefix = "Sumber:" | "Source:";

export type PaperSize = "A4" | "F4 / Folio" | "Letter";
export type MarginPreset = "standard" | "equal_3cm" | "apa" | "custom";

export type FrontMatterPageStart = "lower_roman" | "hidden";
export type BodyPageStart =
  "continuous_decimal" | "chapter_roman_arabic" | "chapter_arabic_arabic";
export type PageNumberPosition =
  "bottom_center_top_right" | "bottom_center_all" | "bottom_right_all";

export type TextAlignment = "justify" | "left";

export interface LayoutPreferences {
  // Tipografi
  font_body: string;
  font_code: string;
  size_cover_title: number;
  size_chapter_title: number;
  size_subchapter: number;
  size_body: number;
  size_table: number;
  size_caption: number;

  // Penomoran & Judul
  numbering_style: NumberingStyle;
  table_caption_position: TableCaptionPosition;
  image_caption_position: ImageCaptionPosition;
  source_prefix: SourcePrefix;

  // Kertas & Margin
  paper_size: PaperSize;
  margin_preset: MarginPreset;
  margin_top: number;
  margin_bottom: number;
  margin_left: number;
  margin_right: number;

  // Nomor Halaman
  front_matter_page_start: FrontMatterPageStart;
  body_page_start: BodyPageStart;
  page_number_position: PageNumberPosition;

  // Spasi & Lekukan
  line_spacing: number;
  abstract_bibliography_spacing: number;
  space_after_paragraph: number;
  space_heading_table: number;
  text_align: TextAlignment;
  first_line_indent: number;
  hanging_indent_bibliography: number;

  // Hierarki & Sitasi
  chapter_number_format: "roman" | "arab";
  max_subchapter_depth: number;
  citation_style: string;
}

export interface WritingStylePromptItem {
  enabled: boolean;
  text: string;
}

export interface WritingStylePrompts {
  cat1: WritingStylePromptItem; // Sudut Pandang & Diksi Akademik
  cat2: WritingStylePromptItem; // Istilah Asing & Penulisan Angka
  cat4: WritingStylePromptItem; // Penyajian Data, Tabel, dan Peta
  supervisor: WritingStylePromptItem; // Aturan Khusus Dosen Pembimbing
}

export const DEFAULT_LAYOUT: LayoutPreferences = {
  font_body: "Times New Roman",
  font_code: "Courier New",
  size_cover_title: 14,
  size_chapter_title: 12,
  size_subchapter: 12,
  size_body: 12,
  size_table: 10,
  size_caption: 10,

  numbering_style: "roman_plain",
  table_caption_position: "above",
  image_caption_position: "below",
  source_prefix: "Sumber:",

  paper_size: "A4",
  margin_preset: "standard",
  margin_top: 4,
  margin_bottom: 3,
  margin_left: 4,
  margin_right: 3,

  front_matter_page_start: "lower_roman",
  body_page_start: "continuous_decimal",
  page_number_position: "bottom_center_top_right",

  line_spacing: 1.5,
  abstract_bibliography_spacing: 1.0,
  space_after_paragraph: 0,
  space_heading_table: 12,
  text_align: "justify",
  first_line_indent: 1.25,
  hanging_indent_bibliography: 1.25,

  chapter_number_format: "roman",
  max_subchapter_depth: 4,
  citation_style: "APA 7th",
};

export const DEFAULT_PROMPTS: WritingStylePrompts = {
  cat1: {
    enabled: true,
    text: "Tulis naskah memakai sudut pandang orang ketiga yang objektif tanpa kata ganti saya, aku, atau kami. Gunakan kalimat lugas, pendek, dan langsung, serta sesuaikan bentuk aktif atau pasif jika pedoman kampus mewajibkannya. Hindari tanda pisah panjang, konstruksi antitesis bukan hanya X tetapi juga Y, dan kata pembuka klise.",
  },
  cat2: {
    enabled: true,
    text: "Cetak miring istilah bahasa Inggris yang belum diserap ke bahasa Indonesia, tetapi biarkan nama metode atau indeks utama tetap tegak. Gunakan titik sebagai pemisah ribuan dan koma sebagai pemisah desimal di narasi maupun tabel.",
  },
  cat4: {
    enabled: true,
    text: "Awali setiap tabel atau gambar dengan paragraf pengantar yang menyebut nomor objeknya, lalu ikuti dengan uraian nilai tertinggi, terendah, persentase dominan, dan perbandingan antarperiode. Tandai bagian yang membutuhkan data lapangan jika data mentah belum diisi.",
  },
  supervisor: {
    enabled: false,
    text: "",
  },
};

export function parseLayoutPreferences(value: unknown): LayoutPreferences {
  const raw = (value && typeof value === "object" ? value : {}) as Record<
    string,
    unknown
  >;
  const getStr = <T extends string>(k: string, valid: T[], fallback: T): T => {
    const v = raw[k];
    return typeof v === "string" && valid.includes(v as T)
      ? (v as T)
      : fallback;
  };
  const getNum = (
    k: string,
    min: number,
    max: number,
    fallback: number
  ): number => {
    const v = raw[k];
    if (typeof v === "number" && Number.isFinite(v) && v >= min && v <= max)
      return v;
    return fallback;
  };

  return {
    font_body: getStr(
      "font_body",
      [
        "Times New Roman",
        "Arial",
        "Calibri",
        "Cambria",
        "Garamond",
        "Georgia",
        "Book Antiqua",
        "Palatino Linotype",
      ],
      DEFAULT_LAYOUT.font_body
    ),
    font_code: getStr(
      "font_code",
      ["Courier New", "Consolas", "JetBrains Mono"],
      DEFAULT_LAYOUT.font_code
    ),
    size_cover_title: getNum(
      "size_cover_title",
      6,
      48,
      DEFAULT_LAYOUT.size_cover_title
    ),
    size_chapter_title: getNum(
      "size_chapter_title",
      6,
      48,
      DEFAULT_LAYOUT.size_chapter_title
    ),
    size_subchapter: getNum(
      "size_subchapter",
      6,
      48,
      DEFAULT_LAYOUT.size_subchapter
    ),
    size_body: getNum("size_body", 6, 48, DEFAULT_LAYOUT.size_body),
    size_table: getNum("size_table", 6, 48, DEFAULT_LAYOUT.size_table),
    size_caption: getNum("size_caption", 6, 48, DEFAULT_LAYOUT.size_caption),

    numbering_style: getStr(
      "numbering_style",
      [
        "roman_dash",
        "roman_dot",
        "roman_plain",
        "arab_dash",
        "arab_dot",
        "global",
      ],
      DEFAULT_LAYOUT.numbering_style
    ),
    table_caption_position: getStr(
      "table_caption_position",
      ["above", "below"],
      DEFAULT_LAYOUT.table_caption_position
    ),
    image_caption_position: getStr(
      "image_caption_position",
      ["below", "above"],
      DEFAULT_LAYOUT.image_caption_position
    ),
    source_prefix: getStr(
      "source_prefix",
      ["Sumber:", "Source:"],
      DEFAULT_LAYOUT.source_prefix
    ),

    paper_size: getStr(
      "paper_size",
      ["A4", "F4 / Folio", "Letter"],
      DEFAULT_LAYOUT.paper_size
    ),
    margin_preset: getStr(
      "margin_preset",
      ["standard", "equal_3cm", "apa", "custom"],
      DEFAULT_LAYOUT.margin_preset
    ),
    margin_top: getNum("margin_top", 1, 10, DEFAULT_LAYOUT.margin_top),
    margin_bottom: getNum("margin_bottom", 1, 10, DEFAULT_LAYOUT.margin_bottom),
    margin_left: getNum("margin_left", 1, 10, DEFAULT_LAYOUT.margin_left),
    margin_right: getNum("margin_right", 1, 10, DEFAULT_LAYOUT.margin_right),

    front_matter_page_start: getStr(
      "front_matter_page_start",
      ["lower_roman", "hidden"],
      DEFAULT_LAYOUT.front_matter_page_start
    ),
    body_page_start: getStr(
      "body_page_start",
      ["continuous_decimal", "chapter_roman_arabic", "chapter_arabic_arabic"],
      DEFAULT_LAYOUT.body_page_start
    ),
    page_number_position: getStr(
      "page_number_position",
      ["bottom_center_top_right", "bottom_center_all", "bottom_right_all"],
      DEFAULT_LAYOUT.page_number_position
    ),

    line_spacing: getNum("line_spacing", 1.0, 3.0, DEFAULT_LAYOUT.line_spacing),
    abstract_bibliography_spacing: getNum(
      "abstract_bibliography_spacing",
      1.0,
      2.0,
      DEFAULT_LAYOUT.abstract_bibliography_spacing
    ),
    space_after_paragraph: getNum(
      "space_after_paragraph",
      0,
      36,
      DEFAULT_LAYOUT.space_after_paragraph
    ),
    space_heading_table: getNum(
      "space_heading_table",
      0,
      36,
      DEFAULT_LAYOUT.space_heading_table
    ),
    text_align: getStr(
      "text_align",
      ["justify", "left"],
      DEFAULT_LAYOUT.text_align
    ),
    first_line_indent: getNum(
      "first_line_indent",
      0,
      5,
      DEFAULT_LAYOUT.first_line_indent
    ),
    hanging_indent_bibliography: getNum(
      "hanging_indent_bibliography",
      0,
      5,
      DEFAULT_LAYOUT.hanging_indent_bibliography
    ),

    chapter_number_format: getStr(
      "chapter_number_format",
      ["roman", "arab"],
      DEFAULT_LAYOUT.chapter_number_format
    ),
    max_subchapter_depth: getNum(
      "max_subchapter_depth",
      2,
      4,
      DEFAULT_LAYOUT.max_subchapter_depth
    ),
    citation_style:
      typeof raw.citation_style === "string" && raw.citation_style.trim()
        ? raw.citation_style.trim()
        : DEFAULT_LAYOUT.citation_style,
  };
}

export function parseWritingStylePrompts(value: unknown): WritingStylePrompts {
  const raw = (value && typeof value === "object" ? value : {}) as Record<
    string,
    unknown
  >;
  const parseCat = (
    key: keyof WritingStylePrompts,
    fallbackText: string
  ): WritingStylePromptItem => {
    const item = raw[key];
    if (item && typeof item === "object") {
      const obj = item as Record<string, unknown>;
      return {
        enabled:
          typeof obj.enabled === "boolean"
            ? obj.enabled
            : DEFAULT_PROMPTS[key].enabled,
        text: typeof obj.text === "string" ? obj.text : fallbackText,
      };
    }
    return DEFAULT_PROMPTS[key];
  };

  return {
    cat1: parseCat("cat1", DEFAULT_PROMPTS.cat1.text),
    cat2: parseCat("cat2", DEFAULT_PROMPTS.cat2.text),
    cat4: parseCat("cat4", DEFAULT_PROMPTS.cat4.text),
    supervisor: parseCat("supervisor", DEFAULT_PROMPTS.supervisor.text),
  };
}

export interface RefSettings {
  minYear: number;
  refOrigin: string;
  refSource: string;
  refSources: string[];
  language: string;
  internetSearch: boolean;
}

export function parseRefSettings(
  raw: Record<string, unknown> | undefined | null,
  sumberReferensi?: string[]
): RefSettings {
  const value = raw ?? {};
  const year = Number(value.minYear);
  const minYear =
    Number.isFinite(year) &&
    year >= 1900 &&
    year <= new Date().getFullYear() + 1
      ? year
      : 2015;
  const fromProject =
    Array.isArray(sumberReferensi) && sumberReferensi.length > 0
      ? sumberReferensi
      : null;
  const fromRaw =
    Array.isArray(value.refSources) && value.refSources.length > 0
      ? value.refSources.map(String)
      : null;
  const single =
    typeof value.refSource === "string" && value.refSource
      ? value.refSource
      : "Umum";
  const refSources = fromProject ?? fromRaw ?? [single];
  const refOrigin =
    typeof value.refOrigin === "string" && value.refOrigin
      ? value.refOrigin
      : "Campuran";
  const language =
    typeof value.language === "string" && value.language
      ? value.language
      : "Indonesia";
  const internetSearch = value.internetSearch !== false;

  return {
    minYear,
    refOrigin,
    refSource: refSources[0] || single,
    refSources,
    language,
    internetSearch,
  };
}
