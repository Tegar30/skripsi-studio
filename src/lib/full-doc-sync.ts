import type { Chapter } from "@/lib/types";
import { sortSubchaptersHierarchically } from "@/lib/chapter-tree";
import { academicTextToHtml } from "@/lib/rich-text";

export interface FullScrollSection {
  chapterNumber: number;
  chapterTitle: string;
  subId: string;
  subTitle: string;
  html: string;
  isLocked: boolean;
  landscape?: boolean;
}

/** Build FullScrollSection array from chapters + content map (pure). */
export function buildFullDocSections(
  chapterList: Chapter[],
  contentMap: Map<string, string>
): FullScrollSection[] {
  const items: FullScrollSection[] = [];
  const sorted = [...chapterList].sort(
    (a, b) => a.chapter_number - b.chapter_number
  );
  for (const ch of sorted) {
    for (const sub of sortSubchaptersHierarchically(ch.subchapters)) {
      if (sub.enabled === false) continue;
      const text = contentMap.get(sub.id) || "";
      items.push({
        chapterNumber: ch.chapter_number,
        chapterTitle: ch.title,
        subId: sub.id,
        subTitle: sub.title,
        html: text
          ? academicTextToHtml(text)
          : '<p class="text-muted italic">(Belum ada isi)</p>',
        isLocked: Boolean(ch.is_locked) || Boolean(sub.locked),
        landscape: Boolean(sub.landscape),
      });
    }
  }
  return items;
}

/** Update single section in array (pure). */
export function updateFullDocSection(
  sections: FullScrollSection[],
  subId: string,
  text: string
): FullScrollSection[] {
  return sections.map((sec) =>
    sec.subId === subId
      ? {
          ...sec,
          html: text
            ? academicTextToHtml(text)
            : '<p class="text-muted italic">(Belum ada isi)</p>',
        }
      : sec
  );
}

/** Async adapter: load content + build sections (for initial sync). */
export async function syncFullDocSectionsAsync(
  projectId: string,
  chapterList: Chapter[],
  currentSubId: string,
  currentLiveText: string,
  loadContent: (projectId: string, subId: string) => Promise<string>
): Promise<FullScrollSection[]> {
  const contentMap = new Map<string, string>();

  // Pre-load all subchapter content
  const sorted = [...chapterList].sort(
    (a, b) => a.chapter_number - b.chapter_number
  );
  for (const ch of sorted) {
    for (const sub of sortSubchaptersHierarchically(ch.subchapters)) {
      if (sub.enabled === false) continue;
      const text =
        sub.id === currentSubId
          ? currentLiveText
          : await loadContent(projectId, sub.id);
      if (text) contentMap.set(sub.id, text);
    }
  }

  return buildFullDocSections(chapterList, contentMap);
}
