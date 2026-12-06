"use client";

import { useState, type ReactNode } from "react";
import {
  ChevronDown, Plus, Trash2, Pencil, Lock, Unlock, Sparkles, Loader2,
} from "lucide-react";
import { authFetch } from "@/lib/supabase";
import type { Chapter, SubChapter } from "@/lib/types";

type SubLevel = 2 | 3 | 4;

interface Props {
  chapters: Chapter[];
  onChange: (chapters: Chapter[]) => void;
  activeChapterId?: string | null;
  onSelect?: (subId: string) => void;
  projectId?: string;
  /** Konteks untuk memanggil saran AI struktur. Opsional. */
  projectTitle?: string;
  method?: string;
}

function levelOf(sub: SubChapter): SubLevel {
  if (sub.level === 2 || sub.level === 3 || sub.level === 4) return sub.level;
  return sub.parent_id ? 3 : 2;
}

function childLevel(level: SubLevel): SubLevel | null {
  if (level === 2) return 3;
  if (level === 3) return 4;
  return null;
}

function buildChildrenMap(subchapters: SubChapter[]): Map<string, SubChapter[]> {
  const map = new Map<string, SubChapter[]>();
  for (const sub of subchapters) {
    const key = sub.parent_id ?? "";
    const list = map.get(key) ?? [];
    list.push(sub);
    map.set(key, list);
  }
  for (const list of map.values()) {
    list.sort((a, b) => (a.order ?? 0) - (b.order ?? 0));
  }
  return map;
}

