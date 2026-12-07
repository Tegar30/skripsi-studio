import { type WritingStylePrompts, DEFAULT_PROMPTS } from "@/lib/preferences";
import { RotateCcw } from "lucide-react";
import { Section } from "./WritingPreferences";

const CATEGORY_TITLES: Record<keyof WritingStylePrompts, string> = {
  cat1: "Sudut Pandang dan Diksi Akademik",
  cat2: "Istilah Asing dan Penulisan Angka",
  cat4: "Penyajian Data, Tabel, dan Peta",
  supervisor: "Aturan Khusus Dosen Pembimbing",
};

const CATEGORY_KEYS: (keyof WritingStylePrompts)[] = ["cat1", "cat2", "cat4", "supervisor"];

const SUPERVISOR_PLACEHOLDER =
  "Contoh: Ubah semua kalimat menjadi pasif, setiap paragraf minimal 4 kalimat, atau wajib mengutip minimal 2 jurnal internasional per subbab.";

export function StylePromptCards({
  prompts,
  update,
  reset,
}: {
  prompts: WritingStylePrompts;
  update: (key: keyof WritingStylePrompts, field: "enabled" | "text", value: boolean | string) => void;
  reset: (key: keyof WritingStylePrompts) => void;
}) {
  return (
    <Section title="Instruksi Gaya Penulisan">
      <p className="mb-4 text-sm text-muted">
        Empat kartu prompt. Prompt aktif dikirim ke AI saat menghasilkan atau merevisi naskah.
      </p>
      <div className="space-y-4">
        {CATEGORY_KEYS.map((key) => {
          const item = prompts[key];
          return (
            <div key={key} className="rounded-lg border border-line bg-canvas p-4">
              <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-3">
                  <label className="inline-flex items-center gap-2 text-sm font-semibold text-ink">
                    <input
                      type="checkbox"
                      className="h-4 w-4 rounded border-line text-accent focus:ring-accent"
                      checked={item.enabled}
                      onChange={(e) => update(key, "enabled", e.target.checked)}
                    />
                    {CATEGORY_TITLES[key]}
                  </label>
                </div>
                <button
                  type="button"
                  onClick={() => reset(key)}
                  className="inline-flex min-h-8 items-center gap-1 rounded-md px-2 text-xs font-medium text-muted hover:bg-accent-soft hover:text-ink"
                >
                  <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                  Reset
                </button>
              </div>
              <textarea
                className="min-h-28 w-full resize-y rounded-md border border-line bg-paper px-3.5 py-2.5 text-sm leading-6 text-ink placeholder:text-muted/60 focus-visible:border-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/20"
                value={item.text}
                onChange={(e) => update(key, "text", e.target.value)}
                placeholder={key === "supervisor" ? SUPERVISOR_PLACEHOLDER : DEFAULT_PROMPTS[key].text}
                aria-label={`Prompt ${CATEGORY_TITLES[key]}`}
              />
            </div>
          );
        })}
      </div>
    </Section>
  );
}