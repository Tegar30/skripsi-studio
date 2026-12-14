import { useState } from "react";
import { authFetch } from "@/lib/supabase";
import { loadChapterContent, saveProject } from "@/lib/project-store";
import { mergeChapterContent, toRomanNumeral } from "@/lib/chapter-tree";
import {
  evaluateBlueprintStatus,
  type ResearchBlueprint,
} from "@/lib/research-blueprint";
import type { Chapter, Project } from "@/lib/types";

export function useBlueprintSync({
  projectId,
  project,
  setProject,
  chapters,
  activeChapter,
  activeChapterId,
  readEditorText,
  onSaved,
  onError,
}: {
  projectId: string;
  project: Project | null;
  setProject: (p: Project) => void;
  chapters: Chapter[];
  activeChapter?: Chapter;
  activeChapterId: string;
  readEditorText: () => string;
  onSaved: (time: string) => void;
  onError: (msg: string) => void;
}) {
  const [blueprintOpen, setBlueprintOpen] = useState(false);
  const [blueprintSaving, setBlueprintSaving] = useState(false);
  const [pendingDraftBlueprint, setPendingDraftBlueprint] =
    useState<ResearchBlueprint | null>(null);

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
      onSaved(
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
      onError("");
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
          onError(data.error || "Gagal membuat draf Research Blueprint.");
          return null;
        }
        // Kembalikan draf untuk ditinjau pengguna (ADR-0001: tidak langsung menimpa Blueprint tersimpan).
        return data.blueprint as ResearchBlueprint;
      } catch (err) {
        onError(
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
    onError("");
    try {
      const liveText = readEditorText();
      const localContents: Record<string, string> = {};
      await Promise.all(
        activeChapter.subchapters.map(async (sub) => {
          localContents[sub.id] =
            sub.id === activeChapterId
              ? liveText
              : await loadChapterContent(projectId, sub.id);
        })
      );
      const criticalRe =
        /rumusan|tujuan|hipotesis|simpulan|kesimpulan|fokus|variabel|metode|teknik analisis/i;
      const chapterText = activeChapter.subchapters
        .map((sub) => {
          const raw = (localContents[sub.id] || "").trim();
          if (!raw) return "";
          const limit = criticalRe.test(sub.title) ? 2500 : 1500;
          const clipped =
            raw.length > limit ? `${raw.slice(0, limit - 1)}…` : raw;
          return `[${sub.id} ${sub.title}]\n${clipped}`;
        })
        .filter(Boolean)
        .join("\n\n");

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
        onError(
          data.error || "Gagal mengekstrak usulan sinkronisasi Blueprint."
        );
        return null;
      }
      return data.proposed as Record<string, unknown>;
    } catch (err) {
      onError(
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

  return {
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
  };
}
