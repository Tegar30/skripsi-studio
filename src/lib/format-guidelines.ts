import type { WritingGuideline, TypographyConfig, PageSetupConfig } from "./types";

export const DEFAULT_TYPOGRAPHY: TypographyConfig = {
  font_family: "Times New Roman",
  body_size: 12,
  heading_size: 14,
  line_spacing: 1.5,
  paragraph_spacing: 6,
  text_align: "justify",
  bold_headings: true,
  italic_foreign: true,
};

export const DEFAULT_PAGE_SETUP: PageSetupConfig = {
  paper_size: "A4",
  margin_top: 4,
  margin_bottom: 3,
  margin_left: 4,
  margin_right: 3,
  first_line_indent: 1.27,
};

export const DEFAULT_GUIDELINE: WritingGuideline = {
  campus_name: "Pedoman Standar Nasional",
  is_public_template: true,
  typography: DEFAULT_TYPOGRAPHY,
  page_setup: DEFAULT_PAGE_SETUP,
  numbering_rules: {
    front_matter_format: "lower_roman",
    front_matter_position: "bottom_center",
    body_format: "decimal",
    body_position: "top_right",
    chapter_first_page_position: "bottom_center",
  },
  chapter_templates: {},
};

export function mergeGuideline(
  base: WritingGuideline,
  override: Partial<WritingGuideline>
): WritingGuideline {
  return {
    ...base,
    ...override,
    typography: { ...base.typography, ...(override.typography ?? {}) },
    page_setup: { ...base.page_setup, ...(override.page_setup ?? {}) },
    numbering_rules: { ...base.numbering_rules, ...(override.numbering_rules ?? {}) },
    chapter_templates: { ...base.chapter_templates, ...(override.chapter_templates ?? {}) },
  };
}

export function validateGuideline(g: WritingGuideline): string[] {
  const errors: string[] = [];
  if (g.typography.body_size < 10 || g.typography.body_size > 16) {
    errors.push("Ukuran font harus antara 10-16pt");
  }
  if (g.typography.line_spacing < 1 || g.typography.line_spacing > 3) {
    errors.push("Line spacing harus antara 1.0-3.0");
  }
  if (g.page_setup.margin_left < 2 || g.page_setup.margin_left > 6) {
    errors.push("Margin kiri harus antara 2-6cm");
  }
  if (g.page_setup.first_line_indent < 0 || g.page_setup.first_line_indent > 3) {
    errors.push("First line indent harus antara 0-3cm");
  }
  return errors;
}
