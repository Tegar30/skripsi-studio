"use client";

import { useState } from "react";
import { ChevronDown, Plus, Trash2 } from "lucide-react";
import type { Chapter, SubChapter } from "@/lib/types";

interface Props {
  chapters: Chapter[];
  onChange: (chapters: Chapter[]) => void;
  activeChapterId?: string | null;
  onSelect?: (subId: string) => void;
}

export function ChapterTree({ chapters, onChange, activeChapterId, onSelect }: Props) {
  const [expanded, setExpanded] = useState<Record<string, boolean>>({});

  const toggleExpanded = (id: string) => {
    setExpanded((prev) => ({ ...prev, [id]: !prev[id] }));
  };

  const updateChapters = (updated: Chapter[]) => {
    onChange(updated);
  };

  const addSub = (chapterId: string) => {
    const updated = chapters.map((ch) => {
      if (ch.id !== chapterId) return ch;
      const newSub: SubChapter = {
        id: crypto.randomUUID(),
        title: "Sub-bab Baru",
        level: 2,
        enabled: true,
        order: (ch.subchapters?.length ?? 0) + 1,
      };
      return { ...ch, subchapters: [...(ch.subchapters ?? []), newSub] };
    });
    updateChapters(updated);
  };

  const deleteChapter = (chapterId: string) => {
    const updated = chapters.filter((ch) => ch.id !== chapterId);
    updateChapters(updated);
  };

  const deleteSub = (chapterId: string, subId: string) => {
    const updated = chapters.map((ch) => {
      if (ch.id !== chapterId) return ch;
      return { ...ch, subchapters: (ch.subchapters ?? []).filter((s) => s.id !== subId) };
    });
    updateChapters(updated);
  };

  return (
    <div>
      {chapters.map((chapter) => (
        <div key={chapter.id} className="mb-0.5">
          <div className="flex w-full items-center gap-2 rounded-md px-3 py-2 text-left text-sm font-semibold text-ink hover:bg-accent-soft">
            <button onClick={() => toggleExpanded(chapter.id)} className="flex items-center gap-2">
              <ChevronDown className={`h-3.5 w-3.5 shrink-0 text-muted transition-transform ${expanded[chapter.id] ? "" : "-rotate-90"}`} />
              <span className="truncate">BAB {chapter.chapter_number} · {chapter.title}</span>
            </button>
            <button onClick={() => deleteChapter(chapter.id)} className="ml-auto rounded p-1 text-muted hover:bg-accent-soft hover:text-red-600">
              <Trash2 className="h-3.5 w-3.5" />
            </button>
          </div>
          {expanded[chapter.id] ? (
            <div className="ml-5 mt-0.5 space-y-0.5 border-l border-line pl-2">
              {(chapter.subchapters ?? []).map((sub) => (
                <div key={sub.id} className={`flex items-center gap-2 rounded-md px-3 py-2 text-left text-sm ${activeChapterId === sub.id ? "bg-accent-soft font-medium text-accent" : "text-muted hover:bg-accent-soft/50 hover:text-ink"}`}>
                  <button onClick={() => addSub(chapter.id)} className="rounded p-1 text-muted hover:text-ink">
                    <Plus className="h-3.5 w-3.5" />
                  </button>
                  <span className="flex-1 truncate" onClick={() => onSelect?.(sub.id)}>{sub.title}</span>
                  <button onClick={() => deleteSub(chapter.id, sub.id)} className="rounded p-1 text-muted hover:bg-accent-soft hover:text-red-600">
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              ))}
              <button onClick={() => addSub(chapter.id)} className="ml-3 rounded p-1 text-sm text-muted hover:bg-accent-soft hover:text-ink">
                + Sub-bab
              </button>
            </div>
          ) : null}
        </div>
      ))}
    </div>
  );
}