export function ChapterTree({ chapters, onChange, activeChapterId, onSelect, projectId, projectTitle, method }: Props) {
  const [expanded, setExpanded] = useState<Record<string, boolean>>({});
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editValue, setEditValue] = useState("");
  const [busyId, setBusyId] = useState<string | null>(null);

  const toggle = (id: string) => setExpanded((prev) => ({ ...prev, [id]: !prev[id] }));

  const patchChapter = (chapterId: string, patch: (chapter: Chapter) => Chapter) => {
    onChange(chapters.map((ch) => (ch.id === chapterId ? patch(ch) : ch)));
  };

  const startEdit = (id: string, title: string) => {
    setEditingId(id);
    setEditValue(title);
  };

  const commitEdit = (chapterId: string, subId: string) => {
    const value = editValue.trim();
    if (value) {
      patchChapter(chapterId, (ch) => ({
        ...ch,
        subchapters: ch.subchapters.map((sub) => (sub.id === subId ? { ...sub, title: value } : sub)),
      }));
    }
    setEditingId(null);
  };

  const addChild = (chapterId: string, parent: SubChapter) => {
    const nextLevel = childLevel(levelOf(parent));
    if (!nextLevel) return;
    patchChapter(chapterId, (ch) => {
      const siblings = ch.subchapters.filter((sub) => sub.parent_id === parent.id);
      const newSub: SubChapter = {
        id: `${parent.id}.${siblings.length + 1}`,
        title: "Judul baru",
        parent_id: parent.id,
        level: nextLevel,
        enabled: true,
        order: siblings.length + 1,
        locked: false,
      };
      return { ...ch, subchapters: [...ch.subchapters, newSub] };
    });
    setExpanded((prev) => ({ ...prev, [parent.id]: true }));
  };

  const addTopSub = (chapterId: string) => {
    patchChapter(chapterId, (ch) => {
      const roots = ch.subchapters.filter((sub) => !sub.parent_id);
      const newSub: SubChapter = {
        id: `${ch.chapter_number}.${roots.length + 1}`,
        title: "Judul baru",
        parent_id: null,
        level: 2,
        enabled: true,
        order: roots.length + 1,
        locked: false,
      };
      return { ...ch, subchapters: [...ch.subchapters, newSub] };
    });
  };

  const toggleLock = (chapterId: string, subId: string) => {
    patchChapter(chapterId, (ch) => ({
      ...ch,
      subchapters: ch.subchapters.map((sub) => (sub.id === subId ? { ...sub, locked: !sub.locked } : sub)),
    }));
  };

  const removeSub = (chapterId: string, subId: string) => {
    patchChapter(chapterId, (ch) => {
      const removeIds = new Set<string>([subId]);
      let changed = true;
      while (changed) {
        changed = false;
        for (const sub of ch.subchapters) {
          if (sub.parent_id && removeIds.has(sub.parent_id) && !removeIds.has(sub.id)) {
            removeIds.add(sub.id);
            changed = true;
          }
        }
      }
      return { ...ch, subchapters: ch.subchapters.filter((sub) => !removeIds.has(sub.id)) };
    });
  };

  const suggestChildren = async (chapterId: string, parent: SubChapter) => {
    const nextLevel = childLevel(levelOf(parent));
    if (!nextLevel) return;
    const chapter = chapters.find((ch) => ch.id === chapterId);
    if (!chapter) return;
    const existingChildren = chapter.subchapters.filter((sub) => sub.parent_id === parent.id).map((sub) => sub.title);
    const existingTitles = chapter.subchapters.map((sub) => sub.title);

    setBusyId(parent.id);
    try {
      const res = await authFetch("/api/ai/suggest-subchapters", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          projectId,
          chapterId,
          parentId: parent.id,
          title: parent.title,
          targetLevel: nextLevel,
          method,
          researchType: projectTitle,
          existingChildren,
          existingTitles,
        }),
      });
      const data = (await res.json()) as { suggestions?: SubChapter[] };
      const suggestions = res.ok ? (data.suggestions ?? []) : [];
      if (suggestions.length > 0) {
        patchChapter(chapterId, (ch) => {
          const start = ch.subchapters.filter((sub) => sub.parent_id === parent.id).length;
          const additions = suggestions.map((suggestion, index) => ({
            ...suggestion,
            parent_id: parent.id,
            level: nextLevel,
            order: start + index + 1,
          }));
          return { ...ch, subchapters: [...ch.subchapters, ...additions] };
        });
        setExpanded((prev) => ({ ...prev, [parent.id]: true }));
      }
    } finally {
      setBusyId(null);
    }
  };

  const renderSubtree = (
    chapter: Chapter,
    parentId: string,
    childrenMap: Map<string, SubChapter[]>,
    depth: number
  ): ReactNode => {
    const children = childrenMap.get(parentId) ?? [];
    if (children.length === 0) return null;
    return (
      <div className={depth === 0 ? "ml-5 mt-0.5 space-y-0.5 border-l border-line pl-2" : "ml-4 mt-0.5 space-y-0.5 border-l border-line pl-2"}>
        {children.map((sub) => {
          const level = levelOf(sub);
          const hasChildren = (childrenMap.get(sub.id) ?? []).length > 0;
          const isEditing = editingId === sub.id;
          return (
            <div key={sub.id}>
              <div className={`group flex items-center gap-1 rounded-md px-2 py-1.5 text-sm ${activeChapterId === sub.id ? "bg-accent-soft font-medium text-accent" : "text-muted hover:bg-accent-soft/50 hover:text-ink"}`}>
                <button
                  onClick={() => toggle(sub.id)}
                  className={`shrink-0 rounded p-0.5 text-muted hover:text-ink ${hasChildren ? "" : "invisible"}`}
                  aria-label={expanded[sub.id] ? "Tutup" : "Buka"}
                >
                  <ChevronDown className={`h-3.5 w-3.5 transition-transform ${expanded[sub.id] ? "" : "-rotate-90"}`} />
                </button>

                {isEditing ? (
                  <input
                    autoFocus
                    value={editValue}
                    onChange={(e) => setEditValue(e.target.value)}
                    onBlur={() => commitEdit(chapter.id, sub.id)}
                    onKeyDown={(e) => {
                      if (e.key === "Enter") commitEdit(chapter.id, sub.id);
                      if (e.key === "Escape") setEditingId(null);
                    }}
                    className="min-w-0 flex-1 rounded border border-accent bg-paper px-1.5 py-0.5 text-sm text-ink focus:outline-none"
                    aria-label={`Judul ${sub.id}`}
                  />
                ) : (
                  <span
                    className="min-w-0 flex-1 truncate"
                    onClick={() => onSelect?.(sub.id)}
                    onDoubleClick={() => { if (!sub.locked) startEdit(sub.id, sub.title); }}
                    title={sub.locked ? "Terkunci" : "Klik dua kali untuk mengedit"}
                  >
                    <span className="text-[11px] tabular-nums text-muted mr-1">{sub.id}</span>
                    {sub.title}
                  </span>
                )}

                <span className="flex shrink-0 items-center gap-0.5 opacity-0 transition-opacity group-hover:opacity-100 focus-within:opacity-100">
                  {!sub.locked ? (
                    <>
                      <button onClick={() => startEdit(sub.id, sub.title)} className="rounded p-1 hover:bg-accent-soft" aria-label="Edit judul">
                        <Pencil className="h-3 w-3" />
                      </button>
                      {level < 4 ? (
                        <button onClick={() => addChild(chapter.id, sub)} className="rounded p-1 hover:bg-accent-soft" aria-label="Tambah anak">
                          <Plus className="h-3 w-3" />
                        </button>
                      ) : null}
                      {level < 4 ? (
                        <button
                          onClick={() => suggestChildren(chapter.id, sub)}
                          disabled={busyId === sub.id}
                          className="rounded p-1 hover:bg-accent-soft disabled:opacity-40"
                          aria-label="Saran AI"
                        >
                          {busyId === sub.id ? <Loader2 className="h-3 w-3 animate-spin" /> : <Sparkles className="h-3 w-3" />}
                        </button>
                      ) : null}
                      <button onClick={() => removeSub(chapter.id, sub.id)} className="rounded p-1 hover:bg-red-50 hover:text-red-600" aria-label="Hapus">
                        <Trash2 className="h-3 w-3" />
                      </button>
                    </>
                  ) : null}
                  <button onClick={() => toggleLock(chapter.id, sub.id)} className="rounded p-1 hover:bg-accent-soft" aria-label={sub.locked ? "Buka kunci" : "Kunci"}>
                    {sub.locked ? <Lock className="h-3 w-3 text-amber-600" /> : <Unlock className="h-3 w-3" />}
                  </button>
                </span>
              </div>
              {expanded[sub.id] ? renderSubtree(chapter, sub.id, childrenMap, depth + 1) : null}
            </div>
          );
        })}
      </div>
    );
  };

  return (
    <div>
      {chapters.map((chapter) => {
        const childrenMap = buildChildrenMap(chapter.subchapters ?? []);
        return (
          <div key={chapter.id} className="mb-0.5">
            <div className="flex w-full items-center gap-2 rounded-md px-3 py-2 text-left text-sm font-semibold text-ink hover:bg-accent-soft">
              <button onClick={() => toggle(chapter.id)} className="flex min-w-0 items-center gap-2">
                <ChevronDown className={`h-3.5 w-3.5 shrink-0 text-muted transition-transform ${expanded[chapter.id] ? "" : "-rotate-90"}`} />
                <span className="truncate">BAB {chapter.chapter_number} · {chapter.title}</span>
              </button>
              <button
                onClick={() => addTopSub(chapter.id)}
                className="ml-auto rounded p-1 text-muted hover:bg-accent-soft hover:text-ink"
                aria-label="Tambah sub-bab"
              >
                <Plus className="h-3.5 w-3.5" />
              </button>
            </div>
            {expanded[chapter.id] ? (
              <>
                {renderSubtree(chapter, "", childrenMap, 0)}
                <button
                  onClick={() => addTopSub(chapter.id)}
                  className="ml-6 mt-0.5 rounded px-2 py-1 text-xs text-muted hover:bg-accent-soft hover:text-ink"
                >
                  + Sub-bab
                </button>
              </>
            ) : null}
          </div>
        );
      })}
    </div>
  );
}