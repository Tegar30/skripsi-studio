"use client";

import { useState, useEffect, useCallback } from "react";
import Link from "next/link";
import {
  Check,
  AlertCircle,
  Loader2,
  Pencil,
  Trash2,
  Save,
  ArrowRight,
} from "lucide-react";
import { authFetch } from "@/lib/supabase";
import Modal from "@/components/ui/Modal";
import ConfirmDialog from "@/components/ui/ConfirmDialog";
import type { WritingGuideline } from "@/lib/types";

interface EditDraft {
  id: string;
  campusName: string;
  font: string;
  fontSize: number;
  lineSpacing: number;
  marginTop: number;
  marginBottom: number;
  marginLeft: number;
  marginRight: number;
  structureNotes: string;
}

const inputCls =
  "min-h-10 w-full rounded-md border border-line bg-paper px-3 text-sm text-ink focus-visible:border-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/15";
const labelCls =
  "mb-1 block text-xs font-semibold uppercase tracking-wide text-muted";

function readTypography(guideline: WritingGuideline): Record<string, unknown> {
  return (guideline.typography ?? {}) as unknown as Record<string, unknown>;
}
function readPageSetup(guideline: WritingGuideline): Record<string, unknown> {
  return (guideline.page_setup ?? {}) as unknown as Record<string, unknown>;
}

function toDraft(guideline: WritingGuideline): EditDraft {
  const typo = readTypography(guideline);
  const page = readPageSetup(guideline);
  const meta = ((guideline as unknown as { metadata?: Record<string, unknown> })
    .metadata ?? {}) as Record<string, unknown>;
  return {
    id: guideline.id ?? "",
    campusName: guideline.campus_name ?? "",
    font:
      typeof typo.font_family === "string"
        ? typo.font_family
        : "Times New Roman",
    fontSize: typeof typo.body_size === "number" ? typo.body_size : 12,
    lineSpacing:
      typeof typo.line_spacing === "number" ? typo.line_spacing : 1.5,
    marginTop: typeof page.margin_top === "number" ? page.margin_top : 4,
    marginBottom:
      typeof page.margin_bottom === "number" ? page.margin_bottom : 3,
    marginLeft: typeof page.margin_left === "number" ? page.margin_left : 4,
    marginRight: typeof page.margin_right === "number" ? page.margin_right : 3,
    structureNotes:
      typeof meta.structureNotes === "string" ? meta.structureNotes : "",
  };
}

