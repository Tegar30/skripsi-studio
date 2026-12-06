"use client";

import { useEffect, useState, type ReactNode } from "react";
import {
  ChevronDown, ChevronLeft, ChevronRight, ArrowUp, ArrowDown,
  Plus, Trash2, Pencil, Lock, Unlock, Sparkles, Loader2,
} from "lucide-react";
import { authFetch } from "@/lib/supabase";
import { normalizeChapterTitle, renumberChapterSubchapters, toRomanNumeral } from "@/lib/project-store";
import type { Chapter, SubChapter } from "@/lib/types";

type SubLevel = 2 | 3 | 4;

interface Props {
  chapters: Chapter[];
  onChange: (chapters: Chapter[], idMap?: Record<string, string>) => void;
  activeChapterId?: string | null;
  onSelect?: (subId: string) => void;
  projectId?: string;
  projectTitle?: string;
  method?: string;
  guidelineText?: string;
  focusChapterIndex?: number | null;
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

function descendantLocked(chapter: Chapter, subId: string): boolean {
  const queue = [subId];
  const visited = new Set<string>();
  while (queue.length > 0) {
    const current = queue.shift()!;
    if (visited.has(current)) continue;
    visited.add(current);
    for (const sub of chapter.subchapters) {
      if (sub.parent_id === current) {
        if (sub.locked) return true;
        queue.push(sub.id);
      }
    }
  }
  return false;
}

export function ChapterTree({
  chapters,
  onChange,
  activeChapterId,
  onSelect,
  projectId,
  projectTitle,
  method,
  guidelineText,
  focusChapterIndex,
}: Props) {
  const [expanded, setExpanded] = useState<Record<string, boolean>>({});
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editValue, setEditValue] = useState("");
  const [busyId, setBusyId] = useState<string | null>(null);

  const toggle = (id: string) => setExpanded((prev) => ({ ...prev, [id]: !prev[id] }));

  useEffect(() => {
    if (focusChapterIndex == null) return;
    const chapter = chapters[focusChapterIndex];
    if (chapter) queueMicrotask(() => setExpanded((prev) => ({ ...prev, [chapter.id]: true })));
  }, [focusChapterIndex, chapters]);

  const updateChapter = (chapterId: string, mutator: (chapter: Chapter) => Chapter) => {
    const chapter = chapters.find((ch) => ch.id === chapterId);
    if (!chapter) return;
    const candidate = mutator(chapter);
    const { chapter: renumbered, idMap } = renumberChapterSubchapters(candidate);
    onChange(chapters.map((ch) => (ch.id === chapterId ? renumbered : ch)), idMap);
  };

  const startEdit = (id: string, title: string) => {
    setEditingId(id);
    setEditValue(title);
  };

  const commitEdit = (chapterId: string, subId: string) => {
    const value = editValue.trim();
    if (value) {
      updateChapter(chapterId, (ch) => ({
        ...ch,
        subchapters: ch.subchapters.map((sub) => (sub.id === subId ? { ...sub, title: value } : sub)),
      }));
    }
    setEditingId(null);
  };

