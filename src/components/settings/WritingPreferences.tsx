"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { Save, Loader2, Check, AlertCircle } from "lucide-react";
import { authFetch } from "@/lib/supabase";
import type { AccountSettings } from "@/lib/account";
import {
  type LayoutPreferences,
  type WritingStylePrompts,
  parseLayoutPreferences,
  parseWritingStylePrompts,
  DEFAULT_PROMPTS,
} from "@/lib/preferences";
import SelectControl from "@/components/ui/Select";
import { TypographySection } from "./TypographySection";
import { NumberingSection } from "./NumberingSection";
import { PaperMarginSection } from "./PaperMarginSection";
import { PageNumberSection } from "./PageNumberSection";
import { SpacingSection } from "./SpacingSection";
import { HierarchyCitationSection } from "./HierarchyCitationSection";
import { StylePromptCards } from "./StylePromptCards";

interface Notice {
  type: "success" | "error";
  msg: string;
}

const sectionCls = "rounded-lg border border-line bg-paper p-5 sm:p-6";
const titleCls = "mb-4 text-base font-semibold text-ink";
const labelCls = "mb-1.5 block text-sm font-medium text-ink";
const selectCls =
  "min-h-11 w-full rounded-md border border-line bg-paper px-3.5 text-sm text-ink focus-visible:border-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/10";
const inputCls =
  "min-h-11 w-full rounded-md border border-line bg-paper px-3.5 text-sm text-ink placeholder:text-muted/60 focus-visible:border-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/10";

