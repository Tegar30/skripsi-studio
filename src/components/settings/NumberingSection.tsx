import { type LayoutPreferences, type NumberingStyle } from "@/lib/preferences";
import { Section, Field, Select } from "./WritingPreferences";

export const NUMBERING_OPTIONS: { value: NumberingStyle; label: string; preview: string }[] = [
  { value: "roman_dash", label: "Romawi Bab + Tanda Hubung", preview: "Tabel V-1 / Gambar V-1" },
  { value: "roman_dot", label: "Romawi Bab + Tanda Titik", preview: "Tabel V.1 / Gambar V.1" },
  { value: "roman_plain", label: "Romawi Bab Tanpa Pemisah", preview: "Tabel V1 / Gambar V1" },
  { value: "arab_dash", label: "Angka Arab Bab + Tanda Hubung", preview: "Tabel 5-1 / Gambar 5-1" },
  { value: "arab_dot", label: "Angka Arab Bab + Tanda Titik", preview: "Tabel 5.1 / Gambar 5.1" },
  { value: "global", label: "Nomor Urut Global Tanpa Bab", preview: "Tabel 1 / Gambar 1" },
];

const TABLE_POS_OPTIONS = [
  { value: "above", label: "Di atas tabel" },
  { value: "below", label: "Di bawah tabel" },
];

const IMAGE_POS_OPTIONS = [
  { value: "below", label: "Di bawah gambar" },
  { value: "above", label: "Di atas gambar" },
];

const SOURCE_PREFIX_OPTIONS = [
  { value: "Sumber:", label: "Sumber:" },
  { value: "Source:", label: "Source:" },
];

export function NumberingSection({
  layout,
  update,
  previewTable,
  previewFigure,
}: {
  layout: LayoutPreferences;
  update: (patch: Partial<LayoutPreferences>) => void;
  previewTable?: string;
  previewFigure?: string;
}) {
  const activeOption = NUMBERING_OPTIONS.find((o) => o.value === layout.numbering_style) ?? NUMBERING_OPTIONS[2];
  const [fallbackTable, fallbackFigure] = activeOption.preview.split(" / ");

  return (
    <Section title="Penomoran Tabel dan Gambar">
      <p className="mb-4 text-sm text-muted">
        Satu pola berlaku seragam untuk Tabel, Gambar, Daftar Tabel, dan Daftar Gambar.
      </p>

      <div className="mb-5 w-full rounded-lg border border-accent/30 bg-accent-soft p-4">
        <p className="text-xs font-semibold uppercase tracking-wide text-muted">
          Pratinjau Penomoran
        </p>
        <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1 font-mono text-sm text-ink">
          <span>{previewTable ?? fallbackTable}</span>
          <span className="text-muted" aria-hidden="true">|</span>
          <span>{previewFigure ?? fallbackFigure}</span>
        </div>
      </div>

      {/* Pola penomoran (pop-up list) */}
      <div className="mb-5">
        <Field label="Pola Penomoran">
          <Select
            value={layout.numbering_style}
            onChange={(v) => update({ numbering_style: v as NumberingStyle })}
            options={NUMBERING_OPTIONS.map((opt) => ({
              value: opt.value,
              label: `${opt.label} (${opt.preview})`,
            }))}
            label="Pola Penomoran"
          />
        </Field>
      </div>

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
        <Field label="Posisi Judul Tabel">
          <Select
            value={layout.table_caption_position}
            onChange={(v) => update({ table_caption_position: v as LayoutPreferences["table_caption_position"] })}
            options={TABLE_POS_OPTIONS}
            label="Posisi Judul Tabel"
          />
        </Field>
        <Field label="Posisi Judul Gambar">
          <Select
            value={layout.image_caption_position}
            onChange={(v) => update({ image_caption_position: v as LayoutPreferences["image_caption_position"] })}
            options={IMAGE_POS_OPTIONS}
            label="Posisi Judul Gambar"
          />
        </Field>
        <Field label="Awalan Sumber">
          <Select
            value={layout.source_prefix}
            onChange={(v) => update({ source_prefix: v as LayoutPreferences["source_prefix"] })}
            options={SOURCE_PREFIX_OPTIONS}
            label="Awalan Sumber"
          />
        </Field>
      </div>
    </Section>
  );
}