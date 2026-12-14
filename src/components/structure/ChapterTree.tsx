"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import {
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ArrowUp,
  ArrowDown,
  Plus,
  Trash2,
  Pencil,
  Lock,
  Unlock,
  Sparkles,
  Loader2,
  Undo2,
  Redo2,
  MoreHorizontal,
} from "lucide-react";
import { authFetch } from "@/lib/supabase";
import {
  normalizeChapterTitle,
  renumberChapterSubchapters,
  toRomanNumeral,
} from "@/lib/project-store";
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
  blueprint?: unknown;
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

function buildChildrenMap(
  subchapters: SubChapter[]
): Map<string, SubChapter[]> {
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

type MenuAction = {
  id: string;
  label: string;
  desc: string;
  icon: ReactNode;
  danger?: boolean;
  disabled?: boolean;
  onClick: () => void;
};

type OpenMenuState = {
  key: string;
  top?: number;
  bottom?: number;
  left: number;
  actions: MenuAction[];
};

function Tip({
  text,
  children,
  align = "center",
}: {
  text: string;
  children: ReactNode;
  align?: "center" | "end";
}) {
  return (
    <span className="group/tip relative inline-flex">
      {children}
      <span
        role="tooltip"
        className={`pointer-events-none invisible absolute bottom-full z-[80] mb-1.5 w-max max-w-52 rounded-md bg-ink px-2.5 py-1.5 text-[11px] font-normal leading-snug text-white opacity-0 shadow-pop transition-opacity duration-150 group-hover/tip:visible group-hover/tip:opacity-100 group-focus-within/tip:visible group-focus-within/tip:opacity-100 ${align === "end" ? "right-0" : "left-1/2 -translate-x-1/2"}`}
      >
        {text}
      </span>
    </span>
  );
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
  blueprint,
  focusChapterIndex,
}: Props) {
  const [expanded, setExpanded] = useState<Record<string, boolean>>({});
  const [editingId, setEditingId] = useState<string | null>(null);
  const [openMenu, setOpenMenu] = useState<OpenMenuState | null>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const [editValue, setEditValue] = useState("");
  const [busyId, setBusyId] = useState<string | null>(null);
  const [past, setPast] = useState<Chapter[][]>([]);
  const [future, setFuture] = useState<Chapter[][]>([]);

  const cloneChapters = (list: Chapter[]): Chapter[] =>
    JSON.parse(JSON.stringify(list)) as Chapter[];

  const commitChange = (
    nextChapters: Chapter[],
    idMap?: Record<string, string>
  ) => {
    setPast((prev) => [...prev.slice(-39), cloneChapters(chapters)]);
    setFuture([]);
    onChange(nextChapters, idMap);
  };

  const handleUndo = () => {
    if (past.length === 0) return;
    const prev = past[past.length - 1];
    setPast((p) => p.slice(0, -1));
    setFuture((f) => [...f, cloneChapters(chapters)]);
    onChange(prev);
  };

  const handleRedo = () => {
    if (future.length === 0) return;
    const next = future[future.length - 1];
    setFuture((f) => f.slice(0, -1));
    setPast((p) => [...p.slice(-39), cloneChapters(chapters)]);
    onChange(next);
  };

  const toggle = (id: string) =>
    setExpanded((prev) => ({ ...prev, [id]: !prev[id] }));

  useEffect(() => {
    if (!openMenu) return;
    const onPointer = (e: MouseEvent | TouchEvent) => {
      if (menuRef.current?.contains(e.target as Node)) return;
      setOpenMenu(null);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpenMenu(null);
    };
    const onScroll = (e: Event) => {
      if (menuRef.current?.contains(e.target as Node)) return;
      setOpenMenu(null);
    };
    document.addEventListener("mousedown", onPointer);
    document.addEventListener("touchstart", onPointer, { passive: true });
    window.addEventListener("keydown", onKey);
    window.addEventListener("scroll", onScroll, true);
    return () => {
      document.removeEventListener("mousedown", onPointer);
      document.removeEventListener("touchstart", onPointer);
      window.removeEventListener("keydown", onKey);
      window.removeEventListener("scroll", onScroll, true);
    };
  }, [openMenu]);

  const openActionMenu = (
    e: React.MouseEvent<HTMLButtonElement>,
    key: string,
    actions: MenuAction[]
  ) => {
    e.stopPropagation();
    if (openMenu?.key === key) {
      setOpenMenu(null);
      return;
    }
    const rect = e.currentTarget.getBoundingClientRect();
    const menuWidth = 264;
    const estHeight = Math.min(actions.length * 46 + 16, 360);
    const left = Math.min(
      Math.max(8, rect.right - menuWidth),
      window.innerWidth - menuWidth - 8
    );
    const flipUp =
      rect.bottom + 6 + estHeight > window.innerHeight - 8 &&
      rect.top > estHeight + 12;
    setOpenMenu({
      key,
      left,
      top: flipUp ? undefined : rect.bottom + 6,
      bottom: flipUp ? window.innerHeight - rect.top + 6 : undefined,
      actions,
    });
  };

  useEffect(() => {
    if (focusChapterIndex == null) return;
    const chapter = chapters[focusChapterIndex];
    if (chapter)
      queueMicrotask(() =>
        setExpanded((prev) => ({ ...prev, [chapter.id]: true }))
      );
  }, [focusChapterIndex, chapters]);

  const updateChapter = (
    chapterId: string,
    mutator: (chapter: Chapter) => Chapter
  ) => {
    const chapter = chapters.find((ch) => ch.id === chapterId);
    if (!chapter) return;
    const candidate = mutator(chapter);
    const { chapter: renumbered, idMap } =
      renumberChapterSubchapters(candidate);
    commitChange(
      chapters.map((ch) => (ch.id === chapterId ? renumbered : ch)),
      idMap
    );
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
        subchapters: ch.subchapters.map((sub) =>
          sub.id === subId ? { ...sub, title: value } : sub
        ),
      }));
    }
    setEditingId(null);
  };

  const addChild = (chapterId: string, parent: SubChapter) => {
    const nextLevel = childLevel(levelOf(parent));
    if (!nextLevel) return;
    updateChapter(chapterId, (ch) => {
      const siblings = ch.subchapters.filter(
        (sub) => sub.parent_id === parent.id
      );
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
      subchapters: ch.subchapters.map((sub) =>
        sub.id === subId ? { ...sub, locked: !sub.locked } : sub
      ),
    }));
  };

  const toggleSubLandscape = (chapterId: string, subId: string) => {
    updateChapter(chapterId, (ch) => ({
      ...ch,
      subchapters: ch.subchapters.map((sub) =>
        sub.id === subId ? { ...sub, landscape: !sub.landscape } : sub
      ),
    }));
  };

  const toggleChapterLock = (chapterId: string) => {
    commitChange(
      chapters.map((ch) =>
        ch.id === chapterId ? { ...ch, is_locked: !ch.is_locked } : ch
      )
    );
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
          if (
            sub.parent_id &&
            removeIds.has(sub.parent_id) &&
            !removeIds.has(sub.id)
          ) {
            removeIds.add(sub.id);
            changed = true;
          }
        }
      }
      return {
        ...ch,
        subchapters: ch.subchapters.filter((sub) => !removeIds.has(sub.id)),
      };
    });
  };

  const removeChapter = (chapterId: string) => {
    commitChange(chapters.filter((ch) => ch.id !== chapterId));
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
      [reordered[idx], reordered[swapIdx]] = [
        reordered[swapIdx],
        reordered[idx],
      ];
      const orderMap = new Map(reordered.map((s, i) => [s.id, i + 1]));
      return {
        ...ch,
        subchapters: ch.subchapters.map((s) =>
          orderMap.has(s.id) ? { ...s, order: orderMap.get(s.id) } : s
        ),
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
      const newSiblings = ch.subchapters.filter(
        (s) => (s.parent_id ?? null) === newParentId
      );
      return {
        ...ch,
        subchapters: ch.subchapters.map((s) =>
          s.id === subId
            ? {
                ...s,
                parent_id: newParentId,
                level: nextLevel,
                order: (parent.order ?? newSiblings.length) + 0.5,
              }
            : s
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
      const newSiblings = ch.subchapters.filter(
        (s) => s.parent_id === newParent.id
      );
      setExpanded((prev) => ({ ...prev, [newParent.id]: true }));
      return {
        ...ch,
        subchapters: ch.subchapters.map((s) =>
          s.id === subId
            ? {
                ...s,
                parent_id: newParent.id,
                level: nextLevel,
                order: newSiblings.length + 1,
              }
            : s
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
      commitChange(
        chapters.map((ch) =>
          ch.id === chapterId ? { ...ch, title: value } : ch
        )
      );
    }
    setEditingId(null);
  };

  const suggestChildren = async (
    chapterId: string,
    parent: SubChapter | null
  ) => {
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
          chapterNumber: chapter.chapter_number,
          parentId: targetParentId,
          title: parent ? parent.title : chapter.title,
          chapterTitle: `BAB ${toRomanNumeral(chapter.chapter_number)}: ${normalizeChapterTitle(chapter.title)}`,
          targetLevel: nextLevel,
          method,
          researchType: projectTitle,
          existingChildren,
          existingTitles,
          guidelineText,
          blueprint,
        }),
      });
      const data = (await res.json()) as { suggestions?: SubChapter[] };
      const suggestions = res.ok ? (data.suggestions ?? []) : [];
      if (suggestions.length > 0) {
        updateChapter(chapterId, (ch) => {
          const siblings = ch.subchapters.filter(
            (sub) => (sub.parent_id ?? null) === targetParentId
          );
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
      <div
        className={
          depth === 0
            ? "ml-5 mt-0.5 space-y-0.5 border-l border-line pl-2"
            : "ml-4 mt-0.5 space-y-0.5 border-l border-line pl-2"
        }
      >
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
              <div
                className={`group relative flex min-h-11 items-center gap-1 rounded-md px-2 py-1.5 text-sm ${activeChapterId === sub.id ? "bg-accent-soft font-medium text-accent" : "text-muted hover:bg-accent-soft/50 hover:text-ink"}`}
              >
                <button
                  onClick={() => toggle(sub.id)}
                  className={`inline-flex min-h-11 min-w-11 shrink-0 items-center justify-center rounded p-0.5 text-muted hover:text-ink sm:min-h-0 sm:min-w-0 ${hasChildren ? "" : "invisible"}`}
                  aria-label={expanded[sub.id] ? "Tutup" : "Buka"}
                >
                  <ChevronDown
                    className={`h-3.5 w-3.5 transition-transform ${expanded[sub.id] ? "" : "-rotate-90"}`}
                  />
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
                    className="flex min-h-11 min-w-0 flex-1 cursor-pointer items-center sm:min-h-0"
                    onClick={() => onSelect?.(sub.id)}
                    onDoubleClick={() => {
                      if (!blocked) startEdit(sub.id, sub.title);
                    }}
                    title={`${sub.id} ${sub.title}${locked ? " (Terkunci)" : " — Klik dua kali untuk mengedit"}`}
                  >
                    <span className="mr-1 shrink-0 text-xs tabular-nums text-muted">
                      {sub.id}
                    </span>
                    <span className="truncate">{sub.title}</span>
                  </span>
                )}

                {locked ? (
                  <Lock
                    className="h-3 w-3 shrink-0 text-amber-600"
                    aria-hidden="true"
                  />
                ) : null}
                {sub.landscape ? (
                  <span
                    className="shrink-0 rounded bg-accent-soft px-1 py-px text-[9px] font-bold text-accent"
                    title="Diekspor sebagai halaman landscape"
                  >
                    LANDSCAPE
                  </span>
                ) : null}
                {sub.status === "disetujui" ? (
                  <span
                    className="shrink-0 rounded bg-emerald-500/15 px-1.5 py-px text-[9px] font-semibold text-emerald-700 dark:text-emerald-300"
                    title="Status: Disetujui"
                  >
                    Disetujui
                  </span>
                ) : sub.status === "revisi" ? (
                  <span
                    className="shrink-0 rounded bg-amber-500/15 px-1.5 py-px text-[9px] font-semibold text-amber-700 dark:text-amber-300"
                    title="Status: Revisi"
                  >
                    Revisi
                  </span>
                ) : null}

                <Tip
                  text="Opsi urutan, level, edit, saran AI, & kunci"
                  align="end"
                >
                  <button
                    type="button"
                    onClick={(e) => {
                      const actions: MenuAction[] = [];
                      actions.push({
                        id: "landscape",
                        label: sub.landscape
                          ? "Orientasi Portrait"
                          : "Orientasi Landscape",
                        desc: sub.landscape
                          ? "Kembalikan halaman ekspor DOCX ke portrait"
                          : "Ekspor sub-bab ini sebagai halaman landscape di DOCX",
                        icon: <ArrowDown className="h-3.5 w-3.5 -rotate-90" />,
                        onClick: () => toggleSubLandscape(chapter.id, sub.id),
                      });
                      if (!blocked) {
                        actions.push(
                          {
                            id: "up",
                            label: "Geser naik",
                            desc: "Pindahkan ke atas dalam level yang sama",
                            icon: <ArrowUp className="h-3.5 w-3.5" />,
                            onClick: () => moveSub(chapter.id, sub.id, -1),
                          },
                          {
                            id: "down",
                            label: "Geser turun",
                            desc: "Pindahkan ke bawah dalam level yang sama",
                            icon: <ArrowDown className="h-3.5 w-3.5" />,
                            onClick: () => moveSub(chapter.id, sub.id, 1),
                          }
                        );
                        if (level > 2) {
                          actions.push({
                            id: "promote",
                            label: "Naikkan level",
                            desc: "Ubah ke tingkat sub-bab lebih tinggi",
                            icon: <ChevronLeft className="h-3.5 w-3.5" />,
                            onClick: () => promoteSub(chapter.id, sub.id),
                          });
                        }
                        if (level < 4) {
                          actions.push({
                            id: "demote",
                            label: "Turunkan level",
                            desc: "Jadikan anak dari sub-bab di atasnya",
                            icon: <ChevronRight className="h-3.5 w-3.5" />,
                            onClick: () => demoteSub(chapter.id, sub.id),
                          });
                        }
                        actions.push({
                          id: "edit",
                          label: "Edit judul",
                          desc: "Ubah teks judul sub-bab ini",
                          icon: <Pencil className="h-3.5 w-3.5" />,
                          onClick: () => startEdit(sub.id, sub.title),
                        });
                        if (level < 4) {
                          actions.push(
                            {
                              id: "add",
                              label: "Tambah anak sub-bab",
                              desc: "Buat sub-bab turunan baru di bawah ini",
                              icon: <Plus className="h-3.5 w-3.5" />,
                              onClick: () => addChild(chapter.id, sub),
                            },
                            {
                              id: "ai",
                              label: "Saran AI",
                              desc: "Buat anak sub-bab otomatis dari topik",
                              icon:
                                busyId === sub.id ? (
                                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                                ) : (
                                  <Sparkles className="h-3.5 w-3.5" />
                                ),
                              disabled: busyId === sub.id,
                              onClick: () => suggestChildren(chapter.id, sub),
                            }
                          );
                        }
                        actions.push({
                          id: "delete",
                          label: "Hapus sub-bab",
                          desc: "Hapus item ini beserta turunannya",
                          icon: <Trash2 className="h-3.5 w-3.5" />,
                          danger: true,
                          disabled: lockedDescendant,
                          onClick: () => removeSub(chapter.id, sub.id),
                        });
                      }
                      actions.push({
                        id: "lock",
                        label: locked ? "Buka kunci" : "Kunci sub-bab",
                        desc: locked
                          ? "Izinkan perubahan struktur dan isi"
                          : "Lindungi agar tidak berubah otomatis",
                        icon: locked ? (
                          <Unlock className="h-3.5 w-3.5" />
                        ) : (
                          <Lock className="h-3.5 w-3.5 text-amber-600" />
                        ),
                        onClick: () => toggleSubLock(chapter.id, sub.id),
                      });
                      openActionMenu(e, `sub:${sub.id}`, actions);
                    }}
                    className={`inline-flex min-h-11 min-w-11 shrink-0 items-center justify-center rounded p-1 text-muted transition-opacity hover:bg-accent-soft hover:text-ink sm:min-h-0 sm:min-w-0 ${openMenu?.key === `sub:${sub.id}` ? "bg-accent-soft text-ink opacity-100" : "opacity-60 group-hover:opacity-100 focus-visible:opacity-100"}`}
                    aria-label={`Opsi untuk ${sub.title}`}
                    aria-expanded={openMenu?.key === `sub:${sub.id}`}
                  >
                    {busyId === sub.id ? (
                      <Loader2
                        className="h-3.5 w-3.5 animate-spin"
                        aria-hidden="true"
                      />
                    ) : (
                      <MoreHorizontal
                        className="h-3.5 w-3.5"
                        aria-hidden="true"
                      />
                    )}
                  </button>
                </Tip>
              </div>
              {expanded[sub.id]
                ? renderSubtree(chapter, sub.id, childrenMap, depth + 1)
                : null}
            </div>
          );
        })}
      </div>
    );
  };

  return (
    <div>
      <div className="mb-2 flex items-center justify-end gap-1.5">
        <Tip text="Batalkan perubahan struktur terakhir">
          <button
            type="button"
            onClick={handleUndo}
            disabled={past.length === 0}
            aria-label="Urungkan perubahan struktur"
            className="inline-flex min-h-11 items-center gap-1 rounded border border-line bg-paper px-2.5 text-xs font-medium text-ink hover:border-accent hover:text-accent disabled:opacity-40 sm:min-h-8"
          >
            <Undo2 className="h-3.5 w-3.5" aria-hidden="true" />
            Undo
          </button>
        </Tip>
        <Tip text="Ulangi perubahan struktur yang dibatalkan">
          <button
            type="button"
            onClick={handleRedo}
            disabled={future.length === 0}
            aria-label="Ulangi perubahan struktur"
            className="inline-flex min-h-11 items-center gap-1 rounded border border-line bg-paper px-2.5 text-xs font-medium text-ink hover:border-accent hover:text-accent disabled:opacity-40 sm:min-h-8"
          >
            <Redo2 className="h-3.5 w-3.5" aria-hidden="true" />
            Redo
          </button>
        </Tip>
      </div>
      {chapters.map((chapter) => {
        const childrenMap = buildChildrenMap(chapter.subchapters ?? []);
        const isEditing = editingId === chapter.id;
        const chapterLocked = chapter.is_locked;
        return (
          <div key={chapter.id} className="mb-0.5">
            <div className="group relative flex min-h-11 w-full items-center gap-2 rounded-md px-3 py-2 text-left text-sm font-semibold text-ink hover:bg-accent-soft">
              <button
                onClick={() => toggle(chapter.id)}
                className="flex min-h-11 min-w-0 flex-1 items-center gap-2 text-left sm:min-h-0"
              >
                <ChevronDown
                  className={`h-3.5 w-3.5 shrink-0 text-muted transition-transform ${expanded[chapter.id] ? "" : "-rotate-90"}`}
                />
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
                    className="min-w-0 flex-1 rounded border border-accent bg-paper px-1.5 py-0.5 text-sm text-ink focus:outline-none"
                    aria-label="Judul bab"
                  />
                ) : (
                  <span
                    className="truncate"
                    title={`BAB ${toRomanNumeral(chapter.chapter_number)}: ${normalizeChapterTitle(chapter.title)}`}
                  >
                    BAB {toRomanNumeral(chapter.chapter_number)}:{" "}
                    {normalizeChapterTitle(chapter.title)}
                  </span>
                )}
              </button>
              {chapterLocked ? (
                <Lock
                  className="h-3.5 w-3.5 shrink-0 text-amber-600"
                  aria-hidden="true"
                />
              ) : null}
              <Tip
                text="Opsi edit bab, tambah sub-bab, saran AI, & kunci"
                align="end"
              >
                <button
                  type="button"
                  onClick={(e) => {
                    const actions: MenuAction[] = [];
                    if (!chapterLocked) {
                      actions.push(
                        {
                          id: "edit",
                          label: "Edit judul bab",
                          desc: "Ubah nama bab utama ini",
                          icon: <Pencil className="h-3.5 w-3.5" />,
                          onClick: () =>
                            startChapterEdit(chapter.id, chapter.title),
                        },
                        {
                          id: "add",
                          label: "Tambah sub-bab",
                          desc: "Buat sub-bab baru di dalam bab ini",
                          icon: <Plus className="h-3.5 w-3.5" />,
                          onClick: () => addTopSub(chapter.id),
                        },
                        {
                          id: "ai",
                          label: "Saran AI sub-bab",
                          desc: "Susun daftar sub-bab otomatis dengan AI",
                          icon:
                            busyId === chapter.id ? (
                              <Loader2 className="h-3.5 w-3.5 animate-spin" />
                            ) : (
                              <Sparkles className="h-3.5 w-3.5" />
                            ),
                          disabled: busyId === chapter.id,
                          onClick: () => suggestChildren(chapter.id, null),
                        },
                        {
                          id: "delete",
                          label: "Hapus bab",
                          desc: "Hapus bab ini beserta semua sub-babnya",
                          icon: <Trash2 className="h-3.5 w-3.5" />,
                          danger: true,
                          onClick: () => removeChapter(chapter.id),
                        }
                      );
                    }
                    actions.push({
                      id: "lock",
                      label: chapterLocked ? "Buka kunci bab" : "Kunci bab",
                      desc: chapterLocked
                        ? "Izinkan pengeditan bab kembali"
                        : "Lindungi seluruh isi bab agar tetap utuh",
                      icon: chapterLocked ? (
                        <Unlock className="h-3.5 w-3.5" />
                      ) : (
                        <Lock className="h-3.5 w-3.5 text-amber-600" />
                      ),
                      onClick: () => toggleChapterLock(chapter.id),
                    });
                    openActionMenu(e, `ch:${chapter.id}`, actions);
                  }}
                  className={`inline-flex min-h-11 min-w-11 shrink-0 items-center justify-center rounded p-1 text-muted transition-opacity hover:bg-accent-soft hover:text-ink sm:min-h-0 sm:min-w-0 ${openMenu?.key === `ch:${chapter.id}` ? "bg-accent-soft text-ink opacity-100" : "opacity-60 group-hover:opacity-100 focus-visible:opacity-100"}`}
                  aria-label={`Opsi untuk bab ${chapter.chapter_number}`}
                  aria-expanded={openMenu?.key === `ch:${chapter.id}`}
                >
                  {busyId === chapter.id ? (
                    <Loader2
                      className="h-3.5 w-3.5 animate-spin"
                      aria-hidden="true"
                    />
                  ) : (
                    <MoreHorizontal
                      className="h-3.5 w-3.5"
                      aria-hidden="true"
                    />
                  )}
                </button>
              </Tip>
            </div>
            {expanded[chapter.id] ? (
              <>
                {renderSubtree(chapter, "", childrenMap, 0)}
                <Tip text="Tambahkan sub-bab baru di bagian akhir bab ini">
                  <button
                    onClick={() => addTopSub(chapter.id)}
                    className="ml-6 mt-0.5 inline-flex min-h-11 items-center rounded px-2 py-1 text-xs text-muted hover:bg-accent-soft hover:text-ink sm:min-h-0"
                  >
                    + Sub-bab
                  </button>
                </Tip>
              </>
            ) : null}
          </div>
        );
      })}
      {openMenu
        ? createPortal(
            <div
              ref={menuRef}
              role="menu"
              style={{
                left: openMenu.left,
                top: openMenu.top,
                bottom: openMenu.bottom,
                width: 264,
              }}
              className="animate-pop-in fixed z-[80] max-h-[360px] overflow-y-auto overscroll-contain rounded-lg border border-line bg-paper p-1.5 shadow-pop"
            >
              {openMenu.actions.map((act) => (
                <button
                  key={act.id}
                  type="button"
                  role="menuitem"
                  disabled={act.disabled}
                  onClick={() => {
                    setOpenMenu(null);
                    act.onClick();
                  }}
                  className={`flex w-full items-start gap-2.5 rounded-md px-2.5 py-2 text-left transition-colors disabled:opacity-40 ${
                    act.danger
                      ? "text-red-700 hover:bg-red-50"
                      : "text-ink hover:bg-accent-soft/60"
                  }`}
                >
                  <span className="mt-0.5 shrink-0">{act.icon}</span>
                  <span className="min-w-0 flex-1">
                    <span className="block text-xs font-semibold leading-tight">
                      {act.label}
                    </span>
                    <span className="mt-0.5 block text-[11px] leading-snug text-muted">
                      {act.desc}
                    </span>
                  </span>
                </button>
              ))}
            </div>,
            document.body
          )
        : null}
    </div>
  );
}