export function TemplateSelector({ refreshKey = 0 }: { refreshKey?: number }) {
  const [templates, setTemplates] = useState<WritingGuideline[]>([]);
  const [loading, setLoading] = useState(true);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [notice, setNotice] = useState<{
    type: "success" | "error";
    msg: string;
  } | null>(null);
  const [draft, setDraft] = useState<EditDraft | null>(null);
  const [savingEdit, setSavingEdit] = useState(false);

  const flash = useCallback((type: "success" | "error", msg: string) => {
    setNotice({ type, msg });
    setTimeout(() => setNotice(null), 5000);
  }, []);

  const loadTemplates = useCallback(async () => {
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
  }, [flash]);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const res = await authFetch("/api/guidelines");
        if (res.ok) {
          const data = await res.json();
          if (!cancelled) setTemplates(data.guidelines || []);
        } else {
          const err = await res.json();
          throw new Error(err.error || "Gagal memuat pedoman");
        }
      } catch (e) {
        if (!cancelled)
          flash("error", e instanceof Error ? e.message : String(e));
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [flash, refreshKey]);

  const [pendingDeleteTemplate, setPendingDeleteTemplate] =
    useState<WritingGuideline | null>(null);

  const handleDelete = (template: WritingGuideline) => {
    if (!template.id) return;
    setPendingDeleteTemplate(template);
  };

  const confirmDeleteTemplate = async () => {
    const template = pendingDeleteTemplate;
    setPendingDeleteTemplate(null);
    if (!template?.id) return;
    try {
      const res = await authFetch(
        `/api/guidelines?id=${encodeURIComponent(template.id)}`,
        { method: "DELETE" }
      );
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Gagal menghapus pedoman");
      setSelectedId((prev) => (prev === template.id ? null : prev));
      await loadTemplates();
      flash("success", "Pedoman dihapus.");
    } catch (e) {
      flash("error", e instanceof Error ? e.message : String(e));
    }
  };

  const saveEdit = async () => {
    if (!draft) return;
    setSavingEdit(true);
    try {
      const res = await authFetch("/api/guidelines", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(draft),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Gagal menyimpan perubahan");
      await loadTemplates();
      setDraft(null);
      flash("success", "Pedoman diperbarui.");
    } catch (e) {
      flash("error", e instanceof Error ? e.message : String(e));
    } finally {
      setSavingEdit(false);
    }
  };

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
          aria-live="polite"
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
        <h2 className="text-lg font-semibold text-ink mb-4">
          Pilih Template Pedoman
        </h2>
        <p className="text-sm text-muted mb-4">
          Pilih pedoman yang sudah diekstrak untuk digunakan di proyek baru.
        </p>

        <div className="space-y-3 max-h-80 overflow-y-auto overscroll-contain p-2 border border-line rounded-md bg-paper">
          {templates.length === 0 ? (
            <p className="text-sm text-muted p-4 text-center">
              Belum ada template yang tersimpan. Unggah file di halaman Pedoman
              utama.
            </p>
          ) : (
            templates.map((t) => (
              <div
                key={t.id}
                className={`flex items-center justify-between gap-3 p-3 rounded-md border transition-colors ${
                  selectedId === t.id
                    ? "border-accent bg-accent-soft"
                    : "border-line bg-paper hover:bg-accent-soft/30"
                }`}
              >
                <div className="flex min-w-0 items-center gap-3">
                  <input
                    type="radio"
                    name="template_selector"
                    checked={selectedId === t.id}
                    onChange={() => setSelectedId(t.id ?? null)}
                    className="h-4 w-4 text-accent border-line focus:ring-accent"
                  />
                  <span className="truncate text-sm font-medium text-ink">
                    {t.campus_name}
                  </span>
                  <span className="shrink-0 text-xs text-muted">
                    {t.is_public_template ? "Publik" : "Pribadi"}
                  </span>
                </div>
                <div className="flex shrink-0 items-center gap-1">
                  <button
                    type="button"
                    onClick={() => setDraft(toDraft(t))}
                    className="rounded p-1.5 text-muted hover:bg-accent-soft hover:text-accent"
                    aria-label={`Edit pedoman ${t.campus_name}`}
                  >
                    <Pencil className="h-3.5 w-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => handleDelete(t)}
                    className="rounded p-1.5 text-muted hover:bg-red-50 hover:text-red-700"
                    aria-label={`Hapus pedoman ${t.campus_name}`}
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>
            ))
          )}
        </div>
        {selectedId ? (
          <div className="mt-4 flex justify-end">
            <Link
              href={`/dashboard/proyek-baru?guidelineId=${encodeURIComponent(selectedId)}`}
              className="inline-flex min-h-10 items-center gap-2 rounded-md bg-ink px-4 text-sm font-semibold text-white hover:bg-accent"
            >
              Gunakan di Proyek Baru{" "}
              <ArrowRight className="h-4 w-4" aria-hidden="true" />
            </Link>
          </div>
        ) : null}
      </div>

      <Modal
        isOpen={draft !== null}
        onClose={() => setDraft(null)}
        title="Edit Pedoman"
      >
        {draft ? (
          <div className="space-y-4">
            <div>
              <label className={labelCls} htmlFor="edit-campus">
                Nama kampus / pedoman
              </label>
              <input
                id="edit-campus"
                type="text"
                value={draft.campusName}
                onChange={(e) =>
                  setDraft({ ...draft, campusName: e.target.value })
                }
                className={inputCls}
              />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className={labelCls} htmlFor="edit-font">
                  Font
                </label>
                <input
                  id="edit-font"
                  type="text"
                  value={draft.font}
                  onChange={(e) => setDraft({ ...draft, font: e.target.value })}
                  className={inputCls}
                />
              </div>
              <div>
                <label className={labelCls} htmlFor="edit-size">
                  Ukuran huruf (pt)
                </label>
                <input
                  id="edit-size"
                  type="number"
                  min={8}
                  max={20}
                  value={draft.fontSize}
                  onChange={(e) =>
                    setDraft({
                      ...draft,
                      fontSize: Number(e.target.value) || 12,
                    })
                  }
                  className={inputCls}
                />
              </div>
              <div>
                <label className={labelCls} htmlFor="edit-spacing">
                  Spasi baris
                </label>
                <input
                  id="edit-spacing"
                  type="number"
                  min={1}
                  max={3}
                  step={0.5}
                  value={draft.lineSpacing}
                  onChange={(e) =>
                    setDraft({
                      ...draft,
                      lineSpacing: Number(e.target.value) || 1.5,
                    })
                  }
                  className={inputCls}
                />
              </div>
            </div>
            <div className="grid grid-cols-2 gap-3">
              {(
                [
                  ["edit-mt", "Margin atas", "marginTop"],
                  ["edit-mb", "Margin bawah", "marginBottom"],
                  ["edit-ml", "Margin kiri", "marginLeft"],
                  ["edit-mr", "Margin kanan", "marginRight"],
                ] as const
              ).map(([id, label, key]) => (
                <div key={id}>
                  <label className={labelCls} htmlFor={id}>
                    {label} (cm)
                  </label>
                  <input
                    id={id}
                    type="number"
                    min={0}
                    max={10}
                    step={0.5}
                    value={draft[key]}
                    onChange={(e) =>
                      setDraft({ ...draft, [key]: Number(e.target.value) || 0 })
                    }
                    className={inputCls}
                  />
                </div>
              ))}
            </div>
            <div>
              <label className={labelCls} htmlFor="edit-structure">
                Catatan struktur bab
              </label>
              <textarea
                id="edit-structure"
                value={draft.structureNotes}
                onChange={(e) =>
                  setDraft({ ...draft, structureNotes: e.target.value })
                }
                rows={3}
                className={`${inputCls} min-h-20 resize-y py-2`}
              />
            </div>
            <button
              onClick={saveEdit}
              disabled={savingEdit}
              className="inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-md bg-ink px-5 text-sm font-semibold text-white hover:bg-accent disabled:opacity-60"
            >
              {savingEdit ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <Save className="h-4 w-4" />
              )}
              Simpan Perubahan
            </button>
          </div>
        ) : null}
      </Modal>
      <ConfirmDialog
        open={pendingDeleteTemplate !== null}
        title="Hapus Pedoman"
        message={`Yakin ingin menghapus pedoman "${pendingDeleteTemplate?.campus_name ?? ""}"?`}
        confirmLabel="Hapus"
        onConfirm={() => void confirmDeleteTemplate()}
        onCancel={() => setPendingDeleteTemplate(null)}
      />
    </section>
  );
}
