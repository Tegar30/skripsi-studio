import { type LayoutPreferences } from "@/lib/preferences";
import { Section, Field, Select, NumberInput } from "./WritingPreferences";

const PAPER_OPTIONS = [
  { value: "A4", label: "A4 (21 × 29,7 cm)" },
  { value: "F4 / Folio", label: "F4 / Folio (21,5 × 33 cm)" },
  { value: "Letter", label: "Letter (21,6 × 27,9 cm)" },
];

const MARGIN_OPTIONS = [
  { value: "standard", label: "Standar Skripsi (4,4,3,3)" },
  { value: "equal_3cm", label: "Rata 3 cm (3,3,3,3)" },
  { value: "apa", label: "Standar APA (2,54 semua)" },
  { value: "custom", label: "Kustom" },
];

export function PaperMarginSection({
  layout,
  update,
}: {
  layout: LayoutPreferences;
  update: (patch: Partial<LayoutPreferences>) => void;
}) {
  const isCustom = layout.margin_preset === "custom";

  return (
    <Section title="Kertas dan Margin">
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Ukuran Kertas">
          <Select value={layout.paper_size} onChange={(v) => update({ paper_size: v as LayoutPreferences["paper_size"] })} options={PAPER_OPTIONS} />
        </Field>
        <Field label="Preset Margin">
          <Select value={layout.margin_preset} onChange={(v) => update({ margin_preset: v as LayoutPreferences["margin_preset"] })} options={MARGIN_OPTIONS} />
        </Field>
      </div>

      {isCustom && (
        <div className="mt-4 grid grid-cols-2 gap-4 sm:grid-cols-4">
          {(["margin_top", "margin_bottom", "margin_left", "margin_right"] as const).map((key) => (
            <Field key={key} label={key === "margin_top" ? "Atas" : key === "margin_bottom" ? "Bawah" : key === "margin_left" ? "Kiri" : "Kanan"}>
              <NumberInput
                value={layout[key]}
                onChange={(v) => update({ [key]: v })}
                step={0.1}
                min={0}
                max={10}
              />
            </Field>
          ))}
        </div>
      )}
    </Section>
  );
}
