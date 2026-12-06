import type { Chapter } from "../types";

export interface StructureEntry {
  id: string;
  label: string;
  level: 1 | 2 | 3;
  parentId?: string | null;
}

export function collectStructureEntries(chapters: Chapter[]): StructureEntry[] {
  const entries: StructureEntry[] = [];

  // level 1 chapters
  for (const ch of chapters) {
    if (ch.is_locked) continue;
    entries.push({ id: ch.id, label: ch.title, level: 1 });
  }

  // level 2 and 3 subchapters
  for (const ch of chapters) {
    if (ch.is_locked) continue;
    for (const sub of ch.subchapters ?? []) {
      if (sub.enabled === false) continue;
      const isLevel3 = sub.parent_id != null;
      entries.push({
        id: sub.id,
        label: `${ch.title} — ${sub.title}`,
        level: isLevel3 ? 3 : 2,
        parentId: sub.parent_id ?? null,
      });
    }
  }

  return entries;
}
