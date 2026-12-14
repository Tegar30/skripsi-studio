import {
  buildGeneratedSubchapters,
  canSpawnChildren,
  directChildSubchapters,
  isSubchapterLocked,
  mergeChapterContent,
  renumberChapterSubchapters,
  splitGeneratedSubsections,
  subchapterLevel,
} from "./chapter-tree";
import type { Chapter, SubChapter } from "./types";

export interface SpawnRecord {
  parentId: string;
  parentLevel: number;
  subsections: Array<{ title: string; body: string; depth: number }>;
  orderStart: number;
}

export interface SubtreeAiRequest {
  subchapterTitle: string;
  subchapterId: string;
  previousSubchapterText: string;
  prompt?: string;
}

export interface GenerateSubtreeDeps {
  callAi: (req: SubtreeAiRequest) => Promise<string>;
}

export interface CollectSubtreeResult {
  generatedTexts: Record<string, string>;
  spawnRecords: SpawnRecord[];
  lastText: string;
}

/**
 * Phase 1: Depth-first traversal of a subchapter subtree that collects generated
 * texts and child-spawn records without mutating React state or performing I/O.
 */
export async function collectSubtreeGeneration(params: {
  rootSub: SubChapter;
  allSubchapters: SubChapter[];
  initialPrevText?: string;
  deps: GenerateSubtreeDeps;
}): Promise<CollectSubtreeResult> {
  const generatedTexts: Record<string, string> = {};
  const spawnRecords: SpawnRecord[] = [];

  async function walk(sub: SubChapter, prevText: string): Promise<string> {
    let lastText = prevText;
    const children = directChildSubchapters(params.allSubchapters, sub.id);

    if (isSubchapterLocked(sub)) {
      for (const child of children) {
        lastText = await walk(child, lastText);
      }
      return lastText;
    }

    if (children.length > 0) {
      const introText = await params.deps.callAi({
        subchapterTitle: sub.title,
        subchapterId: sub.id,
        previousSubchapterText: lastText,
        prompt: `Sub-bab ini memiliki anak sub-bab berikut: ${children
          .map((d) => `${d.id} ${d.title}`)
          .join(
            ", "
          )}. Tulis HANYA 1 paragraf pengantar singkat (2–4 kalimat) sebagai deskripsi pembuka sebelum masuk ke anak sub-bab tersebut. Jangan membahas detail isi anak sub-babnya.`,
      });

      if (introText) {
        generatedTexts[sub.id] = introText;
        lastText = introText;
      }

      for (const child of children) {
        lastText = await walk(child, lastText);
      }
      return lastText;
    }

    const childText = await params.deps.callAi({
      subchapterTitle: sub.title,
      subchapterId: sub.id,
      previousSubchapterText: lastText,
    });

    if (!childText) {
      return lastText;
    }

    const split = splitGeneratedSubsections(childText);
    if (split && canSpawnChildren(sub)) {
      const orderStart = params.allSubchapters.filter(
        (s) => s.parent_id === sub.id
      ).length;
      spawnRecords.push({
        parentId: sub.id,
        parentLevel: subchapterLevel(sub),
        subsections: split.subsections.map((s) => ({
          title: s.title,
          body: s.body,
          depth: s.depth,
        })),
        orderStart,
      });
      if (split.intro) {
        generatedTexts[sub.id] = split.intro;
        lastText = split.intro;
      }
    } else {
      generatedTexts[sub.id] = childText;
      lastText = childText;
    }

    return lastText;
  }

  const lastText = await walk(params.rootSub, params.initialPrevText ?? "");
  return { generatedTexts, spawnRecords, lastText };
}

export interface MaterializeSubtreeResult {
  renumberedChapter: Chapter;
  finalChapter: Chapter;
  remappedTexts: Record<string, string>;
  idMap: Record<string, string>;
  spawnedCount: number;
}

/**
 * Phase 2: Materialize spawn records into temp children, renumber once,
 * remap collected text keys, and merge chapter content.
 */
export function materializeSubtreeGeneration(params: {
  baseChapter: Chapter;
  generatedTexts: Record<string, string>;
  spawnRecords: SpawnRecord[];
  createSeed?: () => string;
}): MaterializeSubtreeResult {
  const createSeed =
    params.createSeed ?? (() => crypto.randomUUID().slice(0, 8));
  const allTempChildren: SubChapter[] = [];

  for (const record of params.spawnRecords) {
    const { subchapters: tempChildren } = buildGeneratedSubchapters({
      parentId: record.parentId,
      parentLevel: record.parentLevel,
      subsections: record.subsections,
      orderStart: record.orderStart,
      seed: createSeed(),
    });
    allTempChildren.push(...tempChildren);
  }

  const updatedSubchapters = [
    ...(params.baseChapter.subchapters ?? []),
    ...allTempChildren,
  ];

  const { chapter: renumberedChapter, idMap } = renumberChapterSubchapters({
    ...params.baseChapter,
    subchapters: updatedSubchapters,
  });

  const remappedTexts: Record<string, string> = {};
  for (const [id, text] of Object.entries(params.generatedTexts)) {
    const newId = idMap[id] ?? id;
    remappedTexts[newId] = text;
  }

  const finalTargetId = idMap[params.baseChapter.id] ?? params.baseChapter.id;
  const mergedContent = mergeChapterContent(
    renumberedChapter,
    finalTargetId,
    "",
    remappedTexts
  );

  const finalChapter: Chapter = {
    ...renumberedChapter,
    content: mergedContent,
  };

  return {
    renumberedChapter,
    finalChapter,
    remappedTexts,
    idMap,
    spawnedCount: allTempChildren.length,
  };
}
