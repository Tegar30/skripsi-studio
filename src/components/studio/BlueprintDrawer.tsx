"use client";

import { useEffect, useMemo, useState } from "react";
import {
  BookOpen,
  CheckCircle2,
  AlertCircle,
  Loader2,
  Save,
  X,
  Sparkles,
  RefreshCw,
} from "lucide-react";
import {
  evaluateBlueprintStatus,
  getBlueprintMethodGroup,
  normalizeResearchBlueprint,
  type ResearchBlueprint,
} from "@/lib/research-blueprint";
import {
  applyApprovedBlueprintSync,
  computeBlueprintDiff,
  type BlueprintFieldDiff,
  type BlueprintSyncKey,
} from "@/lib/research-blueprint-sync";

interface BlueprintDrawerProps {
  open: boolean;
  onClose: () => void;
  projectTitle: string;
  method: string;
  initialBlueprint:
    ResearchBlueprint | Record<string, unknown> | null | undefined;
  saving: boolean;
  onSave: (blueprint: ResearchBlueprint) => Promise<void> | void;
  draftOverride?: ResearchBlueprint | null;
  onGenerateDraft?: () => Promise<ResearchBlueprint | null>;
  onSyncFromChapter?: () => Promise<Record<string, unknown> | null>;
  activeChapterLabel?: string;
}

function linesToArray(value: string): string[] {
  return value
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter((line) => line.length > 0);
}

function arrayToLines(items: string[]): string {
  return items.join("\n");
}