export function WritingPreferencesTab() {
  const [saving, setSaving] = useState(false);
  const [loading, setLoading] = useState(true);
  const [notice, setNotice] = useState<Notice | null>(null);
  const [profile, setProfile] = useState<AccountSettings>({
    full_name: "",
    nim: "",
    university_name: "",
    faculty: "",
    major: "",
    citation_style: "APA 7th",
  });
  const [layout, setLayout] = useState<LayoutPreferences>(
    parseLayoutPreferences(null)
  );
  const [prompts, setPrompts] = useState<WritingStylePrompts>(
    parseWritingStylePrompts(null)
  );

  const flash = useCallback((type: Notice["type"], msg: string) => {
    setNotice({ type, msg });
    setTimeout(() => setNotice(null), 5000);
  }, []);

  useEffect(() => {
    const load = async () => {
      try {
        const res = await authFetch("/api/account/settings");
        if (res.ok) {
          const data = await res.json();
          if (data.settings) {
            setProfile((prev) => ({ ...prev, ...data.settings }));
            if (data.settings.layout_preferences) {
              setLayout(
                parseLayoutPreferences(data.settings.layout_preferences)
              );
            }
            if (data.settings.writing_style_prompts) {
              setPrompts(
                parseWritingStylePrompts(data.settings.writing_style_prompts)
              );
            }
          }
        }
      } finally {
        setLoading(false);
      }
    };
    load();
  }, []);

  const save = async () => {
    setSaving(true);
    try {
      const payload = {
        ...profile,
        layout_preferences: layout,
        writing_style_prompts: prompts,
      };
      const res = await authFetch("/api/account/settings", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      if (!res.ok) throw new Error();
      flash("success", "Preferensi penulisan disimpan.");
    } catch {
      flash("error", "Gagal menyimpan preferensi penulisan.");
    } finally {
      setSaving(false);
    }
  };

  const updateLayout = useCallback((patch: Partial<LayoutPreferences>) => {
    setLayout((prev) => ({ ...prev, ...patch }));
  }, []);

  const updatePrompt = useCallback(
    (
      key: keyof WritingStylePrompts,
      field: "enabled" | "text",
      value: boolean | string
    ) => {
      setPrompts((prev) => ({
        ...prev,
        [key]: { ...prev[key], [field]: value },
      }));
    },
    []
  );

  const resetPrompt = useCallback((key: keyof WritingStylePrompts) => {
    setPrompts((prev) => ({
      ...prev,
      [key]: { ...DEFAULT_PROMPTS[key] },
    }));
  }, []);

  // Derived preview strings for live numbering preview
  const previewTable = useMemo(() => {
    switch (layout.numbering_style) {
      case "roman_dash":
        return "Tabel V-1 Lahan";
      case "roman_dot":
        return "Tabel V.1 Lahan";
      case "roman_plain":
        return "Tabel V1 Lahan";
      case "arab_dash":
        return "Tabel 5-1 Lahan";
      case "arab_dot":
        return "Tabel 5.1 Lahan";
      case "global":
        return "Tabel 1 Lahan";
      default:
        return "Tabel V1 Lahan";
    }
  }, [layout.numbering_style]);

  const previewFigure = useMemo(() => {
    switch (layout.numbering_style) {
      case "roman_dash":
        return "Gambar V-1 Peta";
      case "roman_dot":
        return "Gambar V.1 Peta";
      case "roman_plain":
        return "Gambar V1 Peta";
      case "arab_dash":
        return "Gambar 5-1 Peta";
      case "arab_dot":
        return "Gambar 5.1 Peta";
      case "global":
        return "Gambar 1 Peta";
      default:
        return "Gambar V1 Peta";
    }
  }, [layout.numbering_style]);

  if (loading) {
    return (
      <div
        role="status"
        aria-live="polite"
        className="flex min-h-[30vh] items-center justify-center gap-2 text-sm text-muted"
      >
        <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> Memuat
        preferensi…
      </div>
    );
  }

  return (
    <section className="space-y-6 pb-24">
      <div>
        <h2 className="text-lg font-semibold text-ink">Preferensi Penulisan</h2>
        <p className="mt-1 text-sm text-muted">
          Konfigurasi tata letak dan instruksi gaya AI. Disalin otomatis ke
          proyek baru.
        </p>
      </div>

      {notice && (
        <div
          role={notice.type === "error" ? "alert" : "status"}
          aria-live="polite"
          className={`flex items-center gap-2 rounded-md border px-4 py-3 text-sm ${
            notice.type === "success"
              ? "border-green-200 bg-green-50 text-green-800"
              : "border-red-200 bg-red-50 text-red-800"
          }`}
        >
          {notice.type === "success" ? (
            <Check className="h-4 w-4 shrink-0" aria-hidden="true" />
          ) : (
            <AlertCircle className="h-4 w-4 shrink-0" aria-hidden="true" />
          )}
          {notice.msg}
        </div>
      )}

      <div className="space-y-6">
        <TypographySection layout={layout} update={updateLayout} />
        <NumberingSection
          layout={layout}
          update={updateLayout}
          previewTable={previewTable}
          previewFigure={previewFigure}
        />
        <PaperMarginSection layout={layout} update={updateLayout} />
        <PageNumberSection layout={layout} update={updateLayout} />
        <SpacingSection layout={layout} update={updateLayout} />
        <HierarchyCitationSection layout={layout} update={updateLayout} />
        <StylePromptCards
          prompts={prompts}
          update={updatePrompt}
          reset={resetPrompt}
        />
      </div>

      <div className="sticky bottom-0 z-20 flex justify-end rounded-lg border border-line bg-paper p-4 shadow-card">
        <button
          type="button"
          onClick={save}
          disabled={saving}
          className="inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-md bg-ink px-6 text-sm font-semibold text-white hover:bg-accent disabled:opacity-50 sm:w-auto"
        >
          {saving ? (
            <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
          ) : (
            <Save className="h-4 w-4" aria-hidden="true" />
          )}
          {saving ? "Menyimpan…" : "Simpan preferensi"}
        </button>
      </div>
    </section>
  );
}

// ─── Shared UI atoms ─────────────────────────────────────────────────────────

export const uiCls = {
  section: sectionCls,
  title: titleCls,
  label: labelCls,
  select: selectCls,
  input: inputCls,
};

export function Section({
  title,
  children,
}: {
  title: string;
  children: React.ReactNode;
}) {
  return (
    <div className={sectionCls}>
      <h3 className={titleCls}>{title}</h3>
      {children}
    </div>
  );
}

export function Field({
  label,
  children,
}: {
  label: string;
  children: React.ReactNode;
}) {
  return (
    <div className="min-w-0">
      <span className={labelCls}>{label}</span>
      {children}
    </div>
  );
}

export function Select({
  value,
  onChange,
  options,
  label,
}: {
  value: string;
  onChange: (v: string) => void;
  options: { value: string; label: string }[];
  label?: string;
}) {
  return (
    <SelectControl
      value={value}
      onChange={onChange}
      options={options}
      label={label}
    />
  );
}

export function NumberInput({
  value,
  onChange,
  step = 1,
  min = 0,
  max = 100,
  className,
}: {
  value: number;
  onChange: (v: number) => void;
  step?: number;
  min?: number;
  max?: number;
  className?: string;
}) {
  return (
    <input
      type="number"
      className={`${inputCls} ${className ?? ""}`}
      value={value}
      step={step}
      min={min}
      max={max}
      onChange={(e) => onChange(parseFloat(e.target.value) || 0)}
    />
  );
}
