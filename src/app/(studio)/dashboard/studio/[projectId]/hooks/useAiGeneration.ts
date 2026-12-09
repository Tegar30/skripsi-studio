import { useRef, useState, type MutableRefObject, type RefObject } from "react";
import { authFetch } from "@/lib/supabase";
import {
  collectDescendantSubchapters,
  loadChapterContent,
  mergeChapterContent,
  normalizeChapterTitle,
  renumberChapterSubchapters,
  renameChapterContentKeys,
  saveChapterContent,
  saveProject,
  splitGeneratedSubsections,
  toRomanNumeral,
} from "@/lib/project-store";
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
  activeSubchapterIdRef.current = activeSubchapter?.id;

  const handleCancelAi = () => {
    if (!aiAbortRef.current) return;
    abortReasonRef.current = "user";
    aiAbortRef.current.abort();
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
      const subs = activeChapter?.subchapters ?? [];
      const idx = subs.findIndex((s) => s.id === targetSubId);
      const prevText =
        idx > 0 ? await loadChapterContent(projectId, subs[idx - 1].id) : "";
      const text = await callAi({
        ...baseAiPayload(),
        ...(prevText ? { previousSubchapterText: prevText } : {}),
        action: "auto_write",
      });
      if (!text) return;
      const split = splitGeneratedSubsections(text);
      if (split && activeChapter && project) {
        const existingSubs = activeChapter.subchapters ?? [];
        const baseOrder = existingSubs.filter(
          (s) => s.parent_id === targetSubId
        ).length;
        const tempChildren: SubChapter[] = split.subsections.map((sub, i) => ({
          id: `${targetSubId}.__auto_${Date.now()}_${i}`,
          title: sub.title,
          order: baseOrder + i,
          parent_id: targetSubId,
          enabled: true,
        }));
        const { chapter: renumberedChapter, idMap } =
          renumberChapterSubchapters({
            ...activeChapter,
            subchapters: [...existingSubs, ...tempChildren],
          });
        const renumbered = renumberedChapter.subchapters;
        const finalTargetId = idMap[targetSubId] ?? targetSubId;
        const childEntries = tempChildren.map((c, i) => ({
          id: idMap[c.id] ?? c.id,
          body: split.subsections[i].body,
        }));

        const localContents: Record<string, string> = {};
        renameChapterContentKeys(projectId, idMap, []);
        await Promise.all(
          childEntries.map(async ({ id, body }) => {
            localContents[id] = body;
            await saveChapterContent(projectId, id, body);
          })
        );

        const introText = split.intro;
        if (introText) {
          if (
            loadedChapterRef.current === targetSubId &&
            wordEditorRef.current
          ) {
            captureSnapshot();
            wordEditorRef.current.appendHtml(academicTextToHtml(introText));
            markDirty();
          } else {
            await saveChapterContent(projectId, finalTargetId, introText);
          }
          localContents[finalTargetId] = introText;
        }

        const updatedChapter: Chapter = {
          ...activeChapter,
          subchapters: renumbered,
          content: mergeChapterContent(
            { ...activeChapter, subchapters: renumbered },
            finalTargetId,
            introText,
            localContents
          ),
        };
        const updatedChapters = chapters.map((ch) =>
          ch.id === activeChapter.id ? updatedChapter : ch
        );
        setChapters(updatedChapters);
        await saveProject({ ...project, chapters: updatedChapters });
        setAiNotice(
          `Dibuat ${childEntries.length} anak sub-bab otomatis di bawah ${finalTargetId}.`
        );
        await refreshReferences();
        return;
      }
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
      await onSaveNow?.();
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

      let prevText = introText || "";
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
            await saveProject({ ...project, chapters: nextChapters });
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
        const childSubs = collectDescendantSubchapters(
          targetChapter.subchapters ?? [],
          sub.id
        );
        const introPrompt =
          childSubs.length > 0
            ? `Sub-bab ini memiliki anak sub-bab berikut: ${childSubs.map((d) => `${d.id} ${d.title}`).join(", ")}. Tulis HANYA 1 paragraf pengantar singkat (2–4 kalimat) sebagai deskripsi pembuka sebelum masuk ke anak sub-bab tersebut. Jangan membahas detail isi anak sub-babnya.`
            : undefined;
        aiAbortRef.current?.abort();
        const controller = new AbortController();
        aiAbortRef.current = controller;
        abortReasonRef.current = null;
        const timeoutId = window.setTimeout(() => {
          abortReasonRef.current = "timeout";
          controller.abort();
        }, 120_000);
        let res: Response;
        try {
          res = await authFetch("/api/ai/generate", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            signal: controller.signal,
            body: JSON.stringify({
              projectId,
              chapterTitle: `BAB ${toRomanNumeral(targetChapter.chapter_number)}: ${normalizeChapterTitle(targetChapter.title)}`,
              chapterNumber: targetChapter.chapter_number,
              subchapterTitle: sub.title,
              subchapterId: sub.id,
              previousSubchapterText: prevText,
              ...(introPrompt ? { prompt: introPrompt } : {}),
              action: "auto_write",
            }),
          });
        } finally {
          window.clearTimeout(timeoutId);
          if (aiAbortRef.current === controller) aiAbortRef.current = null;
        }
        const data = await res.json();
        if (!res.ok) throw new Error(data.error || `Gagal menulis ${sub.id}`);
        const generated = String(data.text || "");
        if (generated) {
          await saveChapterContent(projectId, sub.id, generated);
          updateFullDocSection(sub.id, generated);
          prevText = generated;
          if (sub.id === activeSubchapterIdRef.current) {
            setContent(generated);
            wordEditorRef.current?.setHtml(academicTextToHtml(generated));
          }
        }
      }

      await refreshReferences();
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
