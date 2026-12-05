export type StageKey = "pra_proposal" | "proposal" | "full";

export interface SubChapter {
  id: string;
  title: string;
}

export interface Chapter {
  id: string;
  chapter_number: number;
  title: string;
  subchapters: SubChapter[];
  content: string;
  is_locked: boolean;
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
  numbering_rules: Record<string, any>;
  chapter_templates: Record<string, any>;
}

export interface Project {
  id: string;
  user_id: string;
  guideline_id?: string;
  title: string;
  research_type: string;
  method: string;
  stage: StageKey;
  custom_outline?: Chapter[] | null;
  student_name: string;
  student_nim: string;
  university_name: string;
  major: string;
  faculty: string;
  logo_url?: string | null;
  citation_style: string;
  initial_data_text?: string | null;
  initial_data_file_url?: string | null;
  ref_settings: Record<string, any>;
  chapters?: Chapter[];
  guideline?: WritingGuideline;
}