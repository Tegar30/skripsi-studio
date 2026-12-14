"use client";

import Link from "next/link";
import {
  ArrowLeft,
  Save,
  BookOpen,
  ClipboardCheck,
  Download,
  FileText,
  Loader2,
  Sparkles,
  Check,
  Clock,
  Menu,
  X,
} from "lucide-react";
import { toRomanNumeral } from "@/lib/chapter-tree";
import type { Project, Chapter, SubChapterStatus } from "@/lib/types";

interface EditorHeaderProps {
  leftOpen: boolean;
  onToggleLeft: () => void;
  project: Project | null;
  activeChapter: Chapter | undefined;
  activeSubchapter: {
    id?: string;
    title: string;
    status?: SubChapterStatus;
  } | null;
  onChangeSubchapterStatus?: (status: SubChapterStatus) => void;
  saved: boolean;
  saveTime: string;
  blueprintStatus: { status: string };
  onSave: () => void;
  onOpenBlueprint: () => void;
  onOpenAudit: () => void;
  onExport: () => void;
  exporting: boolean;
  onOpenVersions: () => void;
  onPrintPreview: () => void;
  onToggleRight: () => void;
}

export function EditorHeader({
  leftOpen,
  onToggleLeft,
  project,
  activeChapter,
  activeSubchapter,
  onChangeSubchapterStatus,
  saved,
  saveTime,
  blueprintStatus,
  onSave,
  onOpenBlueprint,
  onOpenAudit,
  onExport,
  exporting,
  onOpenVersions,
  onPrintPreview,
  onToggleRight,
}: EditorHeaderProps) {
  return (
    <header className="flex min-h-14 shrink-0 items-center justify-between gap-2 border-b border-line bg-paper px-2 sm:gap-3 sm:px-5">
      <div className="flex min-w-0 flex-1 items-center gap-2">
        <button
          onClick={onToggleLeft}
          className="flex h-11 w-11 shrink-0 items-center justify-center rounded-md text-muted hover:bg-accent-soft hover:text-ink sm:h-9 sm:w-9 lg:hidden"
          aria-label="Navigasi bab"
        >
          {leftOpen ? <X className="h-4 w-4" /> : <Menu className="h-4 w-4" />}
        </button>
        <Link
          href="/dashboard"
          className="hidden h-11 w-11 shrink-0 items-center justify-center rounded-md text-muted hover:bg-accent-soft hover:text-ink sm:flex sm:h-9 sm:w-9"
          aria-label="Kembali ke dasbor"
        >
          <ArrowLeft className="h-4 w-4" />
        </Link>
        <div className="hidden h-5 w-px shrink-0 bg-line sm:block" />
        <div className="min-w-0 flex-1">
          <h1 className="truncate text-sm font-semibold text-ink sm:text-base">
            {project?.title || "Proyek"}
          </h1>
          <div className="hidden items-center gap-2 text-xs text-muted sm:flex">
            <p className="truncate">
              {activeChapter
                ? `BAB ${toRomanNumeral(activeChapter.chapter_number)}`
                : "BAB I"}{" "}
              · {activeSubchapter?.title || "Latar Belakang"}
            </p>
            {activeSubchapter && onChangeSubchapterStatus && (
              <select
                aria-label="Status sub-bab"
                value={activeSubchapter.status ?? "draf"}
                onChange={(e) =>
                  onChangeSubchapterStatus(e.target.value as SubChapterStatus)
                }
                className={`rounded-full border px-2 py-0.5 text-[11px] font-semibold focus:outline-none focus-visible:ring-2 focus-visible:ring-accent/30 ${
                  activeSubchapter.status === "disetujui"
                    ? "border-emerald-500/30 bg-emerald-500/15 text-emerald-700 dark:text-emerald-300"
                    : activeSubchapter.status === "revisi"
                      ? "border-amber-500/30 bg-amber-500/15 text-amber-700 dark:text-amber-300"
                      : "border-line bg-canvas text-muted"
                }`}
              >
                <option value="draf">Draf</option>
                <option value="revisi">Revisi</option>
                <option value="disetujui">Disetujui</option>
              </select>
            )}
          </div>
        </div>
      </div>

      <div className="flex shrink-0 items-center gap-1.5 sm:gap-2">
        <span
          className={`hidden items-center gap-1.5 text-xs md:inline-flex ${saved ? "text-accent" : "text-amber-700"}`}
        >
          {saved ? (
            <Check className="h-3.5 w-3.5" />
          ) : (
            <Clock className="h-3.5 w-3.5" />
          )}
          {saved
            ? saveTime
              ? `Tersimpan ${saveTime}`
              : "Tersimpan"
            : "Belum disimpan"}
        </span>
        <button
          type="button"
          onClick={onOpenBlueprint}
          className="inline-flex min-h-11 min-w-11 items-center justify-center gap-1.5 rounded-md border border-line bg-paper px-2.5 text-sm font-medium text-ink hover:border-accent hover:text-accent sm:min-h-9 sm:min-w-0 sm:px-3"
          title="Buka Research Blueprint"
        >
          <BookOpen className="h-4 w-4 text-accent" />
          <span className="hidden sm:inline">Blueprint</span>
          <span
            className={`hidden rounded-full px-1.5 py-0.5 text-[10px] font-semibold sm:inline-block ${
              blueprintStatus.status === "lengkap"
                ? "bg-emerald-500/15 text-emerald-700 dark:text-emerald-300"
                : "bg-amber-500/15 text-amber-700 dark:text-amber-300"
            }`}
          >
            {blueprintStatus.status === "lengkap" ? "Lengkap" : "Belum Diisi"}
          </span>
        </button>
        <button
          type="button"
          onClick={onOpenVersions}
          className="inline-flex min-h-11 min-w-11 items-center justify-center gap-1.5 rounded-md border border-line bg-paper px-2.5 text-sm font-medium text-ink hover:border-accent hover:text-accent sm:min-h-9 sm:min-w-0 sm:px-3"
          title="Riwayat versi"
        >
          <Clock className="h-4 w-4" aria-hidden="true" />
          <span className="hidden sm:inline">Riwayat</span>
        </button>
        <button
          onClick={onSave}
          className="inline-flex min-h-11 min-w-11 items-center justify-center gap-1.5 rounded-md border border-line bg-paper px-2.5 text-sm font-medium text-ink hover:border-accent hover:text-accent sm:min-h-9 sm:min-w-0 sm:px-3"
        >
          <Save className="h-4 w-4" />
          <span className="hidden sm:inline">Simpan</span>
        </button>
        <button
          onClick={onOpenAudit}
          className="hidden min-h-11 min-w-11 items-center justify-center gap-1.5 rounded-md border border-line bg-paper px-2.5 text-sm font-medium text-ink hover:border-accent hover:text-accent sm:inline-flex sm:min-h-9 sm:min-w-0 sm:px-3"
          title="Audit Kelayakan Pra-Ekspor"
        >
          <ClipboardCheck className="h-4 w-4" />
          <span className="hidden md:inline">Audit Naskah</span>
        </button>
        <button
          onClick={onPrintPreview}
          disabled={exporting}
          className="hidden min-h-11 min-w-11 items-center justify-center gap-1.5 rounded-md border border-line bg-paper px-2.5 text-sm font-medium text-ink hover:border-accent hover:text-accent sm:inline-flex sm:min-h-9 sm:min-w-0 sm:px-3"
          title="Pratinjau cetak / simpan PDF"
        >
          <FileText className="h-4 w-4" aria-hidden="true" />
          <span className="hidden md:inline">Pratinjau</span>
        </button>
        <button
          onClick={onExport}
          disabled={exporting}
          className="inline-flex min-h-11 min-w-11 items-center justify-center gap-1.5 rounded-md bg-ink px-2.5 text-sm font-semibold text-white hover:bg-accent disabled:opacity-50 sm:min-h-9 sm:min-w-0 sm:px-4"
          aria-label="Ekspor DOCX"
        >
          {exporting ? (
            <Loader2 className="h-4 w-4 animate-spin" />
          ) : (
            <Download className="h-4 w-4" />
          )}
          <span className="hidden sm:inline">Ekspor DOCX</span>
        </button>
        <button
          onClick={onToggleRight}
          className="flex h-11 w-11 items-center justify-center rounded-md text-muted hover:bg-accent-soft hover:text-ink sm:h-9 sm:w-9 xl:hidden"
          aria-label="Asisten AI"
        >
          <Sparkles className="h-4 w-4" />
        </button>
      </div>
    </header>
  );
}
