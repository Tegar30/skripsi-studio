import type { ResearchBlueprint } from "./research-blueprint";

export type StageKey = "pra_proposal" | "proposal" | "full";

export type SubChapterStatus = "draf" | "revisi" | "disetujui";

export interface SubChapter {
  id: string;
  title: string;
  /** Tingkat 3: id sub-bab induk (level 2). */
  parent_id?: string | null;
  /** Default true; nonaktif tidak masuk Daftar Isi/Tabel/Gambar/AI. */
  enabled?: boolean;
  /** Urutan dalam induk yang sama. */
  order?: number;
  /** 1 = Bab, 2 = Sub-bab, 3 = Sub-sub-bab, 4 = Sub-sub-sub-bab. */
  level?: 1 | 2 | 3 | 4;
  /** Kunci hanya melindungi dari edit, hapus, dan timpaan AI. */
  locked?: boolean;
  /** Tandai isi sub-bab ini diekspor sebagai halaman landscape (DOCX). */
  landscape?: boolean;
  /** Catatan/penjelasan pedoman kampus untuk sub-bab ini. */
  guidelineNote?: string;
  /** Status kematangan sub-bab (FPM Project State ringan). */
  status?: SubChapterStatus;
}

export interface Chapter {
  id: string;
  chapter_number: number;
  title: string;
  subchapters: SubChapter[];
  content: string;
  is_locked: boolean;
  guidelineNote?: string;
}

export interface TypographyConfig {
  font_family: string;
  body_size: number;
  heading_size: number;
  line_spacing: number;
  paragraph_spacing: number;
  text_align?: "left" | "center" | "right" | "justify";
  bold_headings: boolean;
  italic_foreign: boolean;
}

export interface PageSetupConfig {
  paper_size: string;
  margin_top: number;
  margin_bottom: number;
  margin_left: number;
  margin_right: number;
  first_line_indent: number;
}

export interface WritingGuideline {
  id?: string;
  campus_name: string;
  is_public_template: boolean;
  typography: TypographyConfig;
  page_setup: PageSetupConfig;
  numbering_rules: Record<string, unknown>;
  chapter_templates: Record<string, unknown>;
}

export interface Project {
  id: string;
  user_id: string;
  guideline_id?: string;
  title: string;
  research_type: string;
  method: string;
  stage: StageKey;
  tahap_pengerjaan?: StageKey;
  custom_outline?: Chapter[] | null;
  student_name: string;
  student_nim: string;
  university_name: string;
  major: string;
  faculty: string;
  logo_url?: string | null;
  citation_style: string;
  initial_data_text?: string | null;
  data_awal?: string | null;
  initial_data_file_url?: string | null;
  ref_settings: Record<string, unknown>;
  sumber_referensi?: string[];
  pedoman_snapshot?: Record<string, unknown> | null;
  research_blueprint?: ResearchBlueprint | Record<string, unknown> | null;
  layout_preferences?: Record<string, unknown> | null;
  writing_style_prompts?: Record<string, unknown> | null;
  chapters?: Chapter[];
  guideline?: WritingGuideline;
}
