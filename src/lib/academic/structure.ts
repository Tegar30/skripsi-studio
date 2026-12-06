import type { Chapter } from "../types";

export interface StructureEntry {
  id: string;
  label: string;
  level: 1 | 2 | 3 | 4;
  parentId?: string | null;
}

export function collectStructureEntries(chapters: Chapter[]): StructureEntry[] {
  const entries: StructureEntry[] = [];

  // level 1 chapters. Kunci hanya melindungi dari edit/hapus/AI, bukan dari daftar.
  for (const ch of chapters) {
    entries.push({ id: ch.id, label: ch.title, level: 1 });
  }

  // level 2-4 subchapters. Hanya enabled === false yang disembunyikan.
  for (const ch of chapters) {
    for (const sub of ch.subchapters ?? []) {
      if (sub.enabled === false) continue;
      const level = sub.level ?? (sub.parent_id != null ? 3 : 2);
      entries.push({
        id: sub.id,
        label: `${ch.title} — ${sub.title}`,
        level,
        parentId: sub.parent_id ?? null,
      });
    }
  }

  return entries;
}
