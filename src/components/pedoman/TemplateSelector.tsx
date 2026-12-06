"use client";

import { useState, useEffect, useCallback } from "react";
import { Check, AlertCircle, Loader2 } from "lucide-react";
import { authFetch } from "@/lib/supabase";
import type { WritingGuideline } from "@/lib/types";


export function TemplateSelector() {
  const [templates, setTemplates] = useState<WritingGuideline[]>([]);
  const [loading, setLoading] = useState(true);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [notice, setNotice] = useState<{ type: "success" | "error"; msg: string } | null>(null);

  const flash = useCallback((type: "success" | "error", msg: string) => {
    setNotice({ type, msg });
    setTimeout(() => setNotice(null), 5000);
  }, []);

  useEffect(() => {
    const loadTemplates = async () => {
      try {
        const res = await authFetch("/api/guidelines");
        if (res.ok) {
          const data = await res.json();
          setTemplates(data.guidelines || []);
        } else {
          const err = await res.json();
          throw new Error(err.error || "Gagal memuat pedoman");
        }
      } catch (e) {
        flash("error", e instanceof Error ? e.message : String(e));
      } finally {
        setLoading(false);
      }
    };
    loadTemplates();
  }, [flash]);

  if (loading) {
    return (
      <div className="flex min-h-[30vh] items-center justify-center gap-2 text-sm text-muted">
        <Loader2 className="h-4 w-4 animate-spin" /> Memuat template...
      </div>
    );
  }

  return (
    <section className="space-y-6">
      {notice && (
        <div
          role="status"
          className={`flex items-center gap-2 rounded-md border px-4 py-3 text-sm ${
            notice.type === "success"
              ? "border-green-200 bg-green-50 text-green-800"
              : "border-red-200 bg-red-50 text-red-800"
          }`}
        >
          {notice.type === "success" ? <Check className="h-4 w-4 shrink-0" /> : <AlertCircle className="h-4 w-4 shrink-0" />}
          {notice.msg}
        </div>
      )}

      <div className="rounded-lg border border-line bg-paper p-6">
        <h2 className="text-lg font-semibold text-ink mb-4">Pilih Template Pedoman</h2>
        <p className="text-sm text-muted mb-4">Pilih pedoman yang sudah diekstrak untuk digunakan di proyek baru.</p>

        <div className="space-y-3 max-h-80 overflow-y-auto p-2 border border-line rounded-md bg-paper">
          {templates.length === 0 ? (
            <p className="text-sm text-muted p-4 text-center">Belum ada template yang tersimpan. Unggah file di halaman Pedoman utama.</p>
          ) : (
            templates.map((t) => (
              <div
                key={t.id}
                className={`flex items-center justify-between p-3 rounded-md border transition-colors ${
                  selectedId === t.id ? "border-accent bg-accent-soft" : "border-line bg-paper hover:bg-accent-soft/30"
                }`}
              >
                <div className="flex items-center gap-3">
                  <input
                    type="radio"
                    name="template_selector"
                    checked={selectedId === t.id}
                    onChange={() => setSelectedId(t.id ?? null)}
                    className="h-4 w-4 text-accent border-line focus:ring-accent"
                  />
                  <span className="text-sm font-medium text-ink">{t.campus_name}</span>
                </div>
                <span className="text-xs text-muted">
                  {t.is_public_template ? "Publik" : "Pribadi"}
                </span>
              </div>
            ))
          )}
        </div>
      </div>
    </section>
  );
}
