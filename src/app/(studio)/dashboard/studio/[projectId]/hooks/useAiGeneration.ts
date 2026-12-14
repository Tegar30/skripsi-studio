import {
  useRef,
  useState,
  useEffect,
  type MutableRefObject,
  type RefObject,
} from "react";
import { authFetch } from "@/lib/supabase";
import {
  loadChapterContent,
  saveChapterContent,
  saveProject,
} from "@/lib/project-store";
import {
  collectDescendantSubchapters,
  isSubchapterLocked,
  normalizeChapterTitle,
  renumberChapterSubchapters,
  toRomanNumeral,
} from "@/lib/chapter-tree";
import {
  collectSubtreeGeneration,
  materializeSubtreeGeneration,
  type SpawnRecord,
} from "@/lib/ai-generation-engine";
import { academicTextToHtml, htmlToAcademicText } from "@/lib/rich-text";
import type { WordEditorHandle } from "@/components/studio/WordEditor";
import type { Chapter, Project, SubChapter } from "@/lib/types";

export function useAiGeneration({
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
  onSaveNow,
}: {
  projectId: string;
  project: Project | null;
  chapters: Chapter[];
  setChapters: (chapters: Chapter[]) => void;
  activeChapter?: Chapter;
  activeSubchapter?: SubChapter;
  activeChapterId: string;
  sectionLocked: boolean;
  wordEditorRef: RefObject<WordEditorHandle | null>;
  loadedChapterRef: MutableRefObject<string | null>;
  setContent: (text: string) => void;
  markDirty: () => void;
  updateFullDocSection: (subId: string, text: string) => void;
  refreshReferences: () => Promise<unknown>;
  onSaveNow?: () => Promise<void>;
}) {
  const [aiInstruction, setAiInstruction] = useState("");
  const [aiLoading, setAiLoading] = useState(false);
  const [aiError, setAiError] = useState("");
  const [aiNotice, setAiNotice] = useState("");
  const [batchProgress, setBatchProgress] = useState<string | null>(null);
  const [selectedText, setSelectedText] = useState("");
  const [aiSnapshot, setAiSnapshot] = useState<string | null>(null);
  const aiAbortRef = useRef<AbortController | null>(null);
  const abortReasonRef = useRef<"timeout" | "user" | null>(null);
  const activeSubchapterIdRef = useRef(activeSubchapter?.id);

  useEffect(() => {
    activeSubchapterIdRef.current = activeSubchapter?.id;
  }, [activeSubchapter?.id]);

  const handleCancelAi = () => {
    if (!aiAbortRef.current) return;
    abortReasonRef.current = "user";
    aiAbortRef.current.abort();
  };

  // Step 1: Search context references (non-blocking on failure)
  const searchContext = async (
    topic: string,
    subchapterTitle: string,
    field: string,
    location?: string
  ): Promise<{ added: number; plan: string[] } | null> => {
    try {
      const res = await authFetch("/api/search/context", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          projectId,
          topic,
          subchapterTitle,
          field,
          location,
        }),
      });
      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        setAiNotice(
          `Pencarian referensi: ${err.error || "tidak berhasil"} — melanjutkan dengan referensi yang ada.`
        );
        return null;
      }
      const data = await res.json();
      if (data.added > 0) {
        setAiNotice(
          `${data.added} referensi baru ditemukan (${data.plan.join(", ")}).`
        );
        await refreshReferences();
      }
      return { added: data.added, plan: data.plan };
    } catch {
      setAiNotice(
        "Pencarian referensi gagal (jaringan) — melanjutkan dengan referensi yang ada."
      );
      return null;
    }
  };

  const callAi = async (payload: Record<string, unknown>): Promise<string> => {
    aiAbortRef.current?.abort();
    const controller = new AbortController();
    aiAbortRef.current = controller;
    abortReasonRef.current = null;
    const timeoutId = window.setTimeout(() => {
      abortReasonRef.current = "timeout";
      controller.abort();
    }, 120_000);

    setAiLoading(true);
    setAiError("");
    setAiNotice("");
    try {
      const res = await authFetch("/api/ai/generate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
        signal: controller.signal,
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Gagal menghasilkan teks");
      const warnings = Array.isArray(data.warnings)
        ? data.warnings.map(String).join(" ")
        : "";
      if (warnings) setAiNotice(warnings);
      return String(data.text || "");
    } catch (error) {
      if ((error as Error).name === "AbortError") {
        if (abortReasonRef.current === "timeout") {
          setAiError(
            "Permintaan AI melebihi batas waktu 120 detik. Silakan coba lagi."
          );
        } else {
          setAiNotice("Proses AI dibatalkan.");
        }
        return "";
      }
      setAiError((error as Error).message);
      return "";
    } finally {
      window.clearTimeout(timeoutId);
      if (aiAbortRef.current === controller) {
        aiAbortRef.current = null;
      }
      setAiLoading(false);
    }
  };

  const baseAiPayload = () => ({
    projectId,
    chapterTitle: activeChapter
      ? `BAB ${toRomanNumeral(activeChapter.chapter_number)}: ${normalizeChapterTitle(activeChapter.title)}`
      : "BAB I",
    chapterNumber: activeChapter?.chapter_number ?? 1,
    subchapterTitle: activeSubchapter?.title || "Latar Belakang",
    subchapterId: activeSubchapter?.id,
  });

  const captureSnapshot = () => {
    if (wordEditorRef.current) setAiSnapshot(wordEditorRef.current.getHtml());
  };

  const refreshActiveEditor = (generatedTexts: Record<string, string>) => {
    const activeId = activeSubchapterIdRef.current;
    if (!activeId) return;
    const text = generatedTexts[activeId];
    if (text === undefined) return;
    setContent(text);
    wordEditorRef.current?.setHtml(academicTextToHtml(text));
  };

  const persistMaterializedPhase2 = async (
    baseChapter: Chapter,
    generatedTexts: Record<string, string>,
    spawnRecords: SpawnRecord[]
  ): Promise<Chapter> => {
    const { renumberedChapter, finalChapter, remappedTexts, spawnedCount } =
      materializeSubtreeGeneration({
        baseChapter,
        generatedTexts,
        spawnRecords,
      });

    await Promise.all(
      Object.entries(remappedTexts).map(async ([id, text]) =>
        saveChapterContent(projectId, id, text)
      )
    );

    const updatedChapters = chapters.map((ch) =>
      ch.id === baseChapter.id ? renumberedChapter : ch
    );
    setChapters(updatedChapters);
    await saveProject({
      ...project,
      chapters: updatedChapters,
    } as unknown as Project);

    const finalChapters = chapters.map((ch) =>
      ch.id === baseChapter.id ? finalChapter : ch
    );
    setChapters(finalChapters);
    await saveProject({
      ...project,
      chapters: finalChapters,
    } as unknown as Project);

    setAiNotice(
      `Dibuat ${spawnedCount} anak sub-bab otomatis di bawah ${baseChapter.id}.`
    );
    refreshActiveEditor(generatedTexts);
    await refreshReferences();

    return finalChapter;
  };

  const handleAutoWrite = async () => {
    // Chapter-level lock still aborts the whole flow
    if (activeChapter?.is_locked) return;

    // Search context references first (non-blocking)
    if (activeSubchapter) {
      await searchContext(
        project?.title || "",
        activeSubchapter.title,
        "Umum",
        undefined
      );
    }

    // Subchapter-level lock: enabled button, skips own content,
    // writes only unlocked descendants, skips spawning new children
    if (isSubchapterLocked(activeSubchapter)) {
      const targetSubId = activeChapterId;
      const descendants = activeChapter
        ? collectDescendantSubchapters(
            activeChapter.subchapters ?? [],
            targetSubId
          )
        : [];

      if (descendants.length === 0) {
        setAiNotice("Bagian terkunci: tidak ada turunan untuk ditulis.");
        return;
      }

      // Locked target with descendants: skip intro write,
      // run the existing descendant loop (skips child.locked),
      // skip spawning new children
      setBatchProgress(
        `Menulis pengantar ${activeSubchapter?.title || targetSubId}…`
      );
      let prevText = "";
      for (let i = 0; i < descendants.length; i++) {
        const child = descendants[i];
        if (child.locked) {
          const existing = await loadChapterContent(projectId, child.id);
          if (existing) prevText = existing;
          continue;
        }
        setBatchProgress(
          `Menulis ${child.id} ${child.title} (${i + 1}/${descendants.length})…`
        );
        const childText = await callAi({
          ...baseAiPayload(),
          subchapterTitle: child.title,
          subchapterId: child.id,
          previousSubchapterText: prevText,
          action: "auto_write",
        });
        if (!childText) continue;
        prevText = childText;
        await applyGeneratedSection(child.id, childText);
      }

      await refreshReferences();
      return;
    }

    // Two-phase auto-write: Phase 1 collects AI writes + spawn records without mutating state,
    // Phase 2 materializes in one renumber pass.

    // Start Phase 1: walk the target subtree depth-first
    const targetSubIdRef = activeChapterId;
    const targetSub = activeChapter?.subchapters.find(
      (s) => s.id === targetSubIdRef
    ) ?? { id: targetSubIdRef, title: "" };

    const { generatedTexts, spawnRecords } = await collectSubtreeGeneration({
      rootSub: targetSub,
      allSubchapters: activeChapter?.subchapters ?? [],
      deps: {
        callAi: (req) =>
          callAi({
            ...baseAiPayload(),
            ...req,
            action: "auto_write",
          }),
      },
    });

    // Phase 2: materialize (only if spawn records exist)
    if (spawnRecords.length > 0) {
      await persistMaterializedPhase2(
        activeChapter!,
        generatedTexts,
        spawnRecords
      );
    } else {
      // Backward compatible: unlocked targets with no H3/H4 in AI output
      // behave as before — apply generated texts inline
      for (const [id, text] of Object.entries(generatedTexts)) {
        await applyGeneratedSection(id, text);
      }
      await onSaveNow?.();
      await refreshReferences();
    }
  };

  const handleWriteChapter = async () => {
    if (!activeChapter || activeChapter.is_locked || aiLoading) return;
    setAiLoading(true);
    setAiError("");
    setAiNotice("");
    try {
      // Search context references first (non-blocking)
      if (activeChapter) {
        await searchContext(
          project?.title || "",
          activeChapter.title,
          "Umum",
          undefined
        );
      }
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
            researchType: (project as { research_type?: string } | null)
              ?.research_type,
            projectTitle: project?.title,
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
            await saveProject({
              ...project,
              chapters: nextChapters,
            } as unknown as Project);
        }
      }

      const enabledSubs = (targetChapter.subchapters ?? []).filter(
        (s) => s.enabled !== false
      );
      if (enabledSubs.every((s) => s.locked)) {
        setAiNotice("Semua sub-bab pada bab ini terkunci atau belum tersedia.");
        return;
      }

      let prevText = "";
      let writtenCount = 0;
      const totalWritable = enabledSubs.filter((s) => !s.locked).length;
      const generatedTexts: Record<string, string> = {};
      const spawnRecords: SpawnRecord[] = [];
      for (let i = 0; i < enabledSubs.length; i += 1) {
        const sub = enabledSubs[i];
        if (sub.locked) {
          const existing = await loadChapterContent(projectId, sub.id);
          if (existing) prevText = existing;
          continue;
        }
        writtenCount += 1;
        setBatchProgress(
          `Menulis ${sub.id} ${sub.title} (${writtenCount}/${totalWritable})…`
        );
        const collected = await collectSubtreeGeneration({
          rootSub: sub,
          allSubchapters: targetChapter.subchapters ?? [],
          initialPrevText: prevText,
          deps: {
            callAi: (req) =>
              callAi({
                ...baseAiPayload(),
                ...req,
                action: "auto_write",
              }),
          },
        });
        Object.assign(generatedTexts, collected.generatedTexts);
        spawnRecords.push(...collected.spawnRecords);
        prevText = collected.lastText;
      }

      // Phase 2: shared materialization
      if (spawnRecords.length > 0) {
        await persistMaterializedPhase2(
          targetChapter,
          generatedTexts,
          spawnRecords
        );
      } else {
        // Backward compatible: unlocked targets with no H3/H4 in AI output
        // behave as before — apply generated texts inline. Chapter-write
        // previously overwrote via saveChapterContent; preserve that here
        // (applyGeneratedSection appends, which would duplicate on re-run).
        for (const [id, text] of Object.entries(generatedTexts)) {
          await saveChapterContent(projectId, id, text);
          updateFullDocSection(id, text);
        }
        refreshActiveEditor(generatedTexts);
        await onSaveNow?.();
        await refreshReferences();
      }

      setAiNotice(
        `Bab ${toRomanNumeral(targetChapter.chapter_number)} selesai ditulis (${totalWritable} sub-bab).`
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
      if (!text) return;
      if (loadedChapterRef.current === targetSubId && wordEditorRef.current) {
        captureSnapshot();
        wordEditorRef.current.replaceSelection(text);
        markDirty();
      }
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
    if (!text) return;
    if (loadedChapterRef.current === targetSubId && wordEditorRef.current) {
      captureSnapshot();
      wordEditorRef.current.setHtml(academicTextToHtml(text));
      markDirty();
    }
  };

  const applyGeneratedSection = async (
    subId: string,
    text: string
  ): Promise<void> => {
    if (loadedChapterRef.current === subId && wordEditorRef.current) {
      captureSnapshot();
      wordEditorRef.current.appendHtml(academicTextToHtml(text));
      markDirty();
    } else {
      const prev = await loadChapterContent(projectId, subId);
      const nextText = prev ? `${prev}\n\n${text}` : text;
      await saveChapterContent(projectId, subId, nextText);
      updateFullDocSection(subId, nextText);
    }
  };

  const undoAi = () => {
    if (wordEditorRef.current && aiSnapshot !== null) {
      wordEditorRef.current.setHtml(aiSnapshot);
      markDirty();
      setAiSnapshot(null);
    }
  };

  return {
    aiInstruction,
    setAiInstruction,
    aiLoading,
    aiError,
    setAiError,
    aiNotice,
    setAiNotice,
    batchProgress,
    selectedText,
    setSelectedText,
    aiSnapshot,
    setAiSnapshot,
    handleAutoWrite,
    handleWriteChapter,
    handleRevise,
    handleCancelAi,
    undoAi,
  };
}
