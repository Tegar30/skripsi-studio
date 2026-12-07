"use client";

import { useState, useCallback } from "react";
import { Check, AlertCircle, Loader2, X, Save } from "lucide-react";
import { authFetch } from "@/lib/supabase";

const buttonCls =
  "inline-flex min-h-11 items-center gap-2 rounded-md bg-ink px-5 text-sm font-semibold text-white hover:bg-accent disabled:opacity-50";

export function GuidelineUploader({ onSaved }: { onSaved?: () => void }) {
  const [loading, setLoading] = useState(false);
  const [notice, setNotice] = useState<{
    type: "success" | "error";
    msg: string;
  } | null>(null);
  const [extracted, setExtracted] = useState<string>("");
  const [fileName, setFileName] = useState<string>("");
  const [campusName, setCampusName] = useState<string>("");
  const [saving, setSaving] = useState(false);

  const extractedTextTrimmed = useCallback(
    () => extracted.trim().length > 0,
    [extracted]
  );

  const flash = useCallback((type: "success" | "error", msg: string) => {
    setNotice({ type, msg });
    setTimeout(() => setNotice(null), 5000);
  }, []);

  const uploadFile = useCallback(
    async (file: File) => {
      setLoading(true);
      setNotice(null);
      try {
        const formData = new FormData();
        formData.append("file", file);
        formData.append("filename", file.name);

        const res = await authFetch("/api/references/extract", {
          method: "POST",
          body: formData,
        });

        if (!res.ok) {
          const err = await res.json();
          throw new Error(err.error || "Gagal mengekstrak");
        }

        const data = await res.json();
        setExtracted(data.extractedText || "");
        setFileName(data.metadata?.fileName || file.name);
        setCampusName(
          (prev) =>
            prev || String(data.suggestedMetadata?.title || "").slice(0, 200)
        );
      } catch (e) {
        const message = e instanceof Error ? e.message : String(e);
        flash("error", message || "Gagal mengekstrak teks");
      } finally {
        setLoading(false);
      }
    },
    [flash]
  );

  const saveGuideline = useCallback(async () => {
    if (!extractedTextTrimmed()) return;
    setSaving(true);
    try {
      const res = await authFetch("/api/guidelines", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          extractedTextValue: extracted,
          filename: fileName,
          campusName,
        }),
      });

      if (!res.ok) {
        const err = await res.json();
        throw new Error(err.error || "Gagal menyimpan");
      }

      const data = await res.json();
      flash(
        "success",
        `Pedoman "${data.guideline?.campus_name || "baru"}" disimpan (${data.guideline?.id?.slice(0, 8)}...)`
      );
      onSaved?.();
    } catch (e) {
      const message = e instanceof Error ? e.message : String(e);
      flash("error", message || "Gagal menyimpan pedoman");
    } finally {
      setSaving(false);
      setExtracted("");
      setFileName("");
      setCampusName("");
    }
  }, [extracted, fileName, campusName, extractedTextTrimmed, flash, onSaved]);

  if (loading) {
    return (
      <div className="flex min-h-[30vh] items-center justify-center gap-2 text-sm text-muted">
        <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> Memuat…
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
          {notice.type === "success" ? (
            <Check className="h-4 w-4 shrink-0" />
          ) : (
            <AlertCircle className="h-4 w-4 shrink-0" />
          )}
          {notice.msg}
        </div>
      )}

      <div className="rounded-lg border border-line bg-paper p-6">
        <h2 className="text-lg font-semibold text-ink mb-4">Unggah Pedoman</h2>

        <p className="text-sm text-muted mb-4">
          Unggah file PDF atau DOCX untuk mengekstrak pedoman penulisan. Anda
          dapat memilih template hasil ekstraksi atau membuat pedoman baru.
        </p>

        <div className="mb-4">
          <input
            type="file"
            accept=".pdf, .docx"
            className="w-full rounded-md border border-line bg-paper px-3.5 text-sm text-ink focus-visible:border-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/10"
            onChange={(e) => {
              const file = e.target.files?.[0];
              if (file) uploadFile(file);
            }}
          />
          <p className="mt-2 text-xs text-muted cursor-pointer">
            <strong>PDF/DOCX</strong> — ekstraksi otomatis, simpan sebagai
            template
          </p>
        </div>

        {extracted && (
          <div className="space-y-3">
            <div className="space-y-1.5">
              <label
                htmlFor="nama-pedoman"
                className="block text-xs font-semibold uppercase tracking-wide text-muted"
              >
                Nama pedoman
              </label>
              <input
                id="nama-pedoman"
                type="text"
                value={campusName}
                onChange={(e) => setCampusName(e.target.value)}
                placeholder="Contoh: Pedoman Skripsi Universitas X"
                className="min-h-11 w-full rounded-md border border-line bg-paper px-3 text-sm text-ink focus-visible:border-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/15"
              />
            </div>
            <div>
              <h3 className="text-sm font-medium text-ink mb-2">
                Pratinjau teks ter-ekstrak (dapat disunting):
              </h3>
              <textarea
                rows={6}
                value={extracted}
                onChange={(e) => setExtracted(e.target.value)}
                className="w-full rounded-md border border-accent-soft bg-accent-soft/20 px-3 py-2 text-sm text-ink resize-y focus-visible:border-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/10"
              />
            </div>
          </div>
        )}

        <div className="mt-6 flex gap-3">
          <button
            onClick={saveGuideline}
            disabled={!extractedTextTrimmed() || saving}
            className={buttonCls}
          >
            {saving ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <Save className="h-4 w-4" />
            )}
            Simpan sebagai pedoman
          </button>
          <button
            type="button"
            onClick={() => {
              setExtracted("");
              setFileName("");
              setCampusName("");
            }}
            disabled={!extractedTextTrimmed()}
            className="inline-flex min-h-11 items-center gap-2 rounded-md border border-line bg-paper px-5 text-sm font-medium text-muted hover:bg-accent-soft hover:text-ink"
          >
            <X className="h-4 w-4 shrink-0" /> Tutup
          </button>
        </div>
      </div>
    </section>
  );
}
