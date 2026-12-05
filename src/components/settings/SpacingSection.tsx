import { type LayoutPreferences } from "@/lib/preferences";
import { Section, Field, Select } from "./WritingPreferences";

const LINE_OPTIONS = [
  { value: "1.15", label: "1.15" },
  { value: "1.5", label: "1.5" },
  { value: "2", label: "2.0" },
];

const ABSTRACT_OPTIONS = [
  { value: "1", label: "1.0" },
  { value: "1.15", label: "1.15" },
];

const AFTER_OPTIONS = [
  { value: "0", label: "0 pt" },
  { value: "6", label: "6 pt" },
  { value: "12", label: "12 pt" },
];

const HEADING_TABLE_OPTIONS = [
  { value: "6", label: "6 pt" },
  { value: "12", label: "12 pt" },
  { value: "18", label: "18 pt" },
];

const ALIGN_OPTIONS = [
  { value: "justify", label: "Justify" },
  { value: "left", label: "Left" },
];

const INDENT_OPTIONS = [
  { value: "0", label: "0 cm" },
  { value: "1", label: "1.0 cm" },
  { value: "1.25", label: "1.25 cm" },
  { value: "1.5", label: "1.5 cm" },
];

const HANGING_OPTIONS = [
  { value: "1", label: "1.0 cm" },
  { value: "1.25", label: "1.25 cm" },
  { value: "1.5", label: "1.5 cm" },
];

export function SpacingSection({
  layout,
  update,
}: {
  layout: LayoutPreferences;
  update: (patch: Partial<LayoutPreferences>) => void;
}) {
  return (
    <Section title="Spasi dan Lekukan">
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        <Field label="Spasi Baris Isi">
          <Select value={String(layout.line_spacing)} onChange={(v) => update({ line_spacing: Number(v) })} options={LINE_OPTIONS} />
        </Field>
        <Field label="Spasi Abstrak / Tabel / Daftar Pustaka">
          <Select value={String(layout.abstract_bibliography_spacing)} onChange={(v) => update({ abstract_bibliography_spacing: Number(v) })} options={ABSTRACT_OPTIONS} />
        </Field>
        <Field label="Space After Paragraf">
          <Select value={String(layout.space_after_paragraph)} onChange={(v) => update({ space_after_paragraph: Number(v) })} options={AFTER_OPTIONS} />
        </Field>
        <Field label="Jarak Judul & Tabel/Gambar">
          <Select value={String(layout.space_heading_table)} onChange={(v) => update({ space_heading_table: Number(v) })} options={HEADING_TABLE_OPTIONS} />
        </Field>
        <Field label="Perataan Teks">
          <Select value={layout.text_align} onChange={(v) => update({ text_align: v as LayoutPreferences["text_align"] })} options={ALIGN_OPTIONS} />
        </Field>
        <Field label="First Line Indent">
          <Select value={String(layout.first_line_indent)} onChange={(v) => update({ first_line_indent: Number(v) })} options={INDENT_OPTIONS} />
        </Field>
        <Field label="Hanging Indent Daftar Pustaka">
          <Select value={String(layout.hanging_indent_bibliography)} onChange={(v) => update({ hanging_indent_bibliography: Number(v) })} options={HANGING_OPTIONS} />
        </Field>
      </div>
    </Section>
  );
}