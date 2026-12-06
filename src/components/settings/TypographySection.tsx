import { type LayoutPreferences } from "@/lib/preferences";
import { Section, Field, Select, NumberInput } from "./WritingPreferences";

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

// Batas mengikuti parseLayoutPreferences supaya nilai di luar rentang tidak
// diam-diam dikembalikan ke bawaan saat disimpan.
const SIZE_FIELDS: {
  key: keyof LayoutPreferences & `size_${string}`;
  label: string;
  min: number;
  max: number;
}[] = [
  { key: "size_cover_title", label: "Judul Cover", min: 10, max: 24 },
  { key: "size_chapter_title", label: "Judul Bab", min: 10, max: 24 },
  { key: "size_subchapter", label: "Sub-bab", min: 8, max: 20 },
  { key: "size_body", label: "Teks Isi", min: 8, max: 20 },
  { key: "size_table", label: "Teks Tabel", min: 6, max: 16 },
  { key: "size_caption", label: "Caption & Sumber", min: 6, max: 16 },
];

export function TypographySection({
  layout,
  update,
}: {
  layout: LayoutPreferences;
  update: (patch: Partial<LayoutPreferences>) => void;
}) {
  return (
    <Section title="Tipografi">
      <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
        <Field label="Font Utama">
          <div className="w-full">
            <Select value={layout.font_body} onChange={(v) => update({ font_body: v })} options={FONT_OPTIONS} label="Font Utama" />
          </div>
        </Field>
        <Field label="Font Kode Lampiran">
          <div className="w-full">
            <Select value={layout.font_code} onChange={(v) => update({ font_code: v })} options={CODE_FONT_OPTIONS} label="Font Kode Lampiran" />
          </div>
        </Field>
      </div>

      <div className="mt-6 border-t border-line pt-5">
        <p className="text-sm font-medium text-ink">Ukuran huruf per bagian</p>
        <p className="mt-0.5 text-xs leading-5 text-muted">Isi manual dalam pt. Berlaku saat mengekspor ke DOCX.</p>
        <div className="mt-4 grid grid-cols-2 gap-4 sm:grid-cols-3">
          {SIZE_FIELDS.map(({ key, label, min, max }) => (
            <label key={key} className="block min-w-0">
              <span className="mb-1.5 block text-xs font-medium text-ink">{label}</span>
              <span className="relative block">
                <NumberInput
                  value={layout[key] as number}
                  onChange={(v) => update({ [key]: Math.min(max, Math.max(min, v)) })}
                  step={1}
                  min={min}
                  max={max}
                  className="pr-9 tabular-nums"
                />
                <span className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-xs text-muted">pt</span>
              </span>
            </label>
          ))}
        </div>
      </div>
    </Section>
  );
}
