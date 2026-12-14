"use client";

import { Suspense, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import {
  Sparkles,
  X,
  FileText,
  BookOpen,
  Loader2,
  Check,
  Upload,
  Trash2,
  Undo2,
  Download,
  Search,
} from "lucide-react";
import {
  loadProject,
  saveProject,
  loadChapterContent,
  saveChapterContent,
} from "@/lib/project-store";
import {
  getDefaultChapters,
  toRomanNumeral,
  mergeChapterContent,
  extractSubchapterContent,
} from "@/lib/chapter-tree";
import {
  useReferences,
  readRefSettings,
  type RefSettings,
  type ReferenceSourceType,
} from "./hooks/useReferences";
import { useBlueprintSync } from "./hooks/useBlueprintSync";
import { useAiGeneration } from "./hooks/useAiGeneration";
import type { Project, Chapter, SubChapterStatus } from "@/lib/types";
import {
  WordEditor,
  type WordEditorHandle,
  type FullScrollSection,
} from "@/components/studio/WordEditor";
import {
  syncFullDocSectionsAsync,
  updateFullDocSection as updateFullDocSectionPure,
} from "@/lib/full-doc-sync";
import BlueprintDrawer from "@/components/studio/BlueprintDrawer";
import { ChapterSidebar } from "@/components/studio/ChapterSidebar";
import { EditorHeader } from "@/components/studio/EditorHeader";
import { FormatModal } from "@/components/studio/FormatModal";
import PreExportAuditModal from "@/components/studio/PreExportAuditModal";
import type { PreExportAuditReport } from "@/lib/pre-export-audit";
import { runPreExportAudit } from "@/lib/pre-export-audit";
import {
  makeVersion,
  parseVersions,
  prependVersion,
  type ProjectVersion,
} from "@/lib/p2p3-pure";
import { academicTextToHtml, htmlToAcademicText } from "@/lib/rich-text";
import { parseCsvRows, rowsToTableHtml } from "@/lib/csv-table-parser";
import {
  parseLayoutPreferences,
  type LayoutPreferences,
} from "@/lib/preferences";
import ConfirmDialog from "@/components/ui/ConfirmDialog";
import Select from "@/components/ui/Select";

const REF_ORIGINS = [
  "Campuran",
  "Dalam negeri",
  "Luar negeri",
  "Nasional",
  "Internasional",
];
const REF_SOURCES = ["Umum", "Terindeks Sinta", "Terindeks Scopus"];
const REF_LANGUAGES = ["Indonesia", "Inggris", "Indonesia + Inggris"];

function safeHttpUrl(raw?: string | null): string | null {
  if (!raw) return null;
  try {
    const u = new URL(raw);
    return u.protocol === "http:" || u.protocol === "https:"
      ? u.toString()
      : null;
  } catch {
    return null;
  }
}

function EditorContent() {
  const params = useParams();
  const projectId = params.projectId as string;

  const wordEditorRef = useRef<WordEditorHandle>(null);
  const loadedChapterRef = useRef<string | null>(null);

  const [project, setProject] = useState<Project | null>(null);
  const projectRef = useRef<Project | null>(null);
  useEffect(() => {
    projectRef.current = project;
  }, [project]);
  const [chapters, setChapters] = useState<Chapter[]>(getDefaultChapters());
  const [activeChapterId, setActiveChapterId] = useState("1.1");
  const [content, setContent] = useState("");
  const [loading, setLoading] = useState(true);
  const [leftOpen, setLeftOpen] = useState(false);
  const [rightOpen, setRightOpen] = useState(false);
  const [saved, setSaved] = useState(true);
  const [saveTime, setSaveTime] = useState("");
  const [exporting, setExporting] = useState(false);
  const [versions, setVersions] = useState<ProjectVersion[]>([]);
  const [versionsOpen, setVersionsOpen] = useState(false);
  const [citationPage, setCitationPage] = useState("");
  const [auditOpen, setAuditOpen] = useState(false);
  const [auditReport, setAuditReport] = useState<PreExportAuditReport | null>(
    null
  );
  const [formatOpen, setFormatOpen] = useState(false);
  const [fullDocSections, setFullDocSections] = useState<FullScrollSection[]>(
    []
  );

  const syncFullDocSections = async (
    chapterList: Chapter[],
    currentSubId: string,
    currentLiveText?: string
  ) => {
    const sections = await syncFullDocSectionsAsync(
      projectId,
      chapterList,
      currentSubId,
      currentLiveText || "",
      loadChapterContent
    );
    setFullDocSections(sections);
  };

  const updateFullDocSection = (subId: string, text: string) => {
    setFullDocSections((prev) => updateFullDocSectionPure(prev, subId, text));
  };

  const [layoutDraft, setLayoutDraft] = useState<LayoutPreferences>(
    parseLayoutPreferences(null)
  );

  const setEditorContent = (text: string) => {
    const html = academicTextToHtml(text);
    wordEditorRef.current?.setHtml(html);
  };

  const readEditorText = (): string => {
    if (wordEditorRef.current)
      return htmlToAcademicText(wordEditorRef.current.getHtml());
    return content;
  };

  useEffect(() => {
    let cancelled = false;
    async function init() {
      setLoading(true);
      const [proj] = await Promise.all([
        loadProject(projectId),
        // eslint-disable-next-line react-hooks/immutability
        refreshReferences(),
      ]);
      if (cancelled) return;
      if (proj) {
        setProject(proj);
        if (proj.chapters && proj.chapters.length > 0)
          setChapters(proj.chapters);
        // eslint-disable-next-line react-hooks/immutability
        setRefSettings(
          readRefSettings(proj.ref_settings, proj.sumber_referensi)
        );
        setLayoutDraft(parseLayoutPreferences(proj.layout_preferences));
      }
      const savedContent = await loadChapterContent(projectId, "1.1");
      const initialChapter = proj?.chapters?.find((ch) =>
        ch.subchapters.some((s) => s.id === "1.1")
      );
      const text =
        savedContent ||
        (initialChapter ? extractSubchapterContent(initialChapter, "1.1") : "");
      setContent(text);
      loadedChapterRef.current = null; // biarkan efek mengisi editor saat sudah ter-mount
      await syncFullDocSections(
        proj?.chapters && proj.chapters.length > 0 ? proj.chapters : chapters,
        "1.1",
        text
      );
      setLoading(false);
    }
    init();
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [projectId]);

  // Sinkronkan fullDocSections saat struktur bab/sub-bab berubah dari Daftar Isi.
  useEffect(() => {
    if (loading) return;
    let cancelled = false;
    queueMicrotask(() => {
      if (cancelled) return;
      void syncFullDocSections(chapters, activeChapterId, readEditorText());
    });
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [chapters]);

  // Tulis teks akademik ke editor hanya saat sub-bab berganti, bukan tiap ketikan.
  useEffect(() => {
    if (loading) return;
    if (loadedChapterRef.current === activeChapterId) return;
    setEditorContent(content);
    loadedChapterRef.current = activeChapterId;
  }, [activeChapterId, content, loading]);

  const activeChapter = chapters.find((ch) =>
    ch.subchapters.some((s) => s.id === activeChapterId)
  );
  const activeSubchapter = activeChapter?.subchapters.find(
    (s) => s.id === activeChapterId
  );
  const sectionLocked =
    Boolean(activeSubchapter?.locked) || Boolean(activeChapter?.is_locked);

  const markDirty = () => setSaved(false);

  const savingRef = useRef(false);
  const switchSeqRef = useRef(0);
  const autoSaveTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    if (saved) return;
    const onBeforeUnload = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = "";
    };
    window.addEventListener("beforeunload", onBeforeUnload);
    return () => window.removeEventListener("beforeunload", onBeforeUnload);
  }, [saved]);

  useEffect(() => {
    if (saved || sectionLocked || !project) return;
    if (autoSaveTimerRef.current) clearTimeout(autoSaveTimerRef.current);
    autoSaveTimerRef.current = setTimeout(() => {
      // eslint-disable-next-line react-hooks/immutability
      void handleSave();
    }, 3000);
    return () => {
      if (autoSaveTimerRef.current) clearTimeout(autoSaveTimerRef.current);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [saved, content, activeChapterId]);

  const versionsKey = `versions_${projectId}`;

  const snapshotVersion = (snap: Project) => {
    try {
      const next = prependVersion(
        parseVersions(localStorage.getItem(versionsKey)),
        makeVersion(JSON.stringify(snap), new Date().toISOString())
      );
      localStorage.setItem(versionsKey, JSON.stringify(next));
      setVersions(next);
    } catch {
      // penyimpanan lokal penuh/tidak tersedia: riwayat dilewati
    }
  };

  const openVersions = () => {
    try {
      setVersions(parseVersions(localStorage.getItem(versionsKey)));
    } catch {
      setVersions([]);
    }
    setVersionsOpen(true);
  };

  const restoreVersion = async (version: ProjectVersion) => {
    try {
      const snap = JSON.parse(version.snapshot) as Project;
      if (!snap?.chapters) return;
      const mergedProject = { ...projectRef.current, ...snap } as Project;
      setProject(mergedProject);
      setChapters(snap.chapters);
      await saveProject(mergedProject);
      setVersionsOpen(false);
    } catch {
      setAiError("Versi tidak dapat dipulihkan (data rusak).");
    }
  };

  const handlePrintPreview = async () => {
    if (!project) return;
    setExporting(true);
    try {
      const merged = await collectMergedChapters();
      const { buildPrintableHtml, openPrintPreview } =
        await import("@/lib/print-preview");
      openPrintPreview(
        buildPrintableHtml({ title: project.title || "Naskah" }, merged, {
          paperSize: layoutDraft.paper_size,
          fontFamily: layoutDraft.font_body,
        })
      );
    } finally {
      setExporting(false);
    }
  };

  const handleSave = async () => {
    if (savingRef.current) return;
    savingRef.current = true;
    try {
      const text = readEditorText();
      setContent(text);
      await saveChapterContent(projectId, activeChapterId, text);
      if (project && activeChapter) {
        const localContents: Record<string, string> = {};
        await Promise.all(
          activeChapter.subchapters.map(async (sub) => {
            localContents[sub.id] = await loadChapterContent(projectId, sub.id);
          })
        );

        const updatedChapters = chapters.map((ch) => {
          if (ch.id === activeChapter.id) {
            return {
              ...ch,
              content: mergeChapterContent(
                ch,
                activeChapterId,
                text,
                localContents
              ),
            };
          }
          return ch;
        });
        setChapters(updatedChapters);
        const updatedProject: Project = {
          ...project,
          chapters: updatedChapters,
          layout_preferences: layoutDraft as unknown as Record<string, unknown>,
        };
        setProject(updatedProject);
        await saveProject(updatedProject);
        snapshotVersion(updatedProject);
      } else if (project) {
        const updatedProject: Project = {
          ...project,
          layout_preferences: layoutDraft as unknown as Record<string, unknown>,
        };
        setProject(updatedProject);
        await saveProject(updatedProject);
      }
      setSaved(true);
      setSaveTime(
        new Date().toLocaleTimeString("id-ID", {
          hour: "2-digit",
          minute: "2-digit",
        })
      );
    } catch {
      setAiError("Gagal menyimpan perubahan. Periksa koneksi Anda.");
    } finally {
      savingRef.current = false;
    }
  };

  const {
    references,
    referenceBusy,
    referenceSearching,
    referenceError,
    referenceType,
    setReferenceType,
    refSettings,
    setRefSettings,
    showRefFilterEdit,
    setShowRefFilterEdit,
    pendingDeleteRefId,
    setPendingDeleteRefId,
    refreshReferences,
    handleReferenceSearch,
    handleReferenceUpload,
    handleReferenceDelete,
    confirmReferenceDelete,
  } = useReferences({
    projectId,
    project,
    activeChapter,
    activeSubchapter,
  });

  const {
    aiInstruction,
    setAiInstruction,
    aiLoading,
    aiError,
    setAiError,
    aiNotice,
    batchProgress,
    selectedText,
    setSelectedText,
    aiSnapshot,
    handleAutoWrite,
    handleWriteChapter,
    handleRevise,
    handleCancelAi,
    undoAi,
  } = useAiGeneration({
    projectId,
    project,
    chapters,
    setChapters,
    activeChapter,
    activeSubchapter,
    activeChapterId,
    sectionLocked,
    wordEditorRef,
    loadedChapterRef,
    setContent,
    markDirty,
    updateFullDocSection,
    refreshReferences,
    onSaveNow: handleSave,
  });

  const {
    blueprintOpen,
    setBlueprintOpen,
    blueprintSaving,
    pendingDraftBlueprint,
    setPendingDraftBlueprint,
    blueprintStatus,
    handleSaveBlueprint,
    handleGenerateBlueprintDraft,
    handleQuickDraftBlueprint,
    handleSyncBlueprintFromChapter,
  } = useBlueprintSync({
    projectId,
    project,
    setProject,
    chapters,
    activeChapter,
    activeChapterId,
    readEditorText,
    onSaved: (time) => {
      setSaved(true);
      setSaveTime(time);
    },
    onError: setAiError,
  });

  const collectMergedChapters = async () => {
    const liveText = readEditorText();
    await saveChapterContent(projectId, activeChapterId, liveText);
    return Promise.all(
      chapters.map(async (ch) => {
        const localContents: Record<string, string> = {};
        await Promise.all(
          ch.subchapters.map(async (sub) => {
            localContents[sub.id] =
              sub.id === activeChapterId
                ? liveText
                : await loadChapterContent(projectId, sub.id);
          })
        );
        return {
          ...ch,
          content: mergeChapterContent(
            ch,
            activeChapterId,
            liveText,
            localContents
          ),
        };
      })
    );
  };

  const executeDocxExport = async (mergedOverride?: Chapter[]) => {
    if (!project) return;
    setExporting(true);
    try {
      const merged = mergedOverride ?? (await collectMergedChapters());
      const docRefs = references.map((r) => ({
        authors: r.metadata?.authors,
        year: r.metadata?.year,
        title: r.metadata?.title,
        journal: r.metadata?.journal,
        doi: r.metadata?.doi,
        url:
          r.metadata?.url && !r.metadata.url.startsWith("virtual://")
            ? r.metadata.url
            : r.file_url?.startsWith("http")
              ? r.file_url
              : undefined,
      }));
      const { exportProjectToDocx } = await import("@/lib/exportDocx");
      await exportProjectToDocx(
        {
          ...project,
          layout_preferences: layoutDraft as unknown as Record<string, unknown>,
        },
        merged,
        undefined,
        docRefs
      );
      setAuditOpen(false);
    } finally {
      setExporting(false);
    }
  };

  const handleOpenAudit = async () => {
    if (!project) return;
    const merged = await collectMergedChapters();
    const report = runPreExportAudit({
      project: {
        ...project,
        layout_preferences: layoutDraft as unknown as Record<string, unknown>,
      },
      chapters: merged,
      references: references.map((r) => ({ title: r.metadata?.title })),
    });
    setAuditReport(report);
    setAuditOpen(true);
  };

  const handleExport = async () => {
    if (!project) return;
    const merged = await collectMergedChapters();
    const report = runPreExportAudit({
      project: {
        ...project,
        layout_preferences: layoutDraft as unknown as Record<string, unknown>,
      },
      chapters: merged,
      references: references.map((r) => ({ title: r.metadata?.title })),
    });
    if (report.criticalCount > 0 || report.warningCount > 0) {
      setAuditReport(report);
      setAuditOpen(true);
      return;
    }
    await executeDocxExport(merged);
  };

  const handleChapterClick = async (subId: string) => {
    const seq = ++switchSeqRef.current;
    const prevId = activeChapterId;
    const prevText = readEditorText();
    if (content || wordEditorRef.current) {
      await saveChapterContent(projectId, prevId, prevText);
      setFullDocSections((prev) =>
        prev.map((sec) =>
          sec.subId === prevId
            ? {
                ...sec,
                html: prevText
                  ? academicTextToHtml(prevText)
                  : '<p class="text-muted italic">(Belum ada isi)</p>',
              }
            : sec
        )
      );
    }
    let c = await loadChapterContent(projectId, subId);
    if (seq !== switchSeqRef.current) return;
    if (!c) {
      const chapter = chapters.find((ch) =>
        ch.subchapters.some((s) => s.id === subId)
      );
      c = chapter ? extractSubchapterContent(chapter, subId) : "";
    }
    setActiveChapterId(subId);
    setLeftOpen(false);
    setContent(c);
    setEditorContent(c);
    loadedChapterRef.current = subId;
    setSaved(true);
    requestAnimationFrame(() => {
      document
        .getElementById(`section-${subId}`)
        ?.scrollIntoView({ behavior: "smooth", block: "nearest" });
      wordEditorRef.current?.focus();
    });
  };

  const persistRefSettings = async (next: RefSettings) => {
    setRefSettings(next);
    if (project) {
      const updated = {
        ...project,
        ref_settings: { ...project.ref_settings, ...next },
      };
      setProject(updated);
      await saveProject(updated);
    }
  };

  const handleExcelImport = (file: File) => {
    if (sectionLocked) return;
    const reader = new FileReader();
    reader.onload = () => {
      const result = reader.result;
      if (typeof result !== "string") return;
      const rows = parseCsvRows(result);
      const html = rowsToTableHtml(rows);
      if (!html) return;
      wordEditorRef.current?.insertHtml(html);
      markDirty();
    };
    reader.readAsText(file, "utf-8");
  };

  const handleChangeSubchapterStatus = async (status: SubChapterStatus) => {
    const next = chapters.map((ch) => ({
      ...ch,
      subchapters: ch.subchapters.map((sub) =>
        sub.id === activeChapterId ? { ...sub, status } : sub
      ),
    }));
    setChapters(next);
    if (project) {
      const updated = { ...project, chapters: next };
      setProject(updated);
      await saveProject(updated);
    }
  };

  const handleAddChapter = async () => {
    const maxNumber = chapters.reduce(
      (max, ch) => Math.max(max, ch.chapter_number),
      0
    );
    if (maxNumber >= 10) {
      setAiError(
        "Maksimal 10 bab. Ubah judul bab yang ada atau nonaktifkan sub-bab."
      );
      return;
    }
    const nextNumber = maxNumber + 1;
    const newChapter: Chapter = {
      id: `bab${nextNumber}`,
      chapter_number: nextNumber,
      title: "BAB BARU",
      subchapters: [
        {
          id: `${nextNumber}.1`,
          title: "Sub-bab baru",
          level: 2,
          order: 1,
          enabled: true,
          locked: false,
        },
      ],
      content: "",
      is_locked: false,
    };
    const next = [...chapters, newChapter];
    setChapters(next);
    if (project) await saveProject({ ...project, chapters: next });
    handleChapterClick(newChapter.subchapters[0].id);
  };

  const openFormatModal = () => {
    setLayoutDraft(parseLayoutPreferences(project?.layout_preferences));
    setFormatOpen(true);
  };

  const saveFormat = async () => {
    if (!project) return;
    const updated = { ...project, layout_preferences: { ...layoutDraft } };
    setProject(updated);
    const remoteSaved = await saveProject(updated);
    if (!remoteSaved) {
      // Kolom database gagal: saveProject sudah menyimpan salinan lokal; tandai fallback.
      setProject({
        ...updated,
        ref_settings: { ...updated.ref_settings, editor: layoutDraft },
      });
    }
    setFormatOpen(false);
  };

  if (loading) {
    return (
      <div className="flex min-h-dvh items-center justify-center gap-3 bg-canvas text-sm text-muted">
        <Loader2 className="h-4 w-4 animate-spin" /> Memuat proyek...
      </div>
    );
  }

  return (
    <div className="flex h-dvh flex-col overflow-hidden bg-canvas">
      <EditorHeader
        leftOpen={leftOpen}
        onToggleLeft={() => setLeftOpen(!leftOpen)}
        project={project}
        activeChapter={activeChapter}
        activeSubchapter={activeSubchapter ?? null}
        onChangeSubchapterStatus={handleChangeSubchapterStatus}
        saved={saved}
        saveTime={saveTime}
        blueprintStatus={blueprintStatus}
        onSave={handleSave}
        onOpenBlueprint={() => setBlueprintOpen(true)}
        onOpenAudit={handleOpenAudit}
        onExport={handleExport}
        exporting={exporting}
        onOpenVersions={openVersions}
        onPrintPreview={handlePrintPreview}
        onToggleRight={() => setRightOpen(!rightOpen)}
      />

      {/* Workspace */}
      <div className="relative flex min-h-0 flex-1">
        <ChapterSidebar
          isOpen={leftOpen}
          onClose={() => setLeftOpen(false)}
          chapters={chapters}
          activeChapterId={activeChapterId}
          projectId={projectId}
          project={project}
          onChaptersChange={(next) => {
            setChapters(next);
            if (project) saveProject({ ...project, chapters: next });
          }}
          onActiveChapterChange={setActiveChapterId}
          onSelectChapter={handleChapterClick}
          onAddChapter={handleAddChapter}
          onOpenFormatModal={openFormatModal}
        />

        {/* Center editor */}
        <main
          id="main-content"
          className="flex min-w-0 flex-1 flex-col overflow-hidden"
        >
          <input
            id="excel-import"
            type="file"
            accept=".csv,text/csv"
            className="sr-only"
            onChange={(e) => {
              const file = e.target.files?.[0];
              e.target.value = "";
              if (file) handleExcelImport(file);
            }}
          />

          <div className="flex min-h-0 flex-1 flex-col overflow-hidden">
            <WordEditor
              ref={wordEditorRef}
              locked={sectionLocked}
              fontFamily={layoutDraft.font_body}
              paperSize={layoutDraft.paper_size}
              margins={{
                top: layoutDraft.margin_top ?? 4,
                right: layoutDraft.margin_right ?? 3,
                bottom: layoutDraft.margin_bottom ?? 3,
                left: layoutDraft.margin_left ?? 4,
              }}
              onChangeMargin={(side, cm) => {
                setLayoutDraft((prev) => ({
                  ...prev,
                  [side === "left" ? "margin_left" : "margin_right"]: cm,
                }));
                markDirty();
              }}
              pageNumberPosition={
                layoutDraft.page_number_position ?? "bottom-center"
              }
              fullScrollSections={fullDocSections}
              activeSubId={activeChapterId}
              onSelectSubchapter={(subId) => void handleChapterClick(subId)}
              onDirty={markDirty}
              onSelectionChange={setSelectedText}
            />
          </div>
        </main>

        {/* Right sidebar - AI */}
        <aside
          className={`absolute inset-y-0 right-0 z-20 flex w-full flex-col border-l border-line bg-paper transition-transform duration-200 sm:w-[336px] xl:relative xl:translate-x-0 ${rightOpen ? "translate-x-0" : "translate-x-full"}`}
        >
          <div className="flex h-11 shrink-0 items-center justify-between border-b border-line px-4">
            <h2 className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-muted">
              <Sparkles className="h-3.5 w-3.5 text-accent" /> Asisten AI
            </h2>
            <div className="flex items-center gap-1 xl:hidden">
              <button
                onClick={() => void handleExport()}
                disabled={exporting}
                className="inline-flex min-h-11 min-w-11 items-center justify-center gap-1.5 rounded-md bg-ink px-2.5 text-sm font-semibold text-white hover:bg-accent disabled:opacity-50"
                aria-label="Ekspor DOCX"
              >
                {exporting ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <Download className="h-4 w-4" />
                )}
                Ekspor
              </button>
              <button
                onClick={() => setRightOpen(false)}
                className="inline-flex min-h-11 min-w-11 items-center justify-center rounded p-1 text-muted hover:text-ink"
                aria-label="Tutup asisten AI"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
          </div>
          <div className="flex-1 space-y-5 overflow-y-auto p-4">
            {/* Mode 1 */}
            <div className="rounded-lg bg-accent-soft p-4">
              <h3 className="text-sm font-semibold text-ink">
                Tulis Otomatis Bagian Ini
              </h3>
              <p className="mt-1 text-xs leading-5 text-muted">
                Hasilkan draf untuk sub-bab aktif sesuai pedoman dan struktur.
              </p>
              <p className="mt-2 truncate rounded border border-accent/25 bg-paper px-2.5 py-1 text-[11px] font-semibold text-accent">
                Target:{" "}
                {activeSubchapter
                  ? `${activeSubchapter.id} ${activeSubchapter.title}`
                  : "Belum dipilih"}
              </p>
              {project && blueprintStatus.status !== "lengkap" && (
                <div className="mt-2 flex flex-col gap-1.5 rounded-md border border-amber-500/30 bg-amber-500/10 px-2.5 py-2 text-[11px] leading-4 text-amber-700 dark:text-amber-300">
                  <span>
                    Blueprint belum lengkap. Isi agar konsistensi lintas bab
                    lebih akurat.
                  </span>
                  <div className="flex flex-wrap items-center gap-3">
                    <button
                      type="button"
                      disabled={blueprintSaving}
                      onClick={() => void handleQuickDraftBlueprint()}
                      className="font-semibold underline underline-offset-2 hover:no-underline disabled:opacity-50"
                    >
                      {blueprintSaving ? "Membuat draf..." : "Buat Draft AI"}
                    </button>
                    <button
                      type="button"
                      onClick={() => setBlueprintOpen(true)}
                      className="font-semibold underline underline-offset-2 hover:no-underline"
                    >
                      Buka Blueprint
                    </button>
                  </div>
                </div>
              )}
              <button
                type="button"
                onClick={handleAutoWrite}
                disabled={aiLoading}
                className="mt-3 inline-flex min-h-10 w-full items-center justify-center gap-2 rounded-md bg-ink text-sm font-semibold text-white hover:bg-accent disabled:opacity-40"
              >
                {aiLoading && !batchProgress ? (
                  <Loader2
                    className="h-4 w-4 animate-spin"
                    aria-hidden="true"
                  />
                ) : (
                  <Sparkles className="h-4 w-4" aria-hidden="true" />
                )}
                {sectionLocked ? "Tulis Turunan (terkunci)" : "Tulis Otomatis"}
              </button>
              <button
                type="button"
                onClick={handleWriteChapter}
                disabled={aiLoading || Boolean(activeChapter?.is_locked)}
                className="mt-2 inline-flex min-h-10 w-full items-center justify-center gap-2 rounded-md border border-accent/40 bg-paper px-3 text-xs font-semibold text-accent hover:border-accent disabled:opacity-40"
              >
                {batchProgress ? (
                  <Loader2
                    className="h-3.5 w-3.5 animate-spin"
                    aria-hidden="true"
                  />
                ) : (
                  <BookOpen className="h-3.5 w-3.5" aria-hidden="true" />
                )}
                {activeChapter?.is_locked ? "Bab terkunci" : "Tulis Satu Bab"}
              </button>
              {aiLoading && (
                <button
                  type="button"
                  onClick={handleCancelAi}
                  className="mt-2 inline-flex min-h-9 w-full items-center justify-center rounded-md border border-danger/40 bg-danger/5 px-3 text-xs font-semibold text-danger hover:bg-danger/10"
                >
                  Batalkan Proses AI
                </button>
              )}
              {batchProgress && (
                <p
                  role="status"
                  aria-live="polite"
                  className="mt-2 text-xs text-ink"
                >
                  {batchProgress}
                </p>
              )}
            </div>

            {/* Mode 2 */}
            <div className="space-y-2 border-t border-line pt-4">
              <h4 className="text-xs font-semibold text-muted">
                Revisi Cerdas
              </h4>
              {selectedText ? (
                <p className="flex items-center gap-1.5 rounded-md border border-accent/30 bg-accent-soft px-2.5 py-2 text-xs font-medium text-accent">
                  <Check className="h-3.5 w-3.5" /> Teks terpilih siap direvisi
                </p>
              ) : null}
              <textarea
                value={aiInstruction}
                onChange={(e) => setAiInstruction(e.target.value)}
                placeholder='Contoh: "ubah latar belakang paragraf ketiga agar menjadi lebih jelas datanya"'
                className="h-24 w-full resize-none rounded-md border border-line bg-paper px-3 py-2.5 text-sm leading-6 text-ink placeholder:text-muted/50 focus-visible:border-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/15"
                aria-label="Instruksi revisi"
              />
              <button
                onClick={handleRevise}
                disabled={aiLoading || !aiInstruction.trim() || sectionLocked}
                className="inline-flex min-h-10 w-full items-center justify-center gap-2 rounded-md border border-line bg-paper text-sm font-semibold text-ink hover:border-accent hover:text-accent disabled:opacity-40"
              >
                {aiLoading ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <Sparkles className="h-4 w-4" />
                )}
                {sectionLocked
                  ? "Bagian terkunci"
                  : selectedText
                    ? "Revisi Teks Terpilih"
                    : "Revisi Naskah"}
              </button>
              {aiSnapshot !== null ? (
                <button
                  onClick={undoAi}
                  className="inline-flex min-h-9 w-full items-center justify-center gap-2 rounded-md border border-line bg-paper text-xs font-semibold text-muted hover:text-ink"
                >
                  <Undo2 className="h-3.5 w-3.5" /> Batalkan Perubahan AI
                  Terakhir
                </button>
              ) : null}
              {aiError ? (
                <div
                  role="alert"
                  className="rounded-md border border-red-200 bg-red-50 px-2.5 py-2 text-xs leading-5 text-red-800"
                >
                  <p>{aiError}</p>
                  {/api key|pengaturan/i.test(aiError) ? (
                    <Link
                      href="/dashboard/pengaturan"
                      className="mt-1.5 inline-block font-semibold text-red-900 underline underline-offset-2 hover:text-ink"
                    >
                      Buka Pengaturan API Key →
                    </Link>
                  ) : null}
                </div>
              ) : null}
              {aiNotice ? (
                <p
                  role="status"
                  className="rounded-md border border-amber-200 bg-amber-50 px-2.5 py-2 text-xs leading-5 text-amber-800"
                >
                  {aiNotice}
                </p>
              ) : null}
            </div>

            {/* Referensi terverifikasi */}
            <div className="space-y-2.5 border-t border-line pt-4">
              <div className="flex items-center justify-between gap-2">
                <h4 className="text-xs font-semibold text-muted">
                  Referensi terverifikasi
                </h4>
                <div className="flex items-center gap-2">
                  <span className="text-xs tabular-nums text-muted">
                    {references.length}
                  </span>
                  <button
                    type="button"
                    onClick={() => void handleReferenceSearch()}
                    disabled={referenceSearching || referenceBusy}
                    className="inline-flex min-h-8 items-center gap-1.5 rounded-md border border-line bg-paper px-2 text-[11px] font-semibold text-ink hover:border-accent hover:text-accent disabled:opacity-40"
                  >
                    {referenceSearching ? (
                      <Loader2
                        className="h-3.5 w-3.5 animate-spin"
                        aria-hidden="true"
                      />
                    ) : (
                      <Search className="h-3.5 w-3.5" aria-hidden="true" />
                    )}
                    Cari Referensi Otomatis
                  </button>
                </div>
              </div>

              <div className="rounded-md border border-line bg-canvas p-2.5">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <p className="text-[11px] font-semibold uppercase tracking-wide text-muted">
                      Filter Aktif
                    </p>
                    <p className="mt-0.5 text-xs leading-5 text-ink">
                      Min. {refSettings.minYear} ·{" "}
                      {refSettings.refSources.join(", ")} ·{" "}
                      {refSettings.refOrigin} · {refSettings.language}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => setShowRefFilterEdit((v) => !v)}
                    className="shrink-0 rounded border border-line bg-paper px-2 py-1 text-[11px] font-semibold text-ink hover:border-accent hover:text-accent"
                  >
                    {showRefFilterEdit ? "Tutup" : "Ubah Filter"}
                  </button>
                </div>

                {showRefFilterEdit && (
                  <div className="mt-3 space-y-2.5 border-t border-line pt-2.5">
                    <div className="grid grid-cols-2 gap-2">
                      <label className="space-y-1">
                        <span className="block text-xs text-muted">
                          Tahun min
                        </span>
                        <input
                          type="number"
                          min={1900}
                          max={2100}
                          value={refSettings.minYear}
                          onChange={(e) =>
                            persistRefSettings({
                              ...refSettings,
                              minYear: Number(e.target.value) || 2015,
                            })
                          }
                          className="min-h-9 w-full rounded-md border border-line bg-paper px-2 text-xs text-ink focus-visible:border-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/20"
                        />
                      </label>
                      <label className="space-y-1">
                        <span className="block text-xs text-muted">Bahasa</span>
                        <Select
                          label="Bahasa referensi"
                          value={refSettings.language}
                          onChange={(v) =>
                            persistRefSettings({ ...refSettings, language: v })
                          }
                          options={REF_LANGUAGES.map((v) => ({
                            value: v,
                            label: v,
                          }))}
                          className="min-h-9 text-xs"
                        />
                      </label>
                    </div>
                    <label className="block space-y-1">
                      <span className="block text-xs text-muted">Asal</span>
                      <Select
                        label="Asal referensi"
                        value={refSettings.refOrigin}
                        onChange={(v) =>
                          persistRefSettings({ ...refSettings, refOrigin: v })
                        }
                        options={REF_ORIGINS.map((v) => ({
                          value: v,
                          label: v,
                        }))}
                        className="min-h-9 text-xs"
                      />
                    </label>
                    <div className="space-y-1">
                      <span className="block text-xs text-muted">Sumber</span>
                      <div className="flex flex-wrap gap-2">
                        {REF_SOURCES.map((src) => {
                          const checked = refSettings.refSources.includes(src);
                          return (
                            <label
                              key={src}
                              className="inline-flex cursor-pointer items-center gap-1.5 rounded border border-line bg-paper px-2 py-1 text-xs text-ink"
                            >
                              <input
                                type="checkbox"
                                checked={checked}
                                onChange={() => {
                                  const next = checked
                                    ? refSettings.refSources.length > 1
                                      ? refSettings.refSources.filter(
                                          (s) => s !== src
                                        )
                                      : refSettings.refSources
                                    : [...refSettings.refSources, src];
                                  persistRefSettings({
                                    ...refSettings,
                                    refSources: next,
                                    refSource: next[0],
                                  });
                                }}
                                className="h-3.5 w-3.5 rounded border-line text-accent"
                              />
                              <span>{src}</span>
                            </label>
                          );
                        })}
                      </div>
                    </div>
                  </div>
                )}
              </div>

              <p className="text-[11px] leading-4 text-muted">
                Tidak wajib mengunggah PDF atau DOCX — klik Cari Referensi
                Otomatis untuk mengambil jurnal ilmiah dari internet, atau
                unggah file sendiri.
              </p>

              <Select
                label="Tipe sumber referensi"
                value={referenceType}
                onChange={(v) => setReferenceType(v as ReferenceSourceType)}
                options={[
                  { value: "journal", label: "Jurnal" },
                  { value: "book", label: "Buku" },
                  { value: "regulation", label: "Peraturan" },
                  { value: "web", label: "Web" },
                ]}
                className="min-h-9 text-xs"
              />
              <label className="flex min-h-10 cursor-pointer items-center justify-center gap-2 rounded-md border border-dashed border-line bg-paper px-3 text-xs font-semibold text-muted hover:border-accent hover:text-accent">
                {referenceBusy ? (
                  <Loader2
                    className="h-3.5 w-3.5 animate-spin"
                    aria-hidden="true"
                  />
                ) : (
                  <Upload className="h-3.5 w-3.5" aria-hidden="true" />
                )}
                Unggah PDF/DOCX (Opsional)
                <input
                  type="file"
                  accept=".pdf,.docx"
                  className="sr-only"
                  disabled={referenceBusy}
                  onChange={(e) => {
                    const file = e.target.files?.[0];
                    e.target.value = "";
                    handleReferenceUpload(file);
                  }}
                />
              </label>
              {referenceError ? (
                <p
                  role="alert"
                  className="rounded-md border border-red-200 bg-red-50 px-2.5 py-2 text-xs leading-5 text-red-800"
                >
                  {referenceError}
                </p>
              ) : null}
              {references.length > 0 ? (
                <label className="flex items-center gap-2 text-xs text-muted">
                  <span className="shrink-0">Halaman sitasi</span>
                  <input
                    type="text"
                    inputMode="numeric"
                    value={citationPage}
                    onChange={(e) => setCitationPage(e.target.value)}
                    placeholder="opsional, mis. 12"
                    className="min-h-8 w-28 rounded border border-line bg-paper px-2 text-xs text-ink focus-visible:border-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/20"
                  />
                </label>
              ) : null}
              {references.length > 0 ? (
                <ul className="space-y-1.5">
                  {references.map((ref) => {
                    const rawLink = ref.metadata?.doi
                      ? `https://doi.org/${ref.metadata.doi.replace(/^https?:\/\/doi\.org\//i, "")}`
                      : ref.metadata?.url ||
                        (ref.file_url?.startsWith("http")
                          ? ref.file_url
                          : null);
                    const isGoogleRedirect =
                      ref.metadata?.isGoogleNewsRedirect === true;
                    const redirectNote = ref.metadata?.redirectNote;
                    const link = safeHttpUrl(rawLink);
                    return (
                      <li
                        key={ref.id}
                        className="flex items-start gap-2 rounded-md bg-canvas px-2.5 py-2"
                      >
                        <div className="min-w-0 flex-1">
                          <p className="truncate text-xs font-medium text-ink">
                            {ref.metadata?.title || "Tanpa judul"}
                          </p>
                          <p className="text-xs text-muted">
                            {[
                              ref.metadata?.authors?.[0],
                              ref.metadata?.year,
                              ref.metadata?.sourceType,
                            ]
                              .filter(Boolean)
                              .join(" · ") || "Metadata minim"}
                          </p>
                          {isGoogleRedirect && redirectNote && (
                            <p className="mt-1 text-xs text-amber-700 bg-amber-50 rounded px-2 py-1">
                              ⚠️ {redirectNote}
                            </p>
                          )}
                          <div className="mt-1 flex items-center gap-3">
                            {link ? (
                              <a
                                href={link}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="inline-block truncate text-xs font-medium text-accent hover:underline"
                              >
                                {ref.metadata?.doi ? "DOI" : "Sumber"}
                              </a>
                            ) : null}
                            <button
                              type="button"
                              disabled={sectionLocked}
                              onClick={() => {
                                const first =
                                  ref.metadata?.authors?.[0]?.trim() ||
                                  ref.metadata?.title
                                    ?.split(/\s+/)
                                    .slice(0, 2)
                                    .join(" ") ||
                                  "Anonim";
                                const last = first.includes(",")
                                  ? first.split(",")[0].trim()
                                  : first.split(/\s+/).pop() || first;
                                const authorPart =
                                  (ref.metadata?.authors?.length ?? 0) >= 3
                                    ? `${last} et al.`
                                    : last;
                                const cite = `(${authorPart}, ${ref.metadata?.year ?? "n.d."})`;
                                wordEditorRef.current?.replaceSelection(
                                  ` ${cite}`
                                );
                                markDirty();
                              }}
                              className="text-xs font-medium text-ink underline decoration-line underline-offset-2 hover:text-accent disabled:opacity-40"
                              title="Sisipkan sitasi manual di posisi kursor"
                            >
                              Sisipkan Sitasi
                            </button>
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={() => handleReferenceDelete(ref.id)}
                          disabled={referenceBusy}
                          aria-label={`Hapus referensi ${ref.metadata?.title || ref.id}`}
                          className="shrink-0 rounded p-1 text-muted hover:bg-red-50 hover:text-red-700 disabled:opacity-40"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </li>
                    );
                  })}
                </ul>
              ) : (
                <p className="text-xs leading-5 text-muted">
                  Belum ada referensi tersimpan. Klik Cari Referensi Otomatis
                  untuk mengambil sumber dari internet, atau unggah PDF/DOCX
                  sendiri.
                </p>
              )}
            </div>

            <div className="border-t border-line pt-4">
              <h4 className="text-xs font-semibold text-muted">
                Panduan cepat
              </h4>
              <ul className="mt-3 space-y-2.5">
                {[
                  { icon: FileText, text: "Gaya bahasa akademik formal" },
                  { icon: BookOpen, text: "Kutipan sesuai pedoman kampus" },
                  { icon: Sparkles, text: "Paragraf koheren dan padat" },
                ].map((item, i) => (
                  <li
                    key={i}
                    className="flex items-center gap-2.5 text-xs text-muted"
                  >
                    <item.icon className="h-3.5 w-3.5 shrink-0 text-accent/60" />
                    {item.text}
                  </li>
                ))}
              </ul>
            </div>
          </div>
        </aside>

        {rightOpen ? (
          <div
            className="absolute inset-0 z-10 bg-ink/30 xl:hidden"
            onClick={() => setRightOpen(false)}
            aria-hidden="true"
          />
        ) : null}
      </div>

      {versionsOpen ? (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="versions-title"
        >
          <div
            className="fixed inset-0 bg-ink/45 backdrop-blur-[2px]"
            onClick={() => setVersionsOpen(false)}
            aria-hidden="true"
          />
          <div className="relative z-10 w-full max-w-lg rounded-2xl border border-line bg-paper p-6 shadow-pop">
            <div className="mb-4 flex items-center justify-between">
              <h2 id="versions-title" className="text-lg font-bold text-ink">
                Riwayat Versi
              </h2>
              <button
                type="button"
                onClick={() => setVersionsOpen(false)}
                className="inline-flex min-h-9 min-w-9 items-center justify-center rounded text-muted hover:bg-accent-soft hover:text-ink"
                aria-label="Tutup riwayat versi"
              >
                <X className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>
            {versions.length === 0 ? (
              <p className="text-sm leading-6 text-muted">
                Belum ada versi tersimpan. Riwayat dibuat otomatis setiap kali
                Anda menyimpan.
              </p>
            ) : (
              <ul className="max-h-80 space-y-2 overflow-y-auto">
                {versions.map((version) => (
                  <li
                    key={version.id}
                    className="flex items-center justify-between gap-3 rounded-md border border-line bg-canvas px-3 py-2"
                  >
                    <div className="min-w-0">
                      <p className="truncate text-sm font-medium text-ink">
                        {new Date(version.createdAt).toLocaleString("id-ID")}
                      </p>
                      <p className="text-xs text-muted">{version.label}</p>
                    </div>
                    <button
                      type="button"
                      onClick={() => void restoreVersion(version)}
                      className="shrink-0 rounded border border-line bg-paper px-2.5 py-1 text-xs font-semibold text-ink hover:border-accent hover:text-accent"
                    >
                      Pulihkan
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </div>
      ) : null}

      <FormatModal
        isOpen={formatOpen}
        onClose={() => setFormatOpen(false)}
        layout={layoutDraft}
        onLayoutChange={(patch) =>
          setLayoutDraft((prev) => ({ ...prev, ...patch }))
        }
        chapters={chapters}
        activeChapterId={activeChapter?.id}
        content={content}
        onSave={saveFormat}
      />
      <ConfirmDialog
        open={pendingDeleteRefId !== null}
        title="Hapus Referensi"
        message="Yakin ingin menghapus referensi ini dari proyek?"
        confirmLabel="Hapus"
        onConfirm={() => void confirmReferenceDelete()}
        onCancel={() => setPendingDeleteRefId(null)}
      />
      <BlueprintDrawer
        open={blueprintOpen}
        onClose={() => {
          setPendingDraftBlueprint(null);
          setBlueprintOpen(false);
        }}
        projectTitle={project?.title || "Proyek"}
        method={project?.method || ""}
        initialBlueprint={project?.research_blueprint}
        draftOverride={pendingDraftBlueprint}
        saving={blueprintSaving}
        onSave={handleSaveBlueprint}
        onGenerateDraft={handleGenerateBlueprintDraft}
        onSyncFromChapter={handleSyncBlueprintFromChapter}
        activeChapterLabel={
          activeChapter
            ? `BAB ${toRomanNumeral(activeChapter.chapter_number)}`
            : "Bab Ini"
        }
      />
      <PreExportAuditModal
        open={auditOpen}
        report={auditReport}
        exporting={exporting}
        onClose={() => setAuditOpen(false)}
        onConfirmExport={() => void executeDocxExport()}
      />
    </div>
  );
}

export default function EditorPage() {
  return (
    <Suspense
      fallback={
        <div className="flex min-h-dvh items-center justify-center gap-3 bg-canvas text-sm text-muted">
          <Loader2 className="h-4 w-4 animate-spin" /> Memuat editor...
        </div>
      }
    >
      <EditorContent />
    </Suspense>
  );
}
