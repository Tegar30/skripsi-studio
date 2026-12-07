"use client";

import { Suspense, useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import {
  ArrowLeft,
  Download,
  Save,
  Sparkles,
  Menu,
  X,
  Plus,
  FileText,
  BookOpen,
  Settings,
  Loader2,
  Check,
  Clock,
  Bold,
  Italic,
  Underline,
  AlignLeft,
  AlignCenter,
  AlignRight,
  AlignJustify,
  List,
  ListOrdered,
  Upload,
  Trash2,
  Undo2,
  Redo2,
  Lock,
  Search,
  ClipboardCheck,
} from "lucide-react";
import {
  loadProject,
  saveProject,
  loadChapterContent,
  saveChapterContent,
  getDefaultChapters,
  toRomanNumeral,
  mergeChapterContent,
  extractSubchapterContent,
  normalizeChapterTitle,
  renameChapterContentKeys,
  renumberChapterSubchapters,
  collectDescendantSubchapters,
} from "@/lib/project-store";
import { exportProjectToDocx } from "@/lib/exportDocx";
import { createClient, authFetch } from "@/lib/supabase";
import type { Project, Chapter } from "@/lib/types";
import { ChapterTree } from "@/components/structure/ChapterTree";
import {
  WordEditor,
  type WordEditorHandle,
  type FullScrollSection,
} from "@/components/studio/WordEditor";
import BlueprintDrawer from "@/components/studio/BlueprintDrawer";
import PreExportAuditModal from "@/components/studio/PreExportAuditModal";
import {
  runPreExportAudit,
  type PreExportAuditReport,
} from "@/lib/pre-export-audit";
import {
  evaluateBlueprintStatus,
  type ResearchBlueprint,
} from "@/lib/research-blueprint";
import {
  academicTextToHtml,
  htmlToAcademicText,
  LIST_MARKERS,
} from "@/lib/rich-text";
import {
  FONT_BODY_OPTIONS,
  FONT_SIZE_OPTIONS,
  parseLayoutPreferences,
  type LayoutPreferences,
} from "@/lib/preferences";
import { generateFrontMatter } from "@/lib/academic/front-matter-generator";
import Modal from "@/components/ui/Modal";
import ConfirmDialog from "@/components/ui/ConfirmDialog";
import Select from "@/components/ui/Select";
import { TypographySection } from "@/components/settings/TypographySection";
import { NumberingSection } from "@/components/settings/NumberingSection";
import { PaperMarginSection } from "@/components/settings/PaperMarginSection";
import { PageNumberSection } from "@/components/settings/PageNumberSection";
import { SpacingSection } from "@/components/settings/SpacingSection";
import { HierarchyCitationSection } from "@/components/settings/HierarchyCitationSection";

type ReferenceItem = {
  id: string;
  file_url: string;
  metadata: {
    title?: string;
    authors?: string[];
    year?: number;
    sourceType?: string;
    fileName?: string;
    doi?: string;
    url?: string;
    journal?: string;
  };
  is_verified: boolean;
  created_at: string;
};

type ReferenceSourceType = "journal" | "book" | "regulation" | "web";

type RefSettings = {
  minYear: number;
  refOrigin: string;
  refSource: string;
  refSources: string[];
  language: string;
};

function safeHttpUrl(raw?: string | null): string | null {
  if (!raw) return null;
  try {
    const parsed = new URL(raw);
    return parsed.protocol === "https:" || parsed.protocol === "http:"
      ? parsed.toString()
      : null;
  } catch {
    return null;
  }
}

function parseCsvRows(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = "";
  let inQuotes = false;
  for (let i = 0; i < text.length; i += 1) {
    const ch = text[i];
    if (inQuotes) {
      if (ch === '"' && text[i + 1] === '"') {
        cell += '"';
        i += 1;
      } else if (ch === '"') {
        inQuotes = false;
      } else {
        cell += ch;
      }
    } else if (ch === '"') {
      inQuotes = true;
    } else if (ch === "," || ch === ";") {
      row.push(cell.trim());
      cell = "";
    } else if (ch === "\n") {
      row.push(cell.trim());
      if (row.some((v) => v !== "")) rows.push(row);
      row = [];
      cell = "";
    } else if (ch !== "\r") {
      cell += ch;
    }
  }
  row.push(cell.trim());
  if (row.some((v) => v !== "")) rows.push(row);
  return rows;
}

const REF_ORIGINS = [
  "Campuran",
  "Dalam negeri",
  "Luar negeri",
  "Nasional",
  "Internasional",
];
const REF_SOURCES = ["Umum", "Terindeks Sinta", "Terindeks Scopus"];
const REF_LANGUAGES = ["Indonesia", "Inggris", "Indonesia + Inggris"];

function readRefSettings(
  raw: Record<string, unknown> | undefined,
  sumberReferensi?: string[]
): RefSettings {
  const value = raw ?? {};
  const year = Number(value.minYear);
  const fromProject =
    Array.isArray(sumberReferensi) && sumberReferensi.length > 0
      ? sumberReferensi
      : null;
  const fromRaw =
    Array.isArray(value.refSources) && value.refSources.length > 0
      ? value.refSources.map(String)
      : null;
  const single =
    typeof value.refSource === "string" && value.refSource
      ? value.refSource
      : "Umum";
  const refSources = fromProject ?? fromRaw ?? [single];
  return {
    minYear: Number.isFinite(year) && year > 0 ? year : 2015,
    refOrigin:
      typeof value.refOrigin === "string" && value.refOrigin
        ? value.refOrigin
        : REF_ORIGINS[0],
    refSource: refSources[0] || single,
    refSources,
    language:
      typeof value.language === "string" && value.language
        ? value.language
        : REF_LANGUAGES[0],
  };
}

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;");
}

