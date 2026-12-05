import { type LayoutPreferences } from "@/lib/preferences";
import { Section, Field, Select } from "./WritingPreferences";

const FRONT_OPTIONS = [
  { value: "lower_roman", label: "Romawi kecil (i, ii, iii)" },
  { value: "hidden", label: "Sembunyikan" },
];

const BODY_OPTIONS = [
  { value: "continuous_decimal", label: "Angka Arab kontinu (1, 2, 3)" },
  { value: "chapter_roman_arabic", label: "Romawi Bab + Arab (I-1, II-1)" },
  { value: "chapter_arabic_arabic", label: "Arab Bab + Arab (1-1, 2-1)" },
];

const POSITION_OPTIONS = [
  { value: "bottom_center_top_right", label: "Tengah bawah awal bab, kanan atas lanjutan" },
  { value: "bottom_center_all", label: "Tengah bawah semua halaman" },
  { value: "bottom_right_all", label: "Kanan bawah semua halaman" },
];

export function PageNumberSection({
  layout,
  update,
}: {
  layout: LayoutPreferences;
  update: (patch: Partial<LayoutPreferences>) => void;
}) {
  return (
    <Section title="Nomor Halaman">
      <div className="grid gap-4 sm:grid-cols-3">
        <Field label="Halaman Awal (Bagian Depan)">
          <Select
            value={layout.front_matter_page_start}
            onChange={(v) => update({ front_matter_page_start: v as LayoutPreferences["front_matter_page_start"] })}
            options={FRONT_OPTIONS}
          />
        </Field>
        <Field label="Halaman Isi (Bagian Utama)">
          <Select
            value={layout.body_page_start}
            onChange={(v) => update({ body_page_start: v as LayoutPreferences["body_page_start"] })}
            options={BODY_OPTIONS}
          />
        </Field>
        <Field label="Posisi Nomor">
          <Select
            value={layout.page_number_position}
            onChange={(v) => update({ page_number_position: v as LayoutPreferences["page_number_position"] })}
            options={POSITION_OPTIONS}
          />
        </Field>
      </div>
    </Section>
  );
}