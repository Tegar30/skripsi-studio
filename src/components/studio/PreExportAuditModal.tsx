"use client";

import {
  AlertTriangle,
  CheckCircle2,
  Download,
  Loader2,
  ShieldAlert,
  X,
} from "lucide-react";
import type { PreExportAuditReport } from "@/lib/pre-export-audit";

interface PreExportAuditModalProps {
  open: boolean;
  report: PreExportAuditReport | null;
  exporting: boolean;
  onClose: () => void;
  onConfirmExport: () => void;
}

export default function PreExportAuditModal({
  open,
  report,
  exporting,
  onClose,
  onConfirmExport,
}: PreExportAuditModalProps) {
  if (!open || !report) return null;

  const scoreTone =
    report.criticalCount > 0
      ? "text-red-700 bg-red-50 border-red-200"
      : report.warningCount > 0
        ? "text-amber-700 bg-amber-50 border-amber-200"
        : "text-emerald-700 bg-emerald-50 border-emerald-200";

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4 backdrop-blur-[1px]"
      role="dialog"
      aria-modal="true"
      aria-labelledby="pre-export-audit-title"
    >
      <div className="flex max-h-[88dvh] w-full max-w-2xl flex-col overflow-hidden rounded-xl border border-line bg-paper shadow-xl">
        {/* Header */}
        <div className="flex items-center justify-between border-b border-line px-5 py-4">
          <div>
            <h2
              id="pre-export-audit-title"
              className="text-base font-semibold text-ink"
            >
              Audit Kelayakan Pra-Ekspor
            </h2>
            <p className="text-xs text-muted">
              Pemeriksaan otomatis kelengkapan naskah, cover, sitasi,
              tabel/gambar, dan Research Blueprint.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-md p-1.5 text-muted hover:bg-canvas hover:text-ink"
            aria-label="Tutup audit"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 space-y-4 overflow-y-auto px-5 py-4">
          {/* Score & Quick Stats */}
          <div
            className={`flex flex-wrap items-center justify-between gap-3 rounded-lg border px-4 py-3 ${scoreTone}`}
          >
            <div>
              <div className="text-xs font-medium uppercase tracking-wide opacity-80">
                Skor Kesiapan Naskah
              </div>
              <div className="text-2xl font-bold tabular-nums">
                {report.score} / 100
              </div>
            </div>
            <div className="flex flex-wrap gap-2 text-xs font-semibold">
              <span className="rounded-full bg-white/80 px-2.5 py-1 text-red-700">
                {report.criticalCount} Kritis
              </span>
              <span className="rounded-full bg-white/80 px-2.5 py-1 text-amber-700">
                {report.warningCount} Peringatan
              </span>
              <span className="rounded-full bg-white/80 px-2.5 py-1 text-emerald-700">
                {report.okCount} Siap
              </span>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-2 text-xs sm:grid-cols-5">
            <div className="rounded-md border border-line bg-canvas px-3 py-2">
              <div className="text-muted">Total Kata</div>
              <div className="font-semibold text-ink tabular-nums">
                {report.stats.totalWords.toLocaleString("id-ID")}
              </div>
            </div>
            <div className="rounded-md border border-line bg-canvas px-3 py-2">
              <div className="text-muted">Bab Terisi</div>
              <div className="font-semibold text-ink tabular-nums">
                {report.stats.filledChapters}/{report.stats.totalChapters}
              </div>
            </div>
            <div className="rounded-md border border-line bg-canvas px-3 py-2">
              <div className="text-muted">Tabel (nyata)</div>
              <div className="font-semibold text-ink tabular-nums">
                {report.stats.tablesCount}
              </div>
            </div>
            <div className="rounded-md border border-line bg-canvas px-3 py-2">
              <div className="text-muted">Gambar</div>
              <div className="font-semibold text-ink tabular-nums">
                {report.stats.figuresCount}
              </div>
            </div>
            <div className="rounded-md border border-line bg-canvas px-3 py-2">
              <div className="text-muted">Referensi</div>
              <div className="font-semibold text-ink tabular-nums">
                {report.stats.referencesCount}
              </div>
            </div>
          </div>

          {/* Items */}
          <ul className="space-y-2">
            {report.items.map((item) => {
              const Icon =
                item.severity === "critical"
                  ? ShieldAlert
                  : item.severity === "warning"
                    ? AlertTriangle
                    : CheckCircle2;
              const badgeCls =
                item.severity === "critical"
                  ? "border-red-200 bg-red-50/70 text-red-900"
                  : item.severity === "warning"
                    ? "border-amber-200 bg-amber-50/70 text-amber-900"
                    : "border-emerald-200 bg-emerald-50/60 text-emerald-900";
              const iconCls =
                item.severity === "critical"
                  ? "text-red-600"
                  : item.severity === "warning"
                    ? "text-amber-600"
                    : "text-emerald-600";

              return (
                <li
                  key={item.id}
                  className={`flex items-start gap-2.5 rounded-lg border px-3.5 py-2.5 text-sm ${badgeCls}`}
                >
                  <Icon className={`mt-0.5 h-4 w-4 shrink-0 ${iconCls}`} />
                  <div className="min-w-0">
                    <div className="font-medium">{item.title}</div>
                    <p className="mt-0.5 text-xs opacity-90">{item.detail}</p>
                  </div>
                </li>
              );
            })}
          </ul>
        </div>

        {/* Footer */}
        <div className="flex items-center justify-end gap-2 border-t border-line bg-canvas px-5 py-3">
          <button
            type="button"
            onClick={onClose}
            className="inline-flex min-h-9 items-center rounded-md border border-line bg-paper px-3.5 text-sm font-medium text-ink hover:border-accent"
          >
            Tutup
          </button>
          <button
            type="button"
            onClick={onConfirmExport}
            disabled={exporting}
            className="inline-flex min-h-9 items-center gap-1.5 rounded-md bg-ink px-4 text-sm font-semibold text-white hover:bg-accent disabled:opacity-50"
          >
            {exporting ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <Download className="h-4 w-4" />
            )}
            <span>
              {report.criticalCount > 0 || report.warningCount > 0
                ? "Tetap Ekspor DOCX"
                : "Ekspor DOCX"}
            </span>
          </button>
        </div>
      </div>
    </div>
  );
}
