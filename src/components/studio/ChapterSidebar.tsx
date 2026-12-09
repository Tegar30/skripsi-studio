"use client";

import { X, Plus, Settings } from "lucide-react";
import { ChapterTree } from "@/components/structure/ChapterTree";
import { renameChapterContentKeys } from "@/lib/project-store";
import type { Chapter, Project } from "@/lib/types";

interface ChapterSidebarProps {
  isOpen: boolean;
  onClose: () => void;
  chapters: Chapter[];
  activeChapterId: string;
  projectId: string;
  project: Project | null;
  onChaptersChange: (chapters: Chapter[]) => void;
  onActiveChapterChange: (id: string) => void;
  onSelectChapter: (id: string) => void;
  onAddChapter: () => void;
  onOpenFormatModal: () => void;
}

export function ChapterSidebar({
  isOpen,
  onClose,
  chapters,
  activeChapterId,
  projectId,
  project,
  onChaptersChange,
  onActiveChapterChange,
  onSelectChapter,
  onAddChapter,
  onOpenFormatModal,
}: ChapterSidebarProps) {
  const handleChapterTreeChange = (
    next: Chapter[],
    idMap?: Record<string, string>
  ) => {
    if (idMap && Object.keys(idMap).length > 0) {
      const oldIds = new Set(
        chapters.flatMap((ch) => ch.subchapters.map((s) => s.id))
      );
      const newIds = new Set(
        next.flatMap((ch) => ch.subchapters.map((s) => s.id))
      );
      const removedIds = [...oldIds].filter((id) => !newIds.has(id));
      renameChapterContentKeys(projectId, idMap, removedIds);
      onActiveChapterChange(idMap[activeChapterId] ?? activeChapterId);
    }
    onChaptersChange(next);
  };

  return (
    <>
      <aside
        className={`absolute inset-y-0 left-0 z-20 flex w-[268px] flex-col border-r border-line bg-paper transition-transform duration-200 lg:relative lg:translate-x-0 ${isOpen ? "translate-x-0" : "-translate-x-full"}`}
      >
        <div className="flex h-11 shrink-0 items-center justify-between border-b border-line px-4">
          <h2 className="text-xs font-semibold uppercase tracking-wider text-muted">
            Daftar isi
          </h2>
          <button
            onClick={onClose}
            className="inline-flex min-h-11 min-w-11 items-center justify-center rounded p-1 text-muted hover:text-ink lg:hidden"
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
            onChange={handleChapterTreeChange}
            onSelect={onSelectChapter}
          />
        </nav>
        <div className="shrink-0 border-t border-line p-3 space-y-0.5">
          <button
            onClick={onAddChapter}
            className="flex min-h-11 w-full items-center gap-2 rounded-md px-3 py-2 text-sm text-muted hover:bg-accent-soft hover:text-ink"
          >
            <Plus className="h-4 w-4" /> Tambah Bab
          </button>
          <button
            onClick={onOpenFormatModal}
            className="flex min-h-11 w-full items-center gap-2 rounded-md px-3 py-2 text-sm text-muted hover:bg-accent-soft hover:text-ink"
          >
            <Settings className="h-4 w-4" /> Pengaturan Format Proyek
          </button>
        </div>
      </aside>

      {isOpen ? (
        <div
          className="absolute inset-0 z-10 bg-ink/30 lg:hidden"
          onClick={onClose}
          aria-hidden="true"
        />
      ) : null}
    </>
  );
}
