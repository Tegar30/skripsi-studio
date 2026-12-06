import { type LayoutPreferences } from "@/lib/preferences";
import { CITATION_STYLES } from "@/lib/account";
import { Section, Field, Select } from "./WritingPreferences";

export function HierarchyCitationSection({
  layout,
  update,
}: {
  layout: LayoutPreferences;
  update: (patch: Partial<LayoutPreferences>) => void;
}) {
  return (
    <Section title="Hierarki & Sitasi">
      <div className="grid gap-4 sm:grid-cols-3">
        <Field label="Format Nomor Bab">
          <Select
            value={layout.chapter_number_format}
            onChange={(v) => update({ chapter_number_format: v as LayoutPreferences["chapter_number_format"] })}
            options={[
              { value: "roman", label: "Romawi" },
              { value: "arab", label: "Arab" },
            ]}
          />
        </Field>
        <Field label="Kedalaman Sub-bab">
          <Select
            value={String(layout.max_subchapter_depth)}
            onChange={(v) => update({ max_subchapter_depth: Number(v) })}
            options={[
              { value: "2", label: "2 tingkat (2.1)" },
              { value: "3", label: "3 tingkat (2.1.1)" },
              { value: "4", label: "4 tingkat (2.1.1.1)" },
            ]}
          />
        </Field>
        <Field label="Gaya Sitasi">
          <Select
            value={layout.citation_style}
            onChange={(v) => update({ citation_style: v })}
            options={CITATION_STYLES.map((s) => ({ value: s, label: s }))}
          />
        </Field>
      </div>
    </Section>
  );
}