export default function BlueprintDrawer({
  open,
  onClose,
  projectTitle,
  method,
  initialBlueprint,
  saving,
  onSave,
  draftOverride,
  onGenerateDraft,
  onSyncFromChapter,
  activeChapterLabel,
}: BlueprintDrawerProps) {
  const [draft, setDraft] = useState<ResearchBlueprint>(() =>
    normalizeResearchBlueprint(initialBlueprint, method)
  );
  const [rumusanText, setRumusanText] = useState("");
  const [tujuanText, setTujuanText] = useState("");
  const [teoriText, setTeoriText] = useState("");
  const [hipotesisText, setHipotesisText] = useState("");
  const [temuanText, setTemuanText] = useState("");
  const [batasanText, setBatasanText] = useState("");
  const [ringkasanBab, setRingkasanBab] = useState<Record<string, string>>({});
  const [aiBusy, setAiBusy] = useState<"draft" | "sync" | null>(null);
  const [syncMessage, setSyncMessage] = useState("");
  const [pendingProposed, setPendingProposed] = useState<Record<
    string,
    unknown
  > | null>(null);
  const [pendingDiffs, setPendingDiffs] = useState<BlueprintFieldDiff[]>([]);
  const [selectedSyncKeys, setSelectedSyncKeys] = useState<
    Set<BlueprintSyncKey>
  >(new Set());

  const applyBlueprintToForm = (bp: ResearchBlueprint) => {
    setDraft(bp);
    setRumusanText(arrayToLines(bp.rumusanMasalah));
    setTujuanText(arrayToLines(bp.tujuanPenelitian));
    setTeoriText(arrayToLines(bp.kerangkaTeori));
    setHipotesisText(arrayToLines(bp.hipotesis));
    setTemuanText(arrayToLines(bp.ringkasanTemuan));
    setBatasanText(arrayToLines(bp.batasanKlaim ?? []));
    setRingkasanBab({ ...(bp.ringkasanBab ?? {}) });
  };

  useEffect(() => {
    if (!open) return;
    let cancelled = false;
    const source = draftOverride ?? initialBlueprint;
    const normalized = normalizeResearchBlueprint(source, method);
    queueMicrotask(() => {
      if (cancelled) return;
      applyBlueprintToForm(normalized);
      setSyncMessage(
        draftOverride
          ? "Draf Blueprint dibuat oleh AI. Periksa lalu klik Simpan Blueprint."
          : ""
      );
      setPendingProposed(null);
      setPendingDiffs([]);
      setSelectedSyncKeys(new Set());
    });
    return () => {
      cancelled = true;
    };
  }, [open, initialBlueprint, draftOverride, method]);

  const liveBlueprint: ResearchBlueprint = useMemo(
    () => ({
      ...draft,
      rumusanMasalah: linesToArray(rumusanText),
      tujuanPenelitian: linesToArray(tujuanText),
      kerangkaTeori: linesToArray(teoriText),
      hipotesis: linesToArray(hipotesisText),
      ringkasanTemuan: linesToArray(temuanText),
      batasanKlaim: linesToArray(batasanText),
      ringkasanBab,
    }),
    [
      draft,
      rumusanText,
      tujuanText,
      teoriText,
      hipotesisText,
      temuanText,
      batasanText,
      ringkasanBab,
    ]
  );

  const methodGroup = useMemo(
    () => getBlueprintMethodGroup(draft.metodePenelitian || method),
    [draft.metodePenelitian, method]
  );

  const status = useMemo(
    () => evaluateBlueprintStatus(liveBlueprint, method),
    [liveBlueprint, method]
  );

  if (!open) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = normalizeResearchBlueprint(liveBlueprint, method);
    await onSave(cleaned);
  };

  return (
    <div
      className="fixed inset-0 z-50 flex justify-end bg-black/40 backdrop-blur-[1px]"
      role="dialog"
      aria-modal="true"
      aria-labelledby="blueprint-drawer-title"
    >
      <div
        className="fixed inset-0"
        aria-hidden="true"
        onClick={() => {
          if (!saving) onClose();
        }}
      />

      <aside className="relative z-10 flex h-full w-full max-w-xl flex-col border-l border-line bg-paper shadow-2xl">
        {/* Header */}
        <div className="flex shrink-0 items-start justify-between gap-3 border-b border-line px-5 py-4">
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <BookOpen className="h-4 w-4 text-accent" />
              <h2
                id="blueprint-drawer-title"
                className="text-base font-bold text-ink"
              >
                Research Blueprint
              </h2>
              <span
                className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-semibold ${
                  status.status === "lengkap"
                    ? "bg-emerald-500/15 text-emerald-700 dark:text-emerald-300"
                    : "bg-amber-500/15 text-amber-700 dark:text-amber-300"
                }`}
              >
                {status.status === "lengkap" ? (
                  <>
                    <CheckCircle2 className="h-3 w-3" />
                    Lengkap ({status.filledCount}/{status.totalRequired})
                  </>
                ) : (
                  <>
                    <AlertCircle className="h-3 w-3" />
                    Belum Diisi ({status.filledCount}/{status.totalRequired})
                  </>
                )}
              </span>
            </div>
            <p className="mt-0.5 truncate text-xs text-muted">
              Source of Truth lintas bab untuk{" "}
              <span className="font-medium text-ink">
                {projectTitle || "Proyek"}
              </span>
            </p>
          </div>

          <button
            type="button"
            onClick={onClose}
            disabled={saving}
            className="flex h-8 w-8 shrink-0 items-center justify-center rounded-md text-muted hover:bg-accent-soft hover:text-ink disabled:opacity-50"
            aria-label="Tutup panel Research Blueprint"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Action Bar (Draft AI & Sync from Chapter) */}
        {(onGenerateDraft || onSyncFromChapter) && (
          <div className="flex shrink-0 flex-wrap items-center gap-2 border-b border-line bg-canvas px-5 py-2.5">
            {onGenerateDraft && (
              <button
                type="button"
                disabled={saving || aiBusy !== null}
                onClick={async () => {
                  setAiBusy("draft");
                  setSyncMessage("");
                  try {
                    const generated = await onGenerateDraft();
                    if (generated) {
                      applyBlueprintToForm(
                        normalizeResearchBlueprint(generated, method)
                      );
                      setSyncMessage(
                        "Draf Blueprint dibuat oleh AI. Periksa lalu klik Simpan Blueprint."
                      );
                    }
                  } finally {
                    setAiBusy(null);
                  }
                }}
                className="inline-flex min-h-8 items-center gap-1.5 rounded-md border border-accent/40 bg-paper px-3 text-xs font-semibold text-accent hover:border-accent disabled:opacity-50"
              >
                {aiBusy === "draft" ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <Sparkles className="h-3.5 w-3.5" />
                )}
                Generate Draft AI
              </button>
            )}
            {onSyncFromChapter && (
              <button
                type="button"
                disabled={saving || aiBusy !== null}
                onClick={async () => {
                  setAiBusy("sync");
                  setSyncMessage("");
                  try {
                    const proposed = await onSyncFromChapter();
                    if (!proposed) return;
                    const diffs = computeBlueprintDiff(
                      liveBlueprint,
                      proposed,
                      method
                    );
                    if (diffs.length === 0) {
                      setPendingProposed(null);
                      setPendingDiffs([]);
                      setSyncMessage("Blueprint sudah selaras dengan bab ini.");
                    } else {
                      setPendingProposed(proposed);
                      setPendingDiffs(diffs);
                      setSelectedSyncKeys(new Set(diffs.map((d) => d.key)));
                    }
                  } finally {
                    setAiBusy(null);
                  }
                }}
                className="inline-flex min-h-8 items-center gap-1.5 rounded-md border border-line bg-paper px-3 text-xs font-semibold text-ink hover:border-accent hover:text-accent disabled:opacity-50"
              >
                {aiBusy === "sync" ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <RefreshCw className="h-3.5 w-3.5" />
                )}
                Sinkronkan dari {activeChapterLabel || "Bab Ini"}
              </button>
            )}
            {syncMessage && (
              <span className="text-[11px] font-medium text-accent">
                {syncMessage}
              </span>
            )}
          </div>
        )}

        {/* User-Approved Sync Diff Panel */}
        {pendingDiffs.length > 0 && pendingProposed && (
          <div className="shrink-0 space-y-2.5 border-b border-line bg-amber-500/10 px-5 py-3.5">
            <div className="flex items-center justify-between gap-2">
              <p className="text-xs font-bold text-ink">
                Tinjau Usulan Sinkronisasi ({pendingDiffs.length} perubahan)
              </p>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setPendingProposed(null);
                    setPendingDiffs([]);
                    setSelectedSyncKeys(new Set());
                  }}
                  className="rounded border border-line bg-paper px-2.5 py-1 text-[11px] font-semibold text-muted hover:text-ink"
                >
                  Batal
                </button>
                <button
                  type="button"
                  disabled={selectedSyncKeys.size === 0}
                  onClick={() => {
                    const merged = applyApprovedBlueprintSync(
                      liveBlueprint,
                      pendingProposed,
                      Array.from(selectedSyncKeys),
                      method
                    );
                    applyBlueprintToForm(merged);
                    setPendingProposed(null);
                    setPendingDiffs([]);
                    setSelectedSyncKeys(new Set());
                    setSyncMessage(
                      "Perubahan disetujui. Klik Simpan Blueprint untuk menyimpan ke proyek."
                    );
                  }}
                  className="rounded bg-ink px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-accent disabled:opacity-50"
                >
                  Setujui Perubahan ({selectedSyncKeys.size})
                </button>
              </div>
            </div>
            <div className="max-h-48 space-y-2 overflow-y-auto pr-1">
              {pendingDiffs.map((diff) => {
                const checked = selectedSyncKeys.has(diff.key);
                return (
                  <label
                    key={diff.key}
                    className="flex cursor-pointer items-start gap-2 rounded border border-line bg-paper p-2 text-xs"
                  >
                    <input
                      type="checkbox"
                      checked={checked}
                      onChange={() => {
                        setSelectedSyncKeys((prev) => {
                          const next = new Set(prev);
                          if (next.has(diff.key)) next.delete(diff.key);
                          else next.add(diff.key);
                          return next;
                        });
                      }}
                      className="mt-0.5 accent-accent"
                    />
                    <div className="min-w-0 flex-1 space-y-1">
                      <p className="font-semibold text-ink">{diff.label}</p>
                      <p className="line-clamp-2 text-[11px] text-muted">
                        <span className="font-semibold">Sebelum:</span>{" "}
                        {diff.before}
                      </p>
                      <p className="line-clamp-3 text-[11px] text-emerald-700 dark:text-emerald-300">
                        <span className="font-semibold">Usulan AI:</span>{" "}
                        {diff.after}
                      </p>
                    </div>
                  </label>
                );
              })}
            </div>
          </div>
        )}

        {/* Form Body */}
        <form onSubmit={handleSubmit} className="flex min-h-0 flex-1 flex-col">
          <div className="flex-1 space-y-6 overflow-y-auto px-5 py-5">
            {/* Inti Universal */}
            <section className="space-y-3">
              <div className="border-b border-line pb-1.5">
                <h3 className="text-xs font-bold uppercase tracking-wider text-muted">
                  Inti Penelitian (Universal)
                </h3>
              </div>

              <div>
                <label className="mb-1 block text-xs font-semibold text-ink">
                  Topik / Judul Kerja <span className="text-red-500">*</span>
                </label>
                <input
                  type="text"
                  value={draft.topik}
                  onChange={(e) =>
                    setDraft((d) => ({ ...d, topik: e.target.value }))
                  }
                  placeholder="Contoh: Pengaruh literasi digital terhadap adopsi AI pada UMKM"
                  className="w-full rounded-md border border-line bg-paper px-3 py-2 text-sm text-ink placeholder:text-muted/60 focus:border-accent focus:outline-none"
                />
              </div>

              <div>
                <label className="mb-1 block text-xs font-semibold text-ink">
                  Latar Belakang Singkat & Fenomena Masalah
                </label>
                <textarea
                  rows={3}
                  value={draft.latarBelakangSingkat}
                  onChange={(e) =>
                    setDraft((d) => ({
                      ...d,
                      latarBelakangSingkat: e.target.value,
                    }))
                  }
                  placeholder="Ringkasan kesenjangan fenomena, urgensi, dan celah penelitian…"
                  className="w-full rounded-md border border-line bg-paper px-3 py-2 text-sm text-ink placeholder:text-muted/60 focus-visible:border-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/20"
                />
              </div>

              <div>
                <label className="mb-1 block text-xs font-semibold text-ink">
                  Rumusan Masalah (satu per baris){" "}
                  <span className="text-red-500">*</span>
                </label>
                <textarea
                  rows={3}
                  value={rumusanText}
                  onChange={(e) => setRumusanText(e.target.value)}
                  placeholder={
                    "Apakah X berpengaruh positif terhadap Y?\nBagaimana peran Z memediasi X terhadap Y?"
                  }
                  className="w-full rounded-md border border-line bg-paper px-3 py-2 text-sm text-ink placeholder:text-muted/60 focus:border-accent focus:outline-none"
                />
              </div>

              <div>
                <label className="mb-1 block text-xs font-semibold text-ink">
                  Tujuan Penelitian (satu per baris){" "}
                  <span className="text-red-500">*</span>
                </label>
                <textarea
                  rows={3}
                  value={tujuanText}
                  onChange={(e) => setTujuanText(e.target.value)}
                  placeholder={
                    "Menganalisis pengaruh X terhadap Y.\nMengkaji peran mediasi Z."
                  }
                  className="w-full rounded-md border border-line bg-paper px-3 py-2 text-sm text-ink placeholder:text-muted/60 focus:border-accent focus:outline-none"
                />
              </div>

              <div className="grid gap-3 sm:grid-cols-2">
                <div>
                  <label className="mb-1 block text-xs font-semibold text-ink">
                    Metode Penelitian <span className="text-red-500">*</span>
                  </label>
                  <input
                    type="text"
                    value={draft.metodePenelitian}
                    onChange={(e) =>
                      setDraft((d) => ({
                        ...d,
                        metodePenelitian: e.target.value,
                      }))
                    }
                    placeholder="Kuantitatif / Kualitatif / Mixed Method / R&D"
                    className="w-full rounded-md border border-line bg-paper px-3 py-2 text-sm text-ink placeholder:text-muted/60 focus:border-accent focus:outline-none"
                  />
                </div>

                <div>
                  <label className="mb-1 block text-xs font-semibold text-ink">
                    Objek & Lokasi Penelitian
                  </label>
                  <input
                    type="text"
                    value={draft.objekLokasi}
                    onChange={(e) =>
                      setDraft((d) => ({ ...d, objekLokasi: e.target.value }))
                    }
                    placeholder="Contoh: UMKM Kuliner di Kota Bandung"
                    className="w-full rounded-md border border-line bg-paper px-3 py-2 text-sm text-ink placeholder:text-muted/60 focus:border-accent focus:outline-none"
                  />
                </div>
              </div>

              <div className="grid gap-3 sm:grid-cols-2">
                <div>
                  <label className="mb-1 block text-xs font-semibold text-ink">
                    Sumber Data & Populasi/Sampel
                  </label>
                  <input
                    type="text"
                    value={draft.sumberData}
                    onChange={(e) =>
                      setDraft((d) => ({ ...d, sumberData: e.target.value }))
                    }
                    placeholder="Data primer kuesioner (n=120) & BPS"
                    className="w-full rounded-md border border-line bg-paper px-3 py-2 text-sm text-ink placeholder:text-muted/60 focus:border-accent focus:outline-none"
                  />
                </div>

                <div>
                  <label className="mb-1 block text-xs font-semibold text-ink">
                    Teknik Analisis Data <span className="text-red-500">*</span>
                  </label>
                  <input
                    type="text"
                    value={draft.teknikAnalisis}
                    onChange={(e) =>
                      setDraft((d) => ({
                        ...d,
                        teknikAnalisis: e.target.value,
                      }))
                    }
                    placeholder="Contoh: Regresi Linear Berganda / SEM-PLS / Tematik"
                    className="w-full rounded-md border border-line bg-paper px-3 py-2 text-sm text-ink placeholder:text-muted/60 focus:border-accent focus:outline-none"
                  />
                </div>
              </div>

              <div>
                <label className="mb-1 block text-xs font-semibold text-ink">
                  Kerangka Teori Utama (satu per baris)
                </label>
                <textarea
                  rows={2}
                  value={teoriText}
                  onChange={(e) => setTeoriText(e.target.value)}
                  placeholder={
                    "Technology Acceptance Model (Davis, 1989)\nResource-Based View (Barney, 1991)"
                  }
                  className="w-full rounded-md border border-line bg-paper px-3 py-2 text-sm text-ink placeholder:text-muted/60 focus:border-accent focus:outline-none"
                />
              </div>
            </section>

            {/* Adaptif per Metode */}
            {(methodGroup === "quantitative" ||
              methodGroup === "mixed" ||
              methodGroup === "qualitative" ||
              methodGroup === "rnd") && (
              <section className="space-y-3">
                <div className="border-b border-line pb-1.5">
                  <h3 className="text-xs font-bold uppercase tracking-wider text-muted">
                    Khusus Metode (
                    {draft.metodePenelitian || method || "Adaptif"})
                  </h3>
                </div>

                {(methodGroup === "quantitative" ||
                  methodGroup === "mixed") && (
                  <>
                    <div className="grid gap-3 sm:grid-cols-2">
                      <div>
                        <label className="mb-1 block text-xs font-semibold text-ink">
                          Variabel Independen (X){" "}
                          <span className="text-red-500">*</span>
                        </label>
                        <input
                          type="text"
                          value={draft.variabel.independen}
                          onChange={(e) =>
                            setDraft((d) => ({
                              ...d,
                              variabel: {
                                ...d.variabel,
                                independen: e.target.value,
                              },
                            }))
                          }
                          placeholder="Contoh: Literasi Digital (X1), Dukungan Pimpinan (X2)"
                          className="w-full rounded-md border border-line bg-paper px-3 py-2 text-sm text-ink placeholder:text-muted/60 focus:border-accent focus:outline-none"
                        />
                      </div>

                      <div>
                        <label className="mb-1 block text-xs font-semibold text-ink">
                          Variabel Dependen (Y){" "}
                          <span className="text-red-500">*</span>
                        </label>
                        <input
                          type="text"
                          value={draft.variabel.dependen}
                          onChange={(e) =>
                            setDraft((d) => ({
                              ...d,
                              variabel: {
                                ...d.variabel,
                                dependen: e.target.value,
                              },
                            }))
                          }
                          placeholder="Contoh: Adopsi AI (Y)"
                          className="w-full rounded-md border border-line bg-paper px-3 py-2 text-sm text-ink placeholder:text-muted/60 focus:border-accent focus:outline-none"
                        />
                      </div>
                    </div>

                    <div>
                      <label className="mb-1 block text-xs font-semibold text-ink">
                        Variabel Intervening / Moderasi (Opsional)
                      </label>
                      <input
                        type="text"
                        value={draft.variabel.intervening}
                        onChange={(e) =>
                          setDraft((d) => ({
                            ...d,
                            variabel: {
                              ...d.variabel,
                              intervening: e.target.value,
                            },
                          }))
                        }
                        placeholder="Contoh: Kesiapan Organisasi (Z)"
                        className="w-full rounded-md border border-line bg-paper px-3 py-2 text-sm text-ink placeholder:text-muted/60 focus:border-accent focus:outline-none"
                      />
                    </div>

                    <div>
                      <label className="mb-1 block text-xs font-semibold text-ink">
                        Daftar Hipotesis (satu per baris)
                      </label>
                      <textarea
                        rows={2}
                        value={hipotesisText}
                        onChange={(e) => setHipotesisText(e.target.value)}
                        placeholder={
                          "H1: X1 berpengaruh positif dan signifikan terhadap Y.\nH2: X2 berpengaruh positif dan signifikan terhadap Y."
                        }
                        className="w-full rounded-md border border-line bg-paper px-3 py-2 text-sm text-ink placeholder:text-muted/60 focus:border-accent focus:outline-none"
                      />
                    </div>
                  </>
                )}

                {(methodGroup === "qualitative" || methodGroup === "mixed") && (
                  <>
                    <div>
                      <label className="mb-1 block text-xs font-semibold text-ink">
                        Fokus Penelitian <span className="text-red-500">*</span>
                      </label>
                      <textarea
                        rows={2}
                        value={draft.fokusPenelitian}
                        onChange={(e) =>
                          setDraft((d) => ({
                            ...d,
                            fokusPenelitian: e.target.value,
                          }))
                        }
                        placeholder="Batasan fokus fenomena yang didalami…"
                        className="w-full rounded-md border border-line bg-paper px-3 py-2 text-sm text-ink placeholder:text-muted/60 focus-visible:border-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/20"
                      />
                    </div>

                    <div>
                      <label className="mb-1 block text-xs font-semibold text-ink">
                        Informan / Partisipan Kunci
                      </label>
                      <input
                        type="text"
                        value={draft.informan}
                        onChange={(e) =>
                          setDraft((d) => ({ ...d, informan: e.target.value }))
                        }
                        placeholder="Contoh: 5 pemilik UMKM, 2 pendamping dinas koperasi"
                        className="w-full rounded-md border border-line bg-paper px-3 py-2 text-sm text-ink placeholder:text-muted/60 focus-visible:border-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/20"
                      />
                    </div>
                  </>
                )}

                {methodGroup === "rnd" && (
                  <>
                    <div>
                      <label className="mb-1 block text-xs font-semibold text-ink">
                        Produk / Prototipe Target{" "}
                        <span className="text-red-500">*</span>
                      </label>
                      <input
                        type="text"
                        value={draft.produkTarget}
                        onChange={(e) =>
                          setDraft((d) => ({
                            ...d,
                            produkTarget: e.target.value,
                          }))
                        }
                        placeholder="Contoh: Modul pembelajaran interaktif berbasis AR"
                        className="w-full rounded-md border border-line bg-paper px-3 py-2 text-sm text-ink placeholder:text-muted/60 focus-visible:border-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/20"
                      />
                    </div>

                    <div>
                      <label className="mb-1 block text-xs font-semibold text-ink">
                        Model Pengembangan
                      </label>
                      <input
                        type="text"
                        value={draft.modelPengembangan}
                        onChange={(e) =>
                          setDraft((d) => ({
                            ...d,
                            modelPengembangan: e.target.value,
                          }))
                        }
                        placeholder="Contoh: ADDIE / Borg & Gall / 4D"
                        className="w-full rounded-md border border-line bg-paper px-3 py-2 text-sm text-ink placeholder:text-muted/60 focus-visible:border-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/20"
                      />
                    </div>
                  </>
                )}
              </section>
            )}

            {/* Tahap Hasil (Bab 4-5) */}
            <section className="space-y-3">
              <div className="border-b border-line pb-1.5">
                <h3 className="text-xs font-bold uppercase tracking-wider text-muted">
                  Ringkasan Temuan (Bab 4–5 · Opsional)
                </h3>
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold text-ink">
                  Temuan Utama (satu per baris)
                </label>
                <textarea
                  rows={3}
                  value={temuanText}
                  onChange={(e) => setTemuanText(e.target.value)}
                  placeholder="Isi setelah olah data selesai agar Bab 4 dan Bab 5 selalu merujuk hasil yang sama…"
                  className="w-full rounded-md border border-line bg-paper px-3 py-2 text-sm text-ink placeholder:text-muted/60 focus-visible:border-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/20"
                />
              </div>
            </section>

            {/* Batasan Klaim & Ringkasan Bab */}
            <section className="space-y-3">
              <div className="border-b border-line pb-1.5">
                <h3 className="text-xs font-bold uppercase tracking-wider text-muted">
                  Batasan Klaim &amp; Ringkasan Bab (Opsional)
                </h3>
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold text-ink">
                  Batasan Klaim (satu per baris)
                </label>
                <textarea
                  rows={2}
                  value={batasanText}
                  onChange={(e) => setBatasanText(e.target.value)}
                  placeholder="Contoh: Temuan terbatas pada wilayah studi; tidak digeneralisasi ke skala nasional."
                  className="w-full rounded-md border border-line bg-paper px-3 py-2 text-sm text-ink placeholder:text-muted/60 focus-visible:border-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/20"
                />
              </div>
              <div className="space-y-2">
                <div>
                  <span className="block text-xs font-semibold text-ink">
                    Ringkasan Bab
                  </span>
                  <p className="text-[11px] text-muted">
                    Ringkasan bab sebelumnya otomatis dijadikan konteks saat AI
                    menulis bab berikutnya.
                  </p>
                </div>
                {(
                  [
                    ["1", "BAB I"],
                    ["2", "BAB II"],
                    ["3", "BAB III"],
                    ["4", "BAB IV"],
                    ["5", "BAB V"],
                  ] as const
                ).map(([key, label]) => (
                  <div key={key}>
                    <label className="mb-1 block text-[11px] font-semibold text-muted">
                      {label}
                    </label>
                    <textarea
                      rows={2}
                      value={ringkasanBab[key] ?? ""}
                      onChange={(e) =>
                        setRingkasanBab((prev) => ({
                          ...prev,
                          [key]: e.target.value,
                        }))
                      }
                      placeholder={`Ringkasan singkat isi ${label}…`}
                      className="w-full rounded-md border border-line bg-paper px-3 py-1.5 text-sm text-ink placeholder:text-muted/60 focus-visible:border-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/20"
                    />
                  </div>
                ))}
              </div>
            </section>
          </div>

          {/* Footer */}
          <div className="flex shrink-0 items-center justify-between gap-3 border-t border-line bg-paper px-5 py-3.5">
            <p className="text-xs text-muted">
              AI tidak akan mengubah Blueprint tanpa persetujuan Anda.
            </p>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={onClose}
                disabled={saving}
                className="inline-flex min-h-9 items-center rounded-md border border-line bg-paper px-3.5 text-sm font-medium text-ink hover:border-accent hover:text-accent disabled:opacity-50"
              >
                Batal
              </button>
              <button
                type="submit"
                disabled={saving}
                className="inline-flex min-h-9 items-center gap-1.5 rounded-md bg-ink px-4 text-sm font-semibold text-white hover:bg-accent disabled:opacity-50"
              >
                {saving ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <Save className="h-4 w-4" />
                )}
                Simpan Blueprint
              </button>
            </div>
          </div>
        </form>
      </aside>
    </div>
  );
}