function rowsToTableHtml(
  rows: Array<Array<string | number | boolean>>
): string {
  const filled = rows.filter((row) =>
    row.some((cell) => String(cell ?? "").trim() !== "")
  );
  if (filled.length === 0) return "";
  const width = Math.max(...filled.map((row) => row.length));
  const pad = (row: Array<string | number | boolean>) => {
    const next = row.map((cell) => escapeHtml(String(cell ?? "").trim()));
    while (next.length < width) next.push("");
    return next;
  };
  const [header, ...body] = filled.map(pad);
  const head = `<thead><tr>${header.map((cell) => `<th>${cell}</th>`).join("")}</tr></thead>`;
  const bodyHtml = body
    .map((row) => `<tr>${row.map((cell) => `<td>${cell}</td>`).join("")}</tr>`)
    .join("");
  return `<table class="academic-table" style="border-collapse:collapse;width:100%">${head}<tbody>${bodyHtml}</tbody></table><p><br></p>`;
}

function EditorContent() {
  const params = useParams();
  const projectId = params.projectId as string;

  const editorRef = useRef<HTMLDivElement>(null);
  const wordEditorRef = useRef<WordEditorHandle>(null);
  const loadedChapterRef = useRef<string | null>(null);
  const rangeRef = useRef<Range | null>(null);

  const [project, setProject] = useState<Project | null>(null);
  const [chapters, setChapters] = useState<Chapter[]>(getDefaultChapters());
  const [activeChapterId, setActiveChapterId] = useState("1.1");
  const [content, setContent] = useState("");
  const [loading, setLoading] = useState(true);
  const [leftOpen, setLeftOpen] = useState(false);
  const [rightOpen, setRightOpen] = useState(false);
  const [saved, setSaved] = useState(true);
  const [saveTime, setSaveTime] = useState("");
  const [aiInstruction, setAiInstruction] = useState("");
  const [aiLoading, setAiLoading] = useState(false);
  const [aiError, setAiError] = useState("");
  const [aiNotice, setAiNotice] = useState("");
  const [batchProgress, setBatchProgress] = useState<string | null>(null);
  const [selectedText, setSelectedText] = useState("");
  const [aiSnapshot, setAiSnapshot] = useState<string | null>(null);
  const [exporting, setExporting] = useState(false);
  const [auditOpen, setAuditOpen] = useState(false);
  const [auditReport, setAuditReport] = useState<PreExportAuditReport | null>(
    null
  );
  const [references, setReferences] = useState<ReferenceItem[]>([]);
  const [referenceBusy, setReferenceBusy] = useState(false);
  const [referenceSearching, setReferenceSearching] = useState(false);
  const [referenceError, setReferenceError] = useState("");
  const [referenceType, setReferenceType] =
    useState<ReferenceSourceType>("journal");
  const [refSettings, setRefSettings] = useState<RefSettings>(
    readRefSettings(undefined)
  );
  const [showRefFilterEdit, setShowRefFilterEdit] = useState(false);
  const [formatOpen, setFormatOpen] = useState(false);
  const [blueprintOpen, setBlueprintOpen] = useState(false);
  const [blueprintSaving, setBlueprintSaving] = useState(false);
  const [pendingDraftBlueprint, setPendingDraftBlueprint] =
    useState<ResearchBlueprint | null>(null);
  const [fullDocSections, setFullDocSections] = useState<FullScrollSection[]>(
    []
  );

  const syncFullDocSections = async (
    chapterList: Chapter[],
    currentSubId: string,
    currentLiveText?: string
  ) => {
    const items: FullScrollSection[] = [];
    const sorted = [...chapterList].sort(
      (a, b) => a.chapter_number - b.chapter_number
    );
    for (const ch of sorted) {
      for (const sub of ch.subchapters) {
        if (sub.enabled === false) continue;
        const local =
          sub.id === currentSubId && currentLiveText !== undefined
            ? currentLiveText
            : await loadChapterContent(projectId, sub.id);
        const text = local || extractSubchapterContent(ch, sub.id);
        items.push({
          chapterNumber: ch.chapter_number,
          chapterTitle: ch.title,
          subId: sub.id,
          subTitle: sub.title,
          html: text
            ? academicTextToHtml(text)
            : '<p class="text-muted italic">(Belum ada isi)</p>',
          isLocked: Boolean(ch.is_locked) || Boolean(sub.locked),
        });
      }
    }
    setFullDocSections(items);
  };

  const updateFullDocSection = (subId: string, text: string) => {
    setFullDocSections((prev) =>
      prev.map((sec) =>
        sec.subId === subId
          ? {
              ...sec,
              html: text
                ? academicTextToHtml(text)
                : '<p class="text-muted italic">(Belum ada isi)</p>',
            }
          : sec
      )
    );
  };
  const [toolbarFont, setToolbarFont] = useState("Times New Roman");
  const [toolbarSize, setToolbarSize] = useState("12");
  const [layoutDraft, setLayoutDraft] = useState<LayoutPreferences>(
    parseLayoutPreferences(null)
  );
  const [canEditorUndo, setCanEditorUndo] = useState(false);
  const [canEditorRedo, setCanEditorRedo] = useState(false);
  const editorHistoryRef = useRef<{
    past: string[];
    future: string[];
    lastHtml: string;
  }>({
    past: [],
    future: [],
    lastHtml: "",
  });
  const undoTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const syncHistoryFlags = () => {
    setCanEditorUndo(editorHistoryRef.current.past.length > 0);
    setCanEditorRedo(editorHistoryRef.current.future.length > 0);
  };

  const resetEditorHistory = (html: string) => {
    if (undoTimerRef.current) {
      clearTimeout(undoTimerRef.current);
      undoTimerRef.current = null;
    }
    editorHistoryRef.current = { past: [], future: [], lastHtml: html };
    syncHistoryFlags();
  };

  const flushPendingHistory = () => {
    if (undoTimerRef.current) {
      clearTimeout(undoTimerRef.current);
      undoTimerRef.current = null;
      const el = editorRef.current;
      if (el) editorHistoryRef.current.lastHtml = el.innerHTML;
    }
  };

  const pushSnapshotNow = () => {
    flushPendingHistory();
    const el = editorRef.current;
    if (!el) return;
    const html = el.innerHTML;
    const h = editorHistoryRef.current;
    if (h.past[h.past.length - 1] !== html) {
      h.past = [...h.past.slice(-49), html];
    }
    h.future = [];
    h.lastHtml = html;
    syncHistoryFlags();
  };

  const handleEditorInputHistory = () => {
    const el = editorRef.current;
    if (!el) return;
    if (!undoTimerRef.current) {
      const h = editorHistoryRef.current;
      if (h.past[h.past.length - 1] !== h.lastHtml) {
        h.past = [...h.past.slice(-49), h.lastHtml];
      }
      h.future = [];
      syncHistoryFlags();
    } else {
      clearTimeout(undoTimerRef.current);
    }
    undoTimerRef.current = setTimeout(() => {
      undoTimerRef.current = null;
      if (editorRef.current) {
        editorHistoryRef.current.lastHtml = editorRef.current.innerHTML;
      }
    }, 400);
  };

  const handleEditorUndo = () => {
    if (sectionLocked) return;
    flushPendingHistory();
    const el = editorRef.current;
    const h = editorHistoryRef.current;
    if (!el || h.past.length === 0) return;
    const prev = h.past.pop()!;
    h.future.push(el.innerHTML);
    el.innerHTML = prev;
    h.lastHtml = prev;
    syncHistoryFlags();
    markDirty();
    el.focus();
  };

  const handleEditorRedo = () => {
    if (sectionLocked) return;
    flushPendingHistory();
    const el = editorRef.current;
    const h = editorHistoryRef.current;
    if (!el || h.future.length === 0) return;
    const next = h.future.pop()!;
    h.past.push(el.innerHTML);
    el.innerHTML = next;
    h.lastHtml = next;
    syncHistoryFlags();
    markDirty();
    el.focus();
  };

  const refreshReferences = async () => {
    try {
      const res = await authFetch(
        `/api/references?projectId=${encodeURIComponent(projectId)}`
      );
      const data = await res.json();
      if (!res.ok) return [];
      const list = (data.references || []) as ReferenceItem[];
      setReferences(list);
      return list;
    } catch {
      return [];
    }
  };

  const setEditorContent = (text: string) => {
    const html = academicTextToHtml(text);
    wordEditorRef.current?.setHtml(html);
    resetEditorHistory(html);
  };

  useEffect(() => {
    async function init() {
      setLoading(true);
      const [proj] = await Promise.all([
        loadProject(projectId),
        refreshReferences(),
      ]);
      if (proj) {
        setProject(proj);
        if (proj.chapters && proj.chapters.length > 0)
          setChapters(proj.chapters);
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
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [projectId]);

  // Sinkronkan fullDocSections saat struktur bab/sub-bab berubah dari Daftar Isi.
  useEffect(() => {
    if (loading) return;
    void syncFullDocSections(chapters, activeChapterId, readEditorText());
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

  const readEditorText = (): string => {
    if (wordEditorRef.current)
      return htmlToAcademicText(wordEditorRef.current.getHtml());
    return content;
  };

  const markDirty = () => setSaved(false);

  const syncSelection = useCallback(() => {
    const el = editorRef.current;
    const sel = typeof window !== "undefined" ? window.getSelection() : null;
    if (!el || !sel || sel.rangeCount === 0) {
      setSelectedText("");
      return;
    }
    const anchor = sel.anchorNode;
    if (anchor && el.contains(anchor)) {
      rangeRef.current = sel.getRangeAt(0).cloneRange();
      setSelectedText(sel.toString().trim());
    } else {
      setSelectedText("");
    }
  }, []);

  useEffect(() => {
    document.addEventListener("selectionchange", syncSelection);
    return () => document.removeEventListener("selectionchange", syncSelection);
  }, [syncSelection]);

  const exec = (command: string, value?: string) => {
    pushSnapshotNow();
    editorRef.current?.focus();
    document.execCommand(command, false, value);
    if (editorRef.current)
      editorHistoryRef.current.lastHtml = editorRef.current.innerHTML;
    markDirty();
    syncSelection();
  };

  // execCommand fontSize hanya menerima 1–7; bungkus hasilnya lalu ganti ke pt sebenarnya.
  const applyFontSize = (pt: number) => {
    const el = editorRef.current;
    if (!el) return;
    pushSnapshotNow();
    el.focus();
    document.execCommand("fontSize", false, "7");
    el.querySelectorAll('font[size="7"]').forEach((node) => {
      const span = document.createElement("span");
      span.style.fontSize = `${pt}pt`;
      span.innerHTML = node.innerHTML;
      node.replaceWith(span);
    });
    editorHistoryRef.current.lastHtml = el.innerHTML;
    markDirty();
    syncSelection();
  };

  const insertMarker = (marker: string) => {
    if (sectionLocked) return;
    pushSnapshotNow();
    editorRef.current?.focus();
    document.execCommand("insertText", false, `${marker} `);
    if (editorRef.current)
      editorHistoryRef.current.lastHtml = editorRef.current.innerHTML;
    markDirty();
  };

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
      void handleSave();
    }, 3000);
    return () => {
      if (autoSaveTimerRef.current) clearTimeout(autoSaveTimerRef.current);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [saved, content, activeChapterId]);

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
    } finally {
      savingRef.current = false;
    }
  };

  const handleSaveBlueprint = async (nextBlueprint: ResearchBlueprint) => {
    if (!project) return;
    setBlueprintSaving(true);
    try {
      const updatedProject: Project = {
        ...project,
        research_blueprint: nextBlueprint,
      };
      setProject(updatedProject);
      await saveProject(updatedProject);
      setSaved(true);
      setSaveTime(
        new Date().toLocaleTimeString("id-ID", {
          hour: "2-digit",
          minute: "2-digit",
        })
      );
      setPendingDraftBlueprint(null);
      setBlueprintOpen(false);
    } finally {
      setBlueprintSaving(false);
    }
  };

  const handleGenerateBlueprintDraft =
    async (): Promise<ResearchBlueprint | null> => {
      if (!project) return null;
      setBlueprintSaving(true);
      setAiError("");
      try {
        const liveText = readEditorText();
        const chapterSummaries = await Promise.all(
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
            const mergedText = mergeChapterContent(
              ch,
              activeChapterId,
              liveText,
              localContents
            ).trim();
            return mergedText
              ? `BAB ${toRomanNumeral(ch.chapter_number)} ${ch.title}: ${mergedText.slice(0, 800)}`
              : "";
          })
        );
        const existingChaptersText = chapterSummaries
          .filter(Boolean)
          .join("\n\n")
          .slice(0, 5000);

        const res = await authFetch("/api/ai/blueprint", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            action: "draft",
            title: project.title,
            method: project.method,
            initialDataText:
              project.data_awal || project.initial_data_text || "",
            existingChaptersText,
          }),
        });
        const data = await res.json();
        if (!res.ok || !data.blueprint) {
          setAiError(data.error || "Gagal membuat draf Research Blueprint.");
          return null;
        }
        // Kembalikan draf untuk ditinjau pengguna (ADR-0001: tidak langsung menimpa Blueprint tersimpan).
        return data.blueprint as ResearchBlueprint;
      } catch (err) {
        setAiError(
          (err as Error).message || "Gagal membuat draf Research Blueprint."
        );
        return null;
      } finally {
        setBlueprintSaving(false);
      }
    };

  const handleQuickDraftBlueprint = async () => {
    const draft = await handleGenerateBlueprintDraft();
    if (!draft) return;
    setPendingDraftBlueprint(draft);
    setBlueprintOpen(true);
  };

  const handleSyncBlueprintFromChapter = async (): Promise<Record<
    string,
    unknown
  > | null> => {
    if (!project || !activeChapter) return null;
    setAiError("");
    try {
      const localContents: Record<string, string> = {};
      await Promise.all(
        activeChapter.subchapters.map(async (sub) => {
          localContents[sub.id] =
            sub.id === activeChapterId
              ? readEditorText()
              : await loadChapterContent(projectId, sub.id);
        })
      );
      const chapterText = mergeChapterContent(
        activeChapter,
        activeChapterId,
        readEditorText(),
        localContents
      );

      const res = await authFetch("/api/ai/blueprint", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "sync",
          method: project.method,
          chapterNumber: activeChapter.chapter_number,
          chapterTitle: activeChapter.title,
          chapterText,
          currentBlueprint: project.research_blueprint,
        }),
      });
      const data = await res.json();
      if (!res.ok || !data.proposed) {
        setAiError(
          data.error || "Gagal mengekstrak usulan sinkronisasi Blueprint."
        );
        return null;
      }
      return data.proposed as Record<string, unknown>;
    } catch (err) {
      setAiError(
        (err as Error).message ||
          "Gagal mengekstrak usulan sinkronisasi Blueprint."
      );
      return null;
    }
  };

  const blueprintStatus = evaluateBlueprintStatus(
    project?.research_blueprint,
    project?.method
  );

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
          r.metadata?.url ||
          (r.file_url?.startsWith("http") ? r.file_url : undefined),
      }));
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
    if (content || editorRef.current || wordEditorRef.current) {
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
    setActiveChapterId(subId);
    setLeftOpen(false);
    let c = await loadChapterContent(projectId, subId);
    if (seq !== switchSeqRef.current) return;
    if (!c) {
      const chapter = chapters.find((ch) =>
        ch.subchapters.some((s) => s.id === subId)
      );
      c = chapter ? extractSubchapterContent(chapter, subId) : "";
    }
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

  const callAi = async (payload: Record<string, unknown>): Promise<string> => {
    setAiLoading(true);
    setAiError("");
    setAiNotice("");
    try {
      const res = await authFetch("/api/ai/generate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Gagal menghasilkan teks");
      const warnings = Array.isArray(data.warnings)
        ? data.warnings.map(String).join(" ")
        : "";
      if (warnings) setAiNotice(warnings);
      return String(data.text || "");
    } catch (error) {
      setAiError((error as Error).message);
      return "";
    } finally {
      setAiLoading(false);
    }
  };

  const baseAiPayload = () => ({
    projectId,
    chapterTitle: activeChapter
      ? `BAB ${toRomanNumeral(activeChapter.chapter_number)}`
      : "BAB I",
    chapterNumber: activeChapter?.chapter_number ?? 1,
    subchapterTitle: activeSubchapter?.title || "Latar Belakang",
    subchapterId: activeSubchapter?.id,
  });

  const captureSnapshot = () => {
    if (wordEditorRef.current) setAiSnapshot(wordEditorRef.current.getHtml());
  };

  const handleAutoWrite = async () => {
    if (sectionLocked) return;
    const targetSubId = activeChapterId;
    const descendants = activeChapter
      ? collectDescendantSubchapters(
          activeChapter.subchapters ?? [],
          targetSubId
        )
      : [];

    if (descendants.length === 0) {
      const text = await callAi({ ...baseAiPayload(), action: "auto_write" });
      if (!text) return;
      if (loadedChapterRef.current !== targetSubId) {
        const prev = await loadChapterContent(projectId, targetSubId);
        const nextText = prev ? `${prev}\n\n${text}` : text;
        await saveChapterContent(projectId, targetSubId, nextText);
        updateFullDocSection(targetSubId, nextText);
        await refreshReferences();
        return;
      }
      captureSnapshot();
      wordEditorRef.current?.appendHtml(academicTextToHtml(text));
      markDirty();
      await refreshReferences();
      return;
    }

    try {
      const childSummary = descendants
        .map((d) => `${d.id} ${d.title}`)
        .join(", ");
      setBatchProgress(
        `Menulis pengantar ${activeSubchapter?.title || targetSubId}…`
      );
      const introText = await callAi({
        ...baseAiPayload(),
        action: "auto_write",
        prompt: `Sub-bab ini memiliki anak sub-bab berikut: ${childSummary}. Tulis HANYA 1 paragraf pengantar singkat (2–4 kalimat) sebagai deskripsi pembuka sebelum masuk ke anak sub-bab tersebut. Jangan membahas detail isi anak sub-babnya.`,
      });
      if (introText) {
        if (loadedChapterRef.current === targetSubId && wordEditorRef.current) {
          captureSnapshot();
          wordEditorRef.current.appendHtml(academicTextToHtml(introText));
          markDirty();
        } else {
          const prev = await loadChapterContent(projectId, targetSubId);
          const nextText = prev ? `${prev}\n\n${introText}` : introText;
          await saveChapterContent(projectId, targetSubId, nextText);
          updateFullDocSection(targetSubId, nextText);
        }
      }

      for (let i = 0; i < descendants.length; i++) {
        const child = descendants[i];
        if (child.locked) continue;
        setBatchProgress(
          `Menulis ${child.id} ${child.title} (${i + 1}/${descendants.length})…`
        );
        const childText = await callAi({
          ...baseAiPayload(),
          subchapterTitle: child.title,
          subchapterId: child.id,
          action: "auto_write",
        });
        if (!childText) continue;
        if (loadedChapterRef.current === child.id && wordEditorRef.current) {
          captureSnapshot();
          wordEditorRef.current.appendHtml(academicTextToHtml(childText));
          markDirty();
        } else {
          const prevChild = await loadChapterContent(projectId, child.id);
          const nextChild = prevChild
            ? `${prevChild}\n\n${childText}`
            : childText;
          await saveChapterContent(projectId, child.id, nextChild);
          updateFullDocSection(child.id, nextChild);
        }
      }

      await refreshReferences();
    } finally {
      setBatchProgress("");
    }
  };

  const handleWriteChapter = async () => {
    if (!activeChapter || activeChapter.is_locked || aiLoading) return;
    setAiLoading(true);
    setAiError("");
    setAiNotice("");
    try {
      let targetChapter = activeChapter;
      if (
        targetChapter.chapter_number >= 2 &&
        (targetChapter.subchapters ?? []).length === 0
      ) {
        setBatchProgress("Menyusun struktur sub-bab…");
        const sugRes = await authFetch("/api/ai/suggest-subchapters", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            projectId,
            chapterId: targetChapter.id,
            chapterNumber: targetChapter.chapter_number,
            title: targetChapter.title,
            chapterTitle: `BAB ${toRomanNumeral(targetChapter.chapter_number)}: ${normalizeChapterTitle(targetChapter.title)}`,
            targetLevel: 2,
            method: project?.method,
            researchType: project?.title,
            guidelineNote: targetChapter.guidelineNote,
            blueprint: project?.research_blueprint,
          }),
        });
        const sugData = await sugRes.json();
        if (
          sugRes.ok &&
          Array.isArray(sugData.suggestions) &&
          sugData.suggestions.length > 0
        ) {
          const { chapter: renumbered } = renumberChapterSubchapters({
            ...targetChapter,
            subchapters: sugData.suggestions.map(
              (s: Record<string, unknown>, idx: number) => ({
                id: String(s.id || crypto.randomUUID()),
                title: String(s.title || "Sub-bab"),
                parent_id: null,
                level: 2 as const,
                enabled: true,
                order: idx + 1,
                locked: false,
              })
            ),
          });
          targetChapter = renumbered;
          const nextChapters = chapters.map((ch) =>
            ch.id === renumbered.id ? renumbered : ch
          );
          setChapters(nextChapters);
          if (project)
            await saveProject({ ...project, chapters: nextChapters });
        }
      }

      const queue = (targetChapter.subchapters ?? []).filter(
        (s) => !s.locked && s.enabled !== false
      );
      if (queue.length === 0) {
        setAiNotice("Semua sub-bab pada bab ini terkunci atau belum tersedia.");
        return;
      }

      let prevText = "";
      for (let i = 0; i < queue.length; i += 1) {
        const sub = queue[i];
        setBatchProgress(
          `Menulis ${sub.id} ${sub.title} (${i + 1}/${queue.length})…`
        );
        const res = await authFetch("/api/ai/generate", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            projectId,
            chapterTitle: `BAB ${toRomanNumeral(targetChapter.chapter_number)}`,
            chapterNumber: targetChapter.chapter_number,
            subchapterTitle: sub.title,
            subchapterId: sub.id,
            previousSubchapterText: prevText,
            action: "auto_write",
          }),
        });
        const data = await res.json();
        if (!res.ok) throw new Error(data.error || `Gagal menulis ${sub.id}`);
        const generated = String(data.text || "");
        if (generated) {
          await saveChapterContent(projectId, sub.id, generated);
          updateFullDocSection(sub.id, generated);
          prevText = generated;
          if (sub.id === activeSubchapter?.id) {
            setContent(generated);
            wordEditorRef.current?.setHtml(academicTextToHtml(generated));
          }
        }
      }

      setBatchProgress("Memperbarui ringkasan konteks bab…");
      await authFetch("/api/chapter-context", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          projectId,
          chapterNumber: targetChapter.chapter_number,
          blueprint: project?.research_blueprint,
        }),
      });
      await refreshReferences();
      setAiNotice(
        `Bab ${toRomanNumeral(targetChapter.chapter_number)} selesai ditulis (${queue.length} sub-bab).`
      );
    } catch (error) {
      setAiError((error as Error).message);
    } finally {
      setBatchProgress(null);
      setAiLoading(false);
    }
  };

  const handleRevise = async () => {
    if (!aiInstruction.trim() || sectionLocked) return;
    if (!wordEditorRef.current) return;
    const targetSubId = activeChapterId;

    if (selectedText) {
      const surrounding = htmlToAcademicText(wordEditorRef.current.getHtml());
      const text = await callAi({
        ...baseAiPayload(),
        action: "revise_selection",
        instruction: aiInstruction,
        selectedText,
        surroundingText: surrounding,
      });
      if (!text || loadedChapterRef.current !== targetSubId) return;
      captureSnapshot();
      wordEditorRef.current.replaceSelection(text);
      markDirty();
      setSelectedText("");
      return;
    }

    const current = htmlToAcademicText(wordEditorRef.current.getHtml());
    if (!current.trim()) {
      setAiError("Tulis atau pilih teks terlebih dahulu untuk direvisi.");
      return;
    }
    const text = await callAi({
      ...baseAiPayload(),
      action: "revise_instruction",
      instruction: aiInstruction,
      currentContent: current,
    });
    if (!text || loadedChapterRef.current !== targetSubId) return;
    captureSnapshot();
    wordEditorRef.current.setHtml(academicTextToHtml(text));
    markDirty();
  };

  const undoAi = () => {
    if (wordEditorRef.current && aiSnapshot !== null) {
      wordEditorRef.current.setHtml(aiSnapshot);
      markDirty();
      setAiSnapshot(null);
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

  const manuscriptText = [
    ...chapters
      .filter((ch) => ch.id !== activeChapter?.id)
      .map((ch) => ch.content),
    content,
  ].join("\n\n");
  const frontMatter = generateFrontMatter(
    chapters,
    manuscriptText,
    layoutDraft.numbering_style
  );

  const handleReferenceSearch = async () => {
    if (referenceSearching) return;
    setReferenceSearching(true);
    setReferenceError("");
    try {
      const query = [
        project?.title,
        activeChapter?.title,
        activeSubchapter?.title,
      ]
        .filter(Boolean)
        .join(" ");
      const res = await authFetch("/api/references/search", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          projectId,
          query,
          minYear: refSettings.minYear,
          language: refSettings.language,
          refOrigin: refSettings.refOrigin,
          refSource: refSettings.refSource,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Gagal mencari referensi");
      setReferences((data.references || []) as ReferenceItem[]);
    } catch (error) {
      setReferenceError((error as Error).message);
    } finally {
      setReferenceSearching(false);
    }
  };

  const handleReferenceUpload = async (file?: File) => {
    if (!file) return;
    setReferenceBusy(true);
    setReferenceError("");
    try {
      const fd = new FormData();
      fd.append("file", file);
      const extractRes = await authFetch("/api/references/extract", {
        method: "POST",
        body: fd,
      });
      const extracted = await extractRes.json();
      const extractedText = String(extracted.extractedText || "");
      if (!extractRes.ok || !extractedText) {
        throw new Error(extracted.error || "Gagal mengekstrak referensi");
      }

      const suggested = extracted.suggestedMetadata ?? {};
      const supabase = createClient();
      const { data: auth } = await supabase.auth.getUser();
      let fileUrl: string | undefined;
      if (auth.user) {
        const safeName = file.name.replace(/[^a-zA-Z0-9._-]+/g, "-");
        const path = `${auth.user.id}/${projectId}/${crypto.randomUUID()}-${safeName}`;
        const { error } = await supabase.storage
          .from("reference-docs")
          .upload(path, file, {
            contentType: file.type,
            upsert: false,
          });
        if (!error) fileUrl = path;
      }

      const res = await authFetch("/api/references", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          projectId,
          fileUrl,
          extractedText,
          metadata: {
            title: String(
              suggested.title || file.name.replace(/\.[^.]+$/, "")
            ).slice(0, 300),
            authors: Array.isArray(suggested.authors)
              ? suggested.authors.map(String).slice(0, 20)
              : [],
            year:
              typeof suggested.year === "number"
                ? suggested.year
                : new Date().getFullYear(),
            sourceType: referenceType,
            fileName: file.name,
          },
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Gagal menyimpan referensi");
      await refreshReferences();
    } catch (error) {
      setReferenceError((error as Error).message);
    } finally {
      setReferenceBusy(false);
    }
  };

  const [pendingDeleteRefId, setPendingDeleteRefId] = useState<string | null>(
    null
  );

  const handleReferenceDelete = (id: string) => {
    setPendingDeleteRefId(id);
  };

  const confirmReferenceDelete = async () => {
    const id = pendingDeleteRefId;
    setPendingDeleteRefId(null);
    if (!id) return;
    setReferenceBusy(true);
    setReferenceError("");
    try {
      const res = await authFetch(
        `/api/references?id=${encodeURIComponent(id)}&projectId=${encodeURIComponent(projectId)}`,
        { method: "DELETE" }
      );
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Gagal menghapus referensi");
      await refreshReferences();
    } catch (error) {
      setReferenceError((error as Error).message);
    } finally {
      setReferenceBusy(false);
    }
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
      {/* Top bar */}
      <header className="flex min-h-14 shrink-0 items-center justify-between gap-3 border-b border-line bg-paper px-4 sm:px-5">
        <div className="flex min-w-0 items-center gap-2">
          <button
            onClick={() => setLeftOpen(!leftOpen)}
            className="flex h-9 w-9 shrink-0 items-center justify-center rounded-md text-muted hover:bg-accent-soft hover:text-ink lg:hidden"
            aria-label="Navigasi bab"
          >
            {leftOpen ? (
              <X className="h-4 w-4" />
            ) : (
              <Menu className="h-4 w-4" />
            )}
          </button>
          <Link
            href="/dashboard"
            className="flex h-9 w-9 shrink-0 items-center justify-center rounded-md text-muted hover:bg-accent-soft hover:text-ink"
            aria-label="Kembali ke dasbor"
          >
            <ArrowLeft className="h-4 w-4" />
          </Link>
          <div className="hidden h-5 w-px shrink-0 bg-line sm:block" />
          <div className="min-w-0">
            <h1 className="truncate text-sm font-semibold text-ink sm:text-base">
              {project?.title || "Proyek"}
            </h1>
            <p className="hidden text-xs text-muted sm:block">
              {activeChapter
                ? `BAB ${toRomanNumeral(activeChapter.chapter_number)}`
                : "BAB I"}{" "}
              · {activeSubchapter?.title || "Latar Belakang"}
            </p>
          </div>
        </div>

        <div className="flex shrink-0 items-center gap-2">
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
            onClick={() => setBlueprintOpen(true)}
            className="inline-flex min-h-9 items-center gap-1.5 rounded-md border border-line bg-paper px-3 text-sm font-medium text-ink hover:border-accent hover:text-accent"
            title="Buka Research Blueprint"
          >
            <BookOpen className="h-4 w-4 text-accent" />
            <span className="hidden sm:inline">Blueprint</span>
            <span
              className={`rounded-full px-1.5 py-0.5 text-[10px] font-semibold ${
                blueprintStatus.status === "lengkap"
                  ? "bg-emerald-500/15 text-emerald-700 dark:text-emerald-300"
                  : "bg-amber-500/15 text-amber-700 dark:text-amber-300"
              }`}
            >
              {blueprintStatus.status === "lengkap" ? "Lengkap" : "Belum Diisi"}
            </span>
          </button>
          <button
            onClick={handleSave}
            className="inline-flex min-h-9 items-center gap-1.5 rounded-md border border-line bg-paper px-3 text-sm font-medium text-ink hover:border-accent hover:text-accent"
          >
            <Save className="h-4 w-4" />
            <span className="hidden sm:inline">Simpan</span>
          </button>
          <button
            onClick={handleOpenAudit}
            className="inline-flex min-h-9 items-center gap-1.5 rounded-md border border-line bg-paper px-3 text-sm font-medium text-ink hover:border-accent hover:text-accent"
            title="Audit Kelayakan Pra-Ekspor"
          >
            <ClipboardCheck className="h-4 w-4" />
            <span className="hidden md:inline">Audit Naskah</span>
          </button>
          <button
            onClick={handleExport}
            disabled={exporting}
            className="inline-flex min-h-9 items-center gap-1.5 rounded-md bg-ink px-3 text-sm font-semibold text-white hover:bg-accent disabled:opacity-50 sm:px-4"
          >
            {exporting ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <Download className="h-4 w-4" />
            )}
            <span className="hidden sm:inline">Ekspor DOCX</span>
          </button>
          <button
            onClick={() => setRightOpen(!rightOpen)}
            className="flex h-9 w-9 items-center justify-center rounded-md text-muted hover:bg-accent-soft hover:text-ink xl:hidden"
            aria-label="Asisten AI"
          >
            <Sparkles className="h-4 w-4" />
          </button>
        </div>
      </header>

      {/* Workspace */}
      <div className="relative flex min-h-0 flex-1">
        {/* Left sidebar */}
        <aside
          className={`absolute inset-y-0 left-0 z-20 flex w-[268px] flex-col border-r border-line bg-paper transition-transform duration-200 lg:relative lg:translate-x-0 ${leftOpen ? "translate-x-0" : "-translate-x-full"}`}
        >
          <div className="flex h-11 shrink-0 items-center justify-between border-b border-line px-4">
            <h2 className="text-xs font-semibold uppercase tracking-wider text-muted">
              Daftar isi
            </h2>
            <button
              onClick={() => setLeftOpen(false)}
              className="rounded p-1 text-muted hover:text-ink lg:hidden"
              aria-label="Tutup navigasi"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
          <nav className="flex-1 overflow-y-auto p-3" aria-label="Daftar bab">
            <ChapterTree
              chapters={chapters}
              activeChapterId={activeChapterId}
              projectId={projectId}
              projectTitle={project?.title}
              method={project?.method}
              blueprint={project?.research_blueprint}
              guidelineText={
                typeof project?.guideline?.chapter_templates === "object"
                  ? JSON.stringify(project.guideline.chapter_templates).slice(
                      0,
                      2000
                    )
                  : undefined
              }
              onChange={(next, idMap) => {
                if (idMap && Object.keys(idMap).length > 0) {
                  const oldIds = new Set(
                    chapters.flatMap((ch) => ch.subchapters.map((s) => s.id))
                  );
                  const newIds = new Set(
                    next.flatMap((ch) => ch.subchapters.map((s) => s.id))
                  );
                  const removedIds = [...oldIds].filter(
                    (id) => !newIds.has(id)
                  );
                  renameChapterContentKeys(projectId, idMap, removedIds);
                  setActiveChapterId((current) => idMap[current] ?? current);
                }
                setChapters(next);
                if (project) saveProject({ ...project, chapters: next });
              }}
              onSelect={handleChapterClick}
            />
          </nav>
          <div className="shrink-0 border-t border-line p-3 space-y-0.5">
            <button
              onClick={handleAddChapter}
              className="flex w-full items-center gap-2 rounded-md px-3 py-2 text-sm text-muted hover:bg-accent-soft hover:text-ink"
            >
              <Plus className="h-4 w-4" /> Tambah Bab
            </button>
            <button
              onClick={openFormatModal}
              className="flex w-full items-center gap-2 rounded-md px-3 py-2 text-sm text-muted hover:bg-accent-soft hover:text-ink"
            >
              <Settings className="h-4 w-4" /> Pengaturan Format Proyek
            </button>
          </div>
        </aside>

        {leftOpen ? (
          <div
            className="absolute inset-0 z-10 bg-ink/30 lg:hidden"
            onClick={() => setLeftOpen(false)}
            aria-hidden="true"
          />
        ) : null}

        {/* Center editor */}
        <main className="flex min-w-0 flex-1 flex-col overflow-hidden">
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
          className={`absolute inset-y-0 right-0 z-20 flex w-[336px] flex-col border-l border-line bg-paper transition-transform duration-200 xl:relative xl:translate-x-0 ${rightOpen ? "translate-x-0" : "translate-x-full"}`}
        >
          <div className="flex h-11 shrink-0 items-center justify-between border-b border-line px-4">
            <h2 className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-muted">
              <Sparkles className="h-3.5 w-3.5 text-accent" /> Asisten AI
            </h2>
            <button
              onClick={() => setRightOpen(false)}
              className="rounded p-1 text-muted hover:text-ink xl:hidden"
              aria-label="Tutup asisten AI"
            >
              <X className="h-4 w-4" />
            </button>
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
                disabled={aiLoading || sectionLocked}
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
                {sectionLocked ? "Bagian terkunci" : "Tulis Otomatis"}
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
              <div className="flex items-center justify-between">
                <h4 className="text-xs font-semibold text-muted">
                  Referensi terverifikasi
                </h4>
                <span className="text-xs tabular-nums text-muted">
                  {references.length}
                </span>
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
                Tidak wajib mengunggah PDF atau DOCX — AI otomatis mencari
                jurnal ilmiah dan data resmi valid dari internet saat menulis.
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
              <button
                type="button"
                onClick={handleReferenceSearch}
                disabled={referenceSearching}
                className="flex min-h-10 w-full items-center justify-center gap-2 rounded-md border border-accent/40 bg-accent-soft px-3 text-xs font-semibold text-accent hover:border-accent disabled:opacity-50"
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
                <ul className="space-y-1.5">
                  {references.map((ref) => {
                    const rawLink = ref.metadata?.doi
                      ? `https://doi.org/${ref.metadata.doi.replace(/^https?:\/\/doi\.org\//i, "")}`
                      : ref.metadata?.url ||
                        (ref.file_url?.startsWith("http")
                          ? ref.file_url
                          : null);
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
                  Belum ada referensi tersimpan. Gunakan tombol Cari Referensi
                  Otomatis atau unggah PDF/DOCX; AI juga mencari sumber internet
                  otomatis bila Anda belum mengunggah file.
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

      {/* Format project modal */}
      <Modal
        isOpen={formatOpen}
        onClose={() => setFormatOpen(false)}
        title="Pengaturan Format Proyek"
        actionLabel="Tutup"
      >
        <div className="space-y-5">
          <TypographySection
            layout={layoutDraft}
            update={(patch) =>
              setLayoutDraft((prev) => ({ ...prev, ...patch }))
            }
          />
          <NumberingSection
            layout={layoutDraft}
            update={(patch) =>
              setLayoutDraft((prev) => ({ ...prev, ...patch }))
            }
          />
          <PaperMarginSection
            layout={layoutDraft}
            update={(patch) =>
              setLayoutDraft((prev) => ({ ...prev, ...patch }))
            }
          />
          <PageNumberSection
            layout={layoutDraft}
            update={(patch) =>
              setLayoutDraft((prev) => ({ ...prev, ...patch }))
            }
          />
          <SpacingSection
            layout={layoutDraft}
            update={(patch) =>
              setLayoutDraft((prev) => ({ ...prev, ...patch }))
            }
          />
          <HierarchyCitationSection
            layout={layoutDraft}
            update={(patch) =>
              setLayoutDraft((prev) => ({ ...prev, ...patch }))
            }
          />

          <div className="rounded-lg border border-line bg-canvas p-4">
            <h4 className="mb-3 text-sm font-semibold text-ink">
              Pratinjau Daftar Isi, Tabel, Gambar
            </h4>
            <div className="grid gap-4 sm:grid-cols-3">
              <div>
                <p className="mb-1 text-xs font-semibold uppercase tracking-wide text-muted">
                  Daftar Isi
                </p>
                <ul className="space-y-0.5 text-xs leading-5 text-ink">
                  {frontMatter.toc.slice(0, 10).map((entry) => (
                    <li
                      key={entry.id}
                      style={{ paddingLeft: `${(entry.level - 1) * 8}px` }}
                    >
                      {entry.label}
                    </li>
                  ))}
                </ul>
              </div>
              <div>
                <p className="mb-1 text-xs font-semibold uppercase tracking-wide text-muted">
                  Daftar Tabel
                </p>
                <ul className="space-y-0.5 text-xs leading-5 text-ink">
                  {frontMatter.lot.length ? (
                    frontMatter.lot.map((entry) => (
                      <li key={entry.id}>{entry.label}</li>
                    ))
                  ) : (
                    <li className="text-muted">Belum ada</li>
                  )}
                </ul>
              </div>
              <div>
                <p className="mb-1 text-xs font-semibold uppercase tracking-wide text-muted">
                  Daftar Gambar
                </p>
                <ul className="space-y-0.5 text-xs leading-5 text-ink">
                  {frontMatter.lof.length ? (
                    frontMatter.lof.map((entry) => (
                      <li key={entry.id}>{entry.label}</li>
                    ))
                  ) : (
                    <li className="text-muted">Belum ada</li>
                  )}
                </ul>
              </div>
            </div>
          </div>

          <button
            onClick={saveFormat}
            className="inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-md bg-ink px-5 text-sm font-semibold text-white hover:bg-accent"
          >
            <Save className="h-4 w-4" /> Simpan Format Proyek
          </button>
        </div>
      </Modal>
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
