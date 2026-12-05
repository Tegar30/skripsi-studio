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
  { value: "Sumber :", label: "Sumber :" },
  { value: "Source:", label: "Source:" },
];

export function NumberingSection({
  layout,
  update,
}: {
  layout: LayoutPreferences;
  update: (patch: Partial<LayoutPreferences>) => void;
}) {
  return (
    <Section title="Penomoran Tabel dan Gambar">
      <p className="mb-3 text-sm text-muted">
        Satu pola berlaku seragam untuk Tabel, Gambar, Daftar Tabel, dan Daftar Gambar.
      </p>

      {/* Live preview cards */}
      <div className="mb-5 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {NUMBERING_OPTIONS.map((opt) => {
          const active = layout.numbering_style === opt.value;
          return (
            <button
              key={opt.value}
              type="button"
              onClick={() => update({ numbering_style: opt.value })}
              aria-pressed={active}
              className={`flex flex-col rounded-lg border p-3 text-left transition-colors ${
                active
                  ? "border-accent bg-accent-soft"
                  : "border-line bg-paper hover:border-accent/50"
              }`}
            >
              <span className="text-sm font-medium text-ink">{opt.label}</span>
              <span className="mt-1 font-mono text-xs text-muted">{opt.preview}</span>
            </button>
          );
        })}
      </div>

      <div className="grid gap-4 sm:grid-cols-3">
        <Field label="Posisi Judul Tabel">
          <Select
            value={layout.table_caption_position}
            onChange={(v) => update({ table_caption_position: v as LayoutPreferences["table_caption_position"] })}
            options={TABLE_POS_OPTIONS}
          />
        </Field>
        <Field label="Posisi Judul Gambar">
          <Select
            value={layout.image_caption_position}
            onChange={(v) => update({ image_caption_position: v as LayoutPreferences["image_caption_position"] })}
            options={IMAGE_POS_OPTIONS}
          />
        </Field>
        <Field label="Awalan Sumber">
          <Select
            value={layout.source_prefix}
            onChange={(v) => update({ source_prefix: v as LayoutPreferences["source_prefix"] })}
            options={SOURCE_PREFIX_OPTIONS}
          />
        </Field>
      </div>
    </Section>
  );
}