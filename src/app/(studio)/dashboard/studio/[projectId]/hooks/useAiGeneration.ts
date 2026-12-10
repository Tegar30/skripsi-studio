import {
  useRef,
  useState,
  useEffect,
  type MutableRefObject,
  type RefObject,
} from "react";
import { authFetch } from "@/lib/supabase";
import {
  collectDescendantSubchapters,
  isSubchapterLocked,
  loadChapterContent,
  mergeChapterContent,
  normalizeChapterTitle,
  renumberChapterSubchapters,
  saveChapterContent,
  saveProject,
  splitGeneratedSubsections,
  toRomanNumeral,
} from "@/lib/project-store";
import {
  canSpawnChildren,
  directChildSubchapters,
  subchapterLevel,
  buildGeneratedSubchapters,
} from "@/lib/chapter-tree";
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

  // Shared state for Phase 1 (generateSubtree) and Phase 2 materialization
  const generatedTexts: Record<string, string> = {};
  const spawnRecords: Array<{
    parentId: string;
    parentLevel: number;
    subsections: Array<{ title: string; body: string; depth: number }>;
    orderStart: number;
  }> = [];

  // Hard reset of the phase collect buffers. Called at the start of every
  // write handler; without it a second run would re-materialize stale
  // spawn records / texts from the previous run (duplicate children).
  // Mutates in place (no rebind) — react-hooks/immutability forbids
  // reassigning closure captures from async-reachable functions.
  const resetGeneration = () => {
    for (const key of Object.keys(generatedTexts)) delete generatedTexts[key];
    spawnRecords.length = 0;
  };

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
    } catch (error) {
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

  const generateSubtree = async (
    sub: SubChapter,
    prevText: string
  ): Promise<string> => {
    let lastText = prevText;

    if (isSubchapterLocked(sub)) {
      // Locked: skip its own text write, recurse unlocked children
      const children = directChildSubchapters(
        activeChapter?.subchapters ?? [],
        sub.id
      );
      for (const child of children) {
        lastText = await generateSubtree(child, lastText);
      }
      return lastText;
    }

    // Unlocked node
    const children = directChildSubchapters(
      activeChapter?.subchapters ?? [],
      sub.id
    );

    if (children.length > 0) {
      // Unlocked node with children: write short intro (existing prompt)
      const introText = await callAi({
        ...baseAiPayload(),
        subchapterTitle: sub.title,
        subchapterId: sub.id,
        previousSubchapterText: lastText,
        action: "auto_write",
        prompt: `Sub-bab ini memiliki anak sub-bab berikut: ${children
          .map((d) => `${d.id} ${d.title}`)
          .join(
            ", "
          )}. Tulis HANYA 1 paragraf pengantar singkat (2–4 kalimat) sebagai deskripsi pembuka sebelum masuk ke anak sub-bab tersebut. Jangan membahas detail isi anak sub-babnya.`,
      });

      if (introText) {
        generatedTexts[sub.id] = introText;
        lastText = introText;
      }

      // Recurse children
      for (const child of children) {
        lastText = await generateSubtree(child, lastText);
      }
    } else {
      // Unlocked leaf: call AI
      const childText = await callAi({
        ...baseAiPayload(),
        subchapterTitle: sub.title,
        subchapterId: sub.id,
        previousSubchapterText: lastText,
        action: "auto_write",
      });

      if (!childText) {
        return lastText;
      }

      const split = splitGeneratedSubsections(childText);

      if (split && canSpawnChildren(sub)) {
        // Record spawn for later materialization
        const existingSiblings = activeChapter?.subchapters ?? [];
        const orderStart = existingSiblings.filter(
          (s) => s.parent_id === sub.id
        ).length;
        spawnRecords.push({
          parentId: sub.id,
          parentLevel: subchapterLevel(sub),
          subsections: split.subsections.map((s) => ({
            title: s.title,
            body: s.body,
            depth: s.depth,
          })),
          orderStart,
        });
        // Use split.intro as node text
        if (split.intro) {
          generatedTexts[sub.id] = split.intro;
          lastText = split.intro;
        }
      } else {
        generatedTexts[sub.id] = childText;
        lastText = childText;
      }
    }

    return lastText;
  };

  // Shared Phase 2 materialization: builds temp children from spawnRecords,
  // renumbers once, remaps text keys, saves, sets chapters + saves project,
  // merges chapter content, and returns the final chapter.
  // Also updates the editor if the active sub-bab was written.
  // ponytail: reload the active sub-bab after materialization so the editor
  // view refreshes (setContent/setHtml), matching pre-refactor behavior.
  // Loaded from generatedTexts before the idMap remap, per activeSubchapterIdRef.
  const refreshActiveEditor = () => {
    const activeId = activeSubchapterIdRef.current;
    if (!activeId) return;
    const text = generatedTexts[activeId];
    if (text === undefined) return;
    setContent(text);
    wordEditorRef.current?.setHtml(academicTextToHtml(text));
  };

  const materializePhase2 = async (baseChapter: Chapter): Promise<Chapter> => {
    const allTempChildren: SubChapter[] = [];

    for (const record of spawnRecords) {
      const { subchapters: tempChildren } = buildGeneratedSubchapters({
        parentId: record.parentId,
        parentLevel: record.parentLevel,
        subsections: record.subsections,
        orderStart: record.orderStart,
        seed: crypto.randomUUID().slice(0, 8),
      });

      allTempChildren.push(...tempChildren);
    }

    // Append temp children to base chapter subchapters
    const updatedSubchapters = [
      ...(baseChapter.subchapters ?? []),
      ...allTempChildren,
    ];

    // Renumber ONCE
    const chapterForRenumber: Chapter = {
      ...baseChapter,
      subchapters: updatedSubchapters,
    };
    const { chapter: renumberedChapter, idMap } = renumberChapterSubchapters({
      ...chapterForRenumber,
      subchapters: updatedSubchapters,
    });

    // Remap collected text keys through idMap
    const remappedTexts: Record<string, string> = {};
    for (const [id, text] of Object.entries(generatedTexts)) {
      const newId = idMap[id] ?? id;
      remappedTexts[newId] = text;
    }

    // Save each text
    await Promise.all(
      Object.entries(remappedTexts).map(async ([id, text]) =>
        saveChapterContent(projectId, id, text)
      )
    );

    // Set chapters + save project
    const chapterToSave = {
      ...baseChapter,
      subchapters: updatedSubchapters,
      content: "",
      is_locked: baseChapter.is_locked,
      guidelineNote: baseChapter.guidelineNote,
    };
    const updatedChapters = chapters.map((ch) =>
      ch.id === chapterToSave.id ? renumberedChapter : ch
    );
    setChapters(updatedChapters);
    await saveProject({
      ...project,
      chapters: updatedChapters,
    } as unknown as Project);

    // Merge chapter content
    const finalTargetId = idMap[chapterToSave.id] ?? chapterToSave.id;
    const mergedContent = mergeChapterContent(
      renumberedChapter,
      finalTargetId,
      "",
      remappedTexts
    );

    // Update the active chapter
    const finalChapter: Chapter = {
      ...renumberedChapter,
      content: mergedContent,
    };
    const finalChapters = chapters.map((ch) =>
      ch.id === chapterToSave.id ? finalChapter : ch
    );
    setChapters(finalChapters);
    await saveProject({
      ...project,
      chapters: finalChapters,
    } as unknown as Project);

    setAiNotice(
      `Dibuat ${allTempChildren.length} anak sub-bab otomatis di bawah ${chapterToSave.id}.`
    );
    refreshActiveEditor();
    await refreshReferences();

    return finalChapter;
  };

  const handleAutoWrite = async () => {
    resetGeneration();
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

    await generateSubtree(targetSub, "");

    // Phase 2: materialize (only if spawn records exist)
    if (spawnRecords.length > 0) {
      await materializePhase2(activeChapter!);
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
    resetGeneration();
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
        // Use shared generateSubtree for each writable level-2 sub-tree
        prevText = await generateSubtree(sub, prevText);
        // After generateSubtree, prevText holds the last written text;
        // the active subchapter content update is handled by the shared Phase 2.
      }

      // Phase 2: shared materialization
      if (spawnRecords.length > 0) {
        await materializePhase2(targetChapter);
      } else {
        // Backward compatible: unlocked targets with no H3/H4 in AI output
        // behave as before — apply generated texts inline. Chapter-write
        // previously overwrote via saveChapterContent; preserve that here
        // (applyGeneratedSection appends, which would duplicate on re-run).
        for (const [id, text] of Object.entries(generatedTexts)) {
          await saveChapterContent(projectId, id, text);
          updateFullDocSection(id, text);
        }
        refreshActiveEditor();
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