  const addChild = (chapterId: string, parent: SubChapter) => {
    const nextLevel = childLevel(levelOf(parent));
    if (!nextLevel) return;
    updateChapter(chapterId, (ch) => {
      const siblings = ch.subchapters.filter((sub) => sub.parent_id === parent.id);
      const newSub: SubChapter = {
        id: crypto.randomUUID(),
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
    updateChapter(chapterId, (ch) => {
      const roots = ch.subchapters.filter((sub) => !sub.parent_id);
      const newSub: SubChapter = {
        id: crypto.randomUUID(),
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

  const toggleSubLock = (chapterId: string, subId: string) => {
    updateChapter(chapterId, (ch) => ({
      ...ch,
      subchapters: ch.subchapters.map((sub) => (sub.id === subId ? { ...sub, locked: !sub.locked } : sub)),
    }));
  };

  const toggleChapterLock = (chapterId: string) => {
    onChange(chapters.map((ch) => (ch.id === chapterId ? { ...ch, is_locked: !ch.is_locked } : ch)));
  };

  const removeSub = (chapterId: string, subId: string) => {
    const chapter = chapters.find((ch) => ch.id === chapterId);
    if (chapter && descendantLocked(chapter, subId)) return;
    updateChapter(chapterId, (ch) => {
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

  const removeChapter = (chapterId: string) => {
    onChange(chapters.filter((ch) => ch.id !== chapterId));
  };

  const moveSub = (chapterId: string, subId: string, dir: -1 | 1) => {
    updateChapter(chapterId, (ch) => {
      const target = ch.subchapters.find((s) => s.id === subId);
      if (!target) return ch;
      const parentKey = target.parent_id ?? "";
      const siblings = ch.subchapters
        .filter((s) => (s.parent_id ?? "") === parentKey)
        .sort((a, b) => (a.order ?? 0) - (b.order ?? 0));
      const idx = siblings.findIndex((s) => s.id === subId);
      const swapIdx = idx + dir;
      if (idx < 0 || swapIdx < 0 || swapIdx >= siblings.length) return ch;
      const reordered = [...siblings];
      [reordered[idx], reordered[swapIdx]] = [reordered[swapIdx], reordered[idx]];
      const orderMap = new Map(reordered.map((s, i) => [s.id, i + 1]));
      return {
        ...ch,
        subchapters: ch.subchapters.map((s) => (orderMap.has(s.id) ? { ...s, order: orderMap.get(s.id) } : s)),
      };
    });
  };

  const promoteSub = (chapterId: string, subId: string) => {
    updateChapter(chapterId, (ch) => {
      const target = ch.subchapters.find((s) => s.id === subId);
      if (!target || !target.parent_id) return ch;
      const parent = ch.subchapters.find((s) => s.id === target.parent_id);
      if (!parent) return ch;
      const nextLevel = Math.max(2, levelOf(target) - 1) as SubLevel;
      const newParentId = parent.parent_id ?? null;
      const newSiblings = ch.subchapters.filter((s) => (s.parent_id ?? null) === newParentId);
      return {
        ...ch,
        subchapters: ch.subchapters.map((s) =>
          s.id === subId ? { ...s, parent_id: newParentId, level: nextLevel, order: (parent.order ?? newSiblings.length) + 0.5 } : s
        ),
      };
    });
  };

  const demoteSub = (chapterId: string, subId: string) => {
    updateChapter(chapterId, (ch) => {
      const target = ch.subchapters.find((s) => s.id === subId);
      if (!target || levelOf(target) >= 4) return ch;
      const parentKey = target.parent_id ?? "";
      const siblings = ch.subchapters
        .filter((s) => (s.parent_id ?? "") === parentKey)
        .sort((a, b) => (a.order ?? 0) - (b.order ?? 0));
      const idx = siblings.findIndex((s) => s.id === subId);
      if (idx <= 0) return ch;
      const newParent = siblings[idx - 1];
      const nextLevel = (levelOf(target) + 1) as SubLevel;
      const newSiblings = ch.subchapters.filter((s) => s.parent_id === newParent.id);
      setExpanded((prev) => ({ ...prev, [newParent.id]: true }));
      return {
        ...ch,
        subchapters: ch.subchapters.map((s) =>
          s.id === subId ? { ...s, parent_id: newParent.id, level: nextLevel, order: newSiblings.length + 1 } : s
        ),
      };
    });
  };

  const startChapterEdit = (chapterId: string, title: string) => {
    setEditingId(chapterId);
    setEditValue(normalizeChapterTitle(title));
  };

  const commitChapterEdit = (chapterId: string) => {
    const value = editValue.trim();
    if (value) {
      onChange(chapters.map((ch) => (ch.id === chapterId ? { ...ch, title: value } : ch)));
    }
    setEditingId(null);
  };

  const suggestChildren = async (chapterId: string, parent: SubChapter | null) => {
    const chapter = chapters.find((ch) => ch.id === chapterId);
    if (!chapter) return;
    const nextLevel = parent ? childLevel(levelOf(parent)) : 2;
    if (!nextLevel) return;
    const targetParentId = parent?.id ?? null;
    const existingChildren = chapter.subchapters
      .filter((sub) => (sub.parent_id ?? null) === targetParentId)
      .map((sub) => sub.title);
    const existingTitles = chapter.subchapters.map((sub) => sub.title);

    const busyKey = parent?.id ?? chapterId;
    setBusyId(busyKey);
    try {
      const res = await authFetch("/api/ai/suggest-subchapters", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          projectId,
          chapterId,
          parentId: targetParentId,
          title: parent ? parent.title : chapter.title,
          chapterTitle: `BAB ${toRomanNumeral(chapter.chapter_number)}: ${normalizeChapterTitle(chapter.title)}`,
          targetLevel: nextLevel,
          method,
          researchType: projectTitle,
          existingChildren,
          existingTitles,
          guidelineText,
        }),
      });
      const data = (await res.json()) as { suggestions?: SubChapter[] };
      const suggestions = res.ok ? (data.suggestions ?? []) : [];
      if (suggestions.length > 0) {
        updateChapter(chapterId, (ch) => {
          const siblings = ch.subchapters.filter((sub) => (sub.parent_id ?? null) === targetParentId);
          const additions = suggestions.map((suggestion, index) => ({
            ...suggestion,
            id: crypto.randomUUID(),
            parent_id: targetParentId,
            level: nextLevel,
            enabled: true,
            order: siblings.length + index + 1,
            locked: false,
          }));
          return { ...ch, subchapters: [...ch.subchapters, ...additions] };
        });
        if (parent) setExpanded((prev) => ({ ...prev, [parent.id]: true }));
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
          const locked = Boolean(sub.locked);
          const chapterLocked = chapter.is_locked;
          const blocked = locked || chapterLocked;
          const lockedDescendant = descendantLocked(chapter, sub.id);
          return (
            <div key={sub.id}>
              <div className={`flex items-center gap-1 rounded-md px-2 py-1.5 text-sm ${activeChapterId === sub.id ? "bg-accent-soft font-medium text-accent" : "text-muted hover:bg-accent-soft/50 hover:text-ink"}`}>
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
                    onDoubleClick={() => { if (!blocked) startEdit(sub.id, sub.title); }}
                    title={locked ? "Terkunci" : "Klik dua kali untuk mengedit"}
                  >
                    <span className="text-xs tabular-nums text-muted mr-1">{sub.id}</span>
                    {sub.title}
                  </span>
                )}

                <span className="flex shrink-0 items-center gap-0.5">
                  {!blocked ? (
                    <>
                      <button type="button" onClick={() => moveSub(chapter.id, sub.id, -1)} className="rounded p-1 hover:bg-accent-soft" aria-label={`Geser naik ${sub.title}`}>
                        <ArrowUp className="h-3 w-3" aria-hidden="true" />
                      </button>
                      <button type="button" onClick={() => moveSub(chapter.id, sub.id, 1)} className="rounded p-1 hover:bg-accent-soft" aria-label={`Geser turun ${sub.title}`}>
                        <ArrowDown className="h-3 w-3" aria-hidden="true" />
                      </button>
                      {level > 2 ? (
                        <button type="button" onClick={() => promoteSub(chapter.id, sub.id)} className="rounded p-1 hover:bg-accent-soft" aria-label={`Naikkan level ${sub.title}`}>
                          <ChevronLeft className="h-3 w-3" aria-hidden="true" />
                        </button>
                      ) : null}
                      {level < 4 ? (
                        <button type="button" onClick={() => demoteSub(chapter.id, sub.id)} className="rounded p-1 hover:bg-accent-soft" aria-label={`Turunkan level ${sub.title}`}>
                          <ChevronRight className="h-3 w-3" aria-hidden="true" />
                        </button>
                      ) : null}
                      <button type="button" onClick={() => startEdit(sub.id, sub.title)} className="rounded p-1 hover:bg-accent-soft" aria-label="Edit judul">
                        <Pencil className="h-3 w-3" aria-hidden="true" />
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
                      <button onClick={() => removeSub(chapter.id, sub.id)} disabled={lockedDescendant} className="rounded p-1 hover:bg-red-50 hover:text-red-600 disabled:opacity-40 disabled:hover:bg-transparent disabled:hover:text-current" aria-label="Hapus">
                        <Trash2 className="h-3 w-3" />
                      </button>
                    </>
                  ) : null}
                  <button onClick={() => toggleSubLock(chapter.id, sub.id)} className="rounded p-1 hover:bg-accent-soft" aria-label={locked ? "Buka kunci" : "Kunci"}>
                    {locked ? <Lock className="h-3 w-3 text-amber-600" /> : <Unlock className="h-3 w-3" />}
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
        const isEditing = editingId === chapter.id;
        const chapterLocked = chapter.is_locked;
        return (
          <div key={chapter.id} className="mb-0.5">
            <div className="flex w-full items-center gap-2 rounded-md px-3 py-2 text-left text-sm font-semibold text-ink hover:bg-accent-soft">
              <button onClick={() => toggle(chapter.id)} className="flex min-w-0 items-center gap-2">
                <ChevronDown className={`h-3.5 w-3.5 shrink-0 text-muted transition-transform ${expanded[chapter.id] ? "" : "-rotate-90"}`} />
                {isEditing ? (
                  <input
                    autoFocus
                    value={editValue}
                    onChange={(e) => setEditValue(e.target.value)}
                    onBlur={() => commitChapterEdit(chapter.id)}
                    onKeyDown={(e) => {
                      if (e.key === "Enter") commitChapterEdit(chapter.id);
                      if (e.key === "Escape") setEditingId(null);
                    }}
                    className="min-w-0 rounded border border-accent bg-paper px-1.5 py-0.5 text-sm text-ink focus:outline-none"
                    aria-label="Judul bab"
                  />
                ) : (
                  <span className="truncate">BAB {toRomanNumeral(chapter.chapter_number)}: {normalizeChapterTitle(chapter.title)}</span>
                )}
              </button>
              <span className="ml-auto flex shrink-0 items-center gap-0.5">
                {!chapterLocked ? (
                  <>
                    <button onClick={() => startChapterEdit(chapter.id, chapter.title)} className="rounded p-1 text-muted hover:bg-accent-soft hover:text-ink" aria-label="Edit judul bab">
                      <Pencil className="h-3.5 w-3.5" />
                    </button>
                    <button onClick={() => addTopSub(chapter.id)} className="rounded p-1 text-muted hover:bg-accent-soft hover:text-ink" aria-label="Tambah sub-bab">
                      <Plus className="h-3.5 w-3.5" />
                    </button>
                    <button
                      onClick={() => suggestChildren(chapter.id, null)}
                      disabled={busyId === chapter.id}
                      className="rounded p-1 text-muted hover:bg-accent-soft hover:text-ink disabled:opacity-40"
                      aria-label="Saran AI sub-bab"
                    >
                      {busyId === chapter.id ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Sparkles className="h-3.5 w-3.5" />}
                    </button>
                    <button onClick={() => removeChapter(chapter.id)} className="rounded p-1 text-muted hover:bg-red-50 hover:text-red-600" aria-label="Hapus bab">
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </>
                ) : null}
                <button onClick={() => toggleChapterLock(chapter.id)} className="rounded p-1 text-muted hover:bg-accent-soft" aria-label={chapterLocked ? "Buka kunci bab" : "Kunci bab"}>
                  {chapterLocked ? <Lock className="h-3.5 w-3.5 text-amber-600" /> : <Unlock className="h-3.5 w-3.5" />}
                </button>
              </span>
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
