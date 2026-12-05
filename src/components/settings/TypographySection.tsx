import { type LayoutPreferences } from "@/lib/preferences";
import { Section, Field, Select } from "./WritingPreferences";

const FONT_OPTIONS = [
  { value: "Times New Roman", label: "Times New Roman" },
  { value: "Arial", label: "Arial" },
  { value: "Calibri", label: "Calibri" },
  { value: "Cambria", label: "Cambria" },
  { value: "Garamond", label: "Garamond" },
  { value: "Georgia", label: "Georgia" },
  { value: "Book Antiqua", label: "Book Antiqua" },
  { value: "Palatino Linotype", label: "Palatino Linotype" },
];

const CODE_FONT_OPTIONS = [
  { value: "Courier New", label: "Courier New" },
  { value: "Consolas", label: "Consolas" },
  { value: "JetBrains Mono", label: "JetBrains Mono" },
];

const SIZE_OPTIONS = [8, 9, 10, 11, 12, 13, 14, 16, 18, 20].map((v) => ({
  value: String(v),
  label: `${v} pt`,
}));

export function TypographySection({
  layout,
  update,
}: {
  layout: LayoutPreferences;
  update: (patch: Partial<LayoutPreferences>) => void;
}) {
  return (
    <Section title="Tipografi">
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Font Utama">
          <Select value={layout.font_body} onChange={(v) => update({ font_body: v })} options={FONT_OPTIONS} />
        </Field>
        <Field label="Font Kode Lampiran">
          <Select value={layout.font_code} onChange={(v) => update({ font_code: v })} options={CODE_FONT_OPTIONS} />
        </Field>
        <Field label="Judul Cover">
          <Select value={String(layout.size_cover_title)} onChange={(v) => update({ size_cover_title: Number(v) })} options={SIZE_OPTIONS} />
        </Field>
        <Field label="Judul Bab">
          <Select value={String(layout.size_chapter_title)} onChange={(v) => update({ size_chapter_title: Number(v) })} options={SIZE_OPTIONS} />
        </Field>
        <Field label="Sub-bab">
          <Select value={String(layout.size_subchapter)} onChange={(v) => update({ size_subchapter: Number(v) })} options={SIZE_OPTIONS} />
        </Field>
        <Field label="Teks Isi">
          <Select value={String(layout.size_body)} onChange={(v) => update({ size_body: Number(v) })} options={SIZE_OPTIONS} />
        </Field>
        <Field label="Teks Tabel">
          <Select value={String(layout.size_table)} onChange={(v) => update({ size_table: Number(v) })} options={SIZE_OPTIONS} />
        </Field>
        <Field label="Caption & Sumber">
          <Select value={String(layout.size_caption)} onChange={(v) => update({ size_caption: Number(v) })} options={SIZE_OPTIONS} />
        </Field>
      </div>
    </Section>
  );
}
