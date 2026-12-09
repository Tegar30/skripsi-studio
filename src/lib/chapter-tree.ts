import type { Chapter, SubChapter, Project } from "./types";

/** Hapus awalan berulang seperti "BAB I:", "BAB 1 -", atau "BAB I" pada judul bab. */
export function normalizeChapterTitle(title: string): string {
  let cleaned = title.trim();
  let previous = "";
  while (previous !== cleaned) {
    previous = cleaned;
    cleaned = cleaned
      .replace(/^bab\s*(?:[IVXLC]+|\d+)\s*[:.\-–—]?\s*/i, "")
      .trim();
  }
  return cleaned;
}

export function subchapterLevel(sub: SubChapter): number {
  if (sub.level === 2 || sub.level === 3 || sub.level === 4) return sub.level;
  return sub.parent_id ? 3 : 2;
}

/**
 * Susun ulang ID sub-bab sesuai hierarki (1.1, 1.1.1, 1.1.1.1) berdasarkan
 * parent_id dan order. Mengembalikan peta id lama -> id baru untuk migrasi konten.
 */
export function renumberChapterSubchapters(chapter: Chapter): {
  chapter: Chapter;
  idMap: Record<string, string>;
} {
  const idMap: Record<string, string> = {};
  const childrenOf = new Map<string, SubChapter[]>();
  for (const sub of chapter.subchapters) {
    const key = sub.parent_id ?? "";
    const list = childrenOf.get(key) ?? [];
    list.push(sub);
    childrenOf.set(key, list);
  }
  for (const list of childrenOf.values()) {
    list.sort((a, b) => (a.order ?? 0) - (b.order ?? 0));
  }

  const orderOf = new Map<string, number>();
  const assign = (parentId: string, prefix: string) => {
    let index = 1;
    for (const sub of childrenOf.get(parentId) ?? []) {
      const nextId = prefix + index;
      if (sub.id !== nextId) idMap[sub.id] = nextId;
      orderOf.set(sub.id, index);
      assign(sub.id, nextId + ".");
      index += 1;
    }
  };
  assign("", chapter.chapter_number + ".");

  // Anak yang orangtuanya sudah hilang tetap diberi nomor agar tidak lenyap.
  const knownIds = new Set(chapter.subchapters.map((sub) => sub.id));
  let orphanIndex = (childrenOf.get("") ?? []).length;
  for (const key of childrenOf.keys()) {
    if (key !== "" && !knownIds.has(key)) {
      for (const sub of childrenOf.get(key) ?? []) {
        orphanIndex += 1;
        const nextId = chapter.chapter_number + "." + orphanIndex;
        if (sub.id !== nextId) idMap[sub.id] = nextId;
        orderOf.set(sub.id, orphanIndex);
      }
    }
  }

  const remap = (sub: SubChapter): SubChapter => ({
    ...sub,
    id: idMap[sub.id] ?? sub.id,
    parent_id: sub.parent_id
      ? (idMap[sub.parent_id] ?? sub.parent_id)
      : sub.parent_id,
    order: orderOf.get(sub.id) ?? sub.order,
  });

  return {
    chapter: { ...chapter, subchapters: chapter.subchapters.map(remap) },
    idMap,
  };
}

export function parseChapterSections(content: string): Map<string, string> {
  const sections = new Map<string, string>();
  const lines = content.split(/\r?\n/);
  let currentKey = "";
  let currentLines: string[] = [];

  for (const line of lines) {
    const match = line.match(/^#{2,4}\s+(.+)$/);
    if (match) {
      if (currentKey && currentLines.length > 0) {
        sections.set(currentKey, currentLines.join("\n").trim());
      }
      currentKey = match[1].trim();
      currentLines = [];
    } else {
      currentLines.push(line);
    }
  }
  if (currentKey && currentLines.length > 0) {
    sections.set(currentKey, currentLines.join("\n").trim());
  }
  return sections;
}

export function extractSubchapterContent(
  chapter: Chapter,
  subchapterId: string
): string {
  const sub = chapter.subchapters.find((s) => s.id === subchapterId);
  if (!sub) return "";
  const sections = parseChapterSections(chapter.content);
  return (
    sections.get(sub.title) ??
    sections.get(`${sub.id} ${sub.title}`) ??
    sections.get(sub.id) ??
    ""
  );
}

export function mergeChapterContent(
  chapter: Chapter,
  activeSubchapterId: string,
  activeContent: string,
  localContents: Record<string, string>
): string {
  const stored = parseChapterSections(chapter.content);
  const contentFor = (sub: SubChapter): string => {
    const local = localContents[sub.id];
    const fallback =
      stored.get(sub.title) ??
      stored.get(`${sub.id} ${sub.title}`) ??
      stored.get(sub.id) ??
      "";
    if (sub.id === activeSubchapterId) return activeContent;
    return local && local.trim() ? local : fallback;
  };

  const childrenOf = new Map<string, SubChapter[]>();
  for (const sub of chapter.subchapters) {
    const key = sub.parent_id ?? "";
    const list = childrenOf.get(key) ?? [];
    list.push(sub);
    childrenOf.set(key, list);
  }
  for (const list of childrenOf.values()) {
    list.sort((a, b) => (a.order ?? 0) - (b.order ?? 0));
  }

  const blocks: string[] = [];
  const walk = (parentId: string) => {
    for (const sub of childrenOf.get(parentId) ?? []) {
      const level = subchapterLevel(sub);
      const hashes = "#".repeat(Math.min(Math.max(level, 2), 4));
      // Marker di awal body adalah sisa hasil merge sebelumnya; flag landscape sumber kebenaran.
      const body = contentFor(sub)
        .trim()
        .replace(/^\[LANDSCAPE\][ \t]*\n/, "");
      const prefix = sub.landscape ? "[LANDSCAPE]\n" : "";
      blocks.push(
        `${hashes} ${sub.id} ${sub.title}\n${prefix}${body}`.trimEnd()
      );
      walk(sub.id);
    }
  };
  walk("");

  return blocks.join("\n\n");
}

export function getDefaultChapters(): Chapter[] {
  return [
    {
      id: "bab1",
      chapter_number: 1,
      title: "PENDAHULUAN",
      subchapters: [
        { id: "1.1", title: "Latar Belakang" },
        { id: "1.2", title: "Rumusan Masalah" },
        { id: "1.3", title: "Tujuan Penelitian" },
        { id: "1.4", title: "Manfaat Penelitian" },
      ],
      content: "",
      is_locked: false,
    },
    {
      id: "bab2",
      chapter_number: 2,
      title: "TINJAUAN PUSTAKA",
      subchapters: [
        { id: "2.1", title: "Penelitian Terdahulu" },
        { id: "2.2", title: "Landasan Teori" },
        { id: "2.3", title: "Kerangka Pemikiran" },
      ],
      content: "",
      is_locked: false,
    },
    {
      id: "bab3",
      chapter_number: 3,
      title: "METODE PENELITIAN",
      subchapters: [
        { id: "3.1", title: "Jenis Penelitian" },
        { id: "3.2", title: "Subjek Penelitian" },
        { id: "3.3", title: "Teknik Pengumpulan Data" },
        { id: "3.4", title: "Analisis Data" },
      ],
      content: "",
      is_locked: false,
    },
    {
      id: "bab4",
      chapter_number: 4,
      title: "HASIL DAN PEMBAHASAN",
      subchapters: [
        { id: "4.1", title: "Deskripsi Data" },
        { id: "4.2", title: "Analisis Statistik" },
        { id: "4.3", title: "Pembahasan" },
      ],
      content: "",
      is_locked: false,
    },
    {
      id: "bab5",
      chapter_number: 5,
      title: "KESIMPULAN DAN SARAN",
      subchapters: [
        { id: "5.1", title: "Kesimpulan" },
        { id: "5.2", title: "Saran" },
      ],
      content: "",
      is_locked: false,
    },
  ];
}

export function toRomanNumeral(num: number): string {
  const map: Record<number, string> = {
    1: "I",
    2: "II",
    3: "III",
    4: "IV",
    5: "V",
    6: "VI",
    7: "VII",
    8: "VIII",
    9: "IX",
    10: "X",
  };
  return map[num] || String(num);
}

/**
 * Ekstrak konteks bab sebelumnya untuk suntikan ke prompt AI
 * Mengambil: latar belakang, rumusan masalah, tujuan, sasaran, variabel, dan metode analisis
 */
const CONTEXT_SECTIONS: Array<{ label: string; matchers: string[] }> = [
  { label: "Latar belakang", matchers: ["latar", "belakang"] },
  { label: "Rumusan masalah", matchers: ["rumusan", "masalah"] },
  { label: "Tujuan", matchers: ["tujuan"] },
  { label: "Sasaran", matchers: ["sasar"] },
  { label: "Variabel utama", matchers: ["variabel", "variable"] },
  { label: "Metode analisis", matchers: ["metode analisis", "analisis data"] },
  {
    label: "Kerangka teori / hipotesis",
    matchers: ["kerangka", "hipotesis", "sintesis teori", "landasan teori"],
  },
  {
    label: "Hasil dan pembahasan",
    matchers: ["hasil", "pembahasan", "temuan"],
  },
];

export function extractPreviousChapterContext(
  project: Project,
  currentChapterNumber: number
): string {
  if (!project || currentChapterNumber < 2) return "";

  const previousChapters = (project.chapters || [])
    .filter((ch) => ch.chapter_number < currentChapterNumber)
    .sort((a, b) => a.chapter_number - b.chapter_number);

  if (previousChapters.length === 0) return "";

  // Satu label cukup diambil sekali; bab paling awal yang memuatnya menang.
  const contextParts: string[] = [];
  const covered = new Set<string>();

  for (const chapter of previousChapters) {
    const subchapters = chapter.subchapters;
    if (!subchapters || subchapters.length === 0) continue;

    for (const section of CONTEXT_SECTIONS) {
      if (covered.has(section.label)) continue;
      const sub = subchapters.find((s) =>
        section.matchers.some((token) => s.title.toLowerCase().includes(token))
      );
      if (!sub) continue;
      const text = extractSubchapterContent(chapter, sub.id);
      const trimmed = text.trim();
      if (!trimmed) continue;
      const clipped =
        trimmed.length > 550 ? `${trimmed.slice(0, 549)}…` : trimmed;
      contextParts.push(
        `${section.label} (Bab ${chapter.chapter_number}): ${clipped}`
      );
      covered.add(section.label);
    }
  }

  return contextParts.join("\n\n");
}

/**
 * Mengumpulkan seluruh anak sub-bab aktif (`enabled !== false`) di bawah `parentId`
 * secara depth-first terurut berdasarkan `order`.
 */
export function collectDescendantSubchapters(
  subchapters: SubChapter[],
  parentId: string
): SubChapter[] {
  const result: SubChapter[] = [];
  const visited = new Set<string>();

  const walk = (pid: string) => {
    const children = subchapters
      .filter(
        (s) => s.parent_id === pid && s.enabled !== false && !visited.has(s.id)
      )
      .sort((a, b) => (a.order ?? 0) - (b.order ?? 0));
    for (const child of children) {
      visited.add(child.id);
      result.push(child);
      walk(child.id);
    }
  };

  walk(parentId);
  return result;
}

function compareSubchapterIds(a: string, b: string): number {
  const pa = a.split(".").map((n) => Number.parseInt(n, 10));
  const pb = b.split(".").map((n) => Number.parseInt(n, 10));
  const len = Math.max(pa.length, pb.length);
  for (let i = 0; i < len; i++) {
    const na = Number.isFinite(pa[i]) ? pa[i] : 0;
    const nb = Number.isFinite(pb[i]) ? pb[i] : 0;
    if (na !== nb) return na - nb;
  }
  return a.localeCompare(b);
}

/** Urutkan sub-bab secara hierarkis (depth-first) agar anak selalu tepat di bawah induknya. */
export function sortSubchaptersHierarchically(
  subchapters: SubChapter[]
): SubChapter[] {
  if (!Array.isArray(subchapters) || subchapters.length <= 1) {
    return subchapters ?? [];
  }
  const idSet = new Set(subchapters.map((s) => s.id));
  const byParent = new Map<string, SubChapter[]>();
  const indexMap = new Map(subchapters.map((s, idx) => [s.id, idx]));

  for (const sub of subchapters) {
    const parentKey =
      sub.parent_id && idSet.has(sub.parent_id) ? sub.parent_id : "";
    const list = byParent.get(parentKey) ?? [];
    list.push(sub);
    byParent.set(parentKey, list);
  }

  for (const list of byParent.values()) {
    list.sort((a, b) => {
      const idCmp = compareSubchapterIds(a.id, b.id);
      if (idCmp !== 0) return idCmp;
      const orderA = a.order ?? 0;
      const orderB = b.order ?? 0;
      if (orderA !== orderB) return orderA - orderB;
      return (indexMap.get(a.id) ?? 0) - (indexMap.get(b.id) ?? 0);
    });
  }

  const result: SubChapter[] = [];
  const visited = new Set<string>();
  const visit = (parentKey: string) => {
    const children = byParent.get(parentKey) ?? [];
    for (const child of children) {
      if (visited.has(child.id)) continue;
      visited.add(child.id);
      result.push(child);
      visit(child.id);
    }
  };
  visit("");
  return result;
}

/**
 * Pecah hasil AI yang memuat sub-bagian markdown (`### Judul`) menjadi
 * paragraf pengantar + daftar anak sub-bab (minimal 2 sub-bagian berisi).
 */
export function splitGeneratedSubsections(text: string): {
  intro: string;
  subsections: Array<{ title: string; body: string; depth: number }>;
} | null {
  const lines = text.split(/\r?\n/);
  const introLines: string[] = [];
  const subsections: Array<{
    title: string;
    bodyLines: string[];
    level: number;
  }> = [];

  for (const line of lines) {
    const match = line.match(/^#{2,4}\s+(.+)$/);
    if (match) {
      const cleanTitle = match[1].replace(/^\d+(?:\.\d+)*\.?\s+/, "").trim();
      if (cleanTitle) {
        const level = match[0].match(/^#+/)?.[0].length ?? 0;
        subsections.push({ title: cleanTitle, bodyLines: [], level });
        continue;
      }
    }
    if (subsections.length === 0) {
      introLines.push(line);
    } else {
      subsections[subsections.length - 1].bodyLines.push(line);
    }
  }

  const valid = subsections
    .map((s) => ({
      title: s.title,
      body: s.bodyLines.join("\n").trim(),
      level: s.level,
    }))
    .filter((s) => s.body.length > 0);

  if (valid.length < 2) return null;
  const minLevel = Math.min(...valid.map((s) => s.level));
  return {
    intro: introLines.join("\n").trim(),
    subsections: valid.map((s) => ({
      title: s.title,
      body: s.body,
      depth: s.level - minLevel + 1,
    })),
  };
}

/** Sub-bab terkunci hanya dilindungi dari edit, hapus, dan timpaan AI. */
export function isSubchapterLocked(sub?: SubChapter | null): boolean {
  return sub?.locked === true;
}

/** Sub-bab boleh punya anak jika tidak terkunci dan levelnya masih di bawah 4. */
export function canSpawnChildren(sub: SubChapter): boolean {
  return !isSubchapterLocked(sub) && subchapterLevel(sub) < 4;
}

/** Anak langsung yang aktif (`enabled !== false`), terurut berdasarkan `order`. */
export function directChildSubchapters(
  subchapters: SubChapter[],
  parentId: string
): SubChapter[] {
  return subchapters
    .filter((s) => s.parent_id === parentId && s.enabled !== false)
    .sort((a, b) => (a.order ?? 0) - (b.order ?? 0));
}

/**
 * Bangun anak sub-bab dari hasil AI: level mengikuti kedalaman relatif,
 * induk = kedalaman terdekat yang lebih dangkal (atau `parentId`), order
 * berurutan per induk, dan isi disimpan di `bodies` dengan ID sementara.
 */
export function buildGeneratedSubchapters(params: {
  parentId: string;
  parentLevel: number;
  subsections: Array<{ title: string; body: string; depth: number }>;
  orderStart: number;
  seed: string;
}): { subchapters: SubChapter[]; bodies: Record<string, string> } {
  const { parentId, parentLevel, subsections, orderStart, seed } = params;
  const subchapters: SubChapter[] = [];
  const bodies: Record<string, string> = {};
  const stack: Array<{ depth: number; id: string }> = [];
  const siblingCount = new Map<string, number>([[parentId, orderStart]]);

  subsections.forEach((sub, index) => {
    while (stack.length > 0 && stack[stack.length - 1].depth >= sub.depth) {
      stack.pop();
    }
    const parent = stack.length > 0 ? stack[stack.length - 1].id : parentId;
    const order = (siblingCount.get(parent) ?? 0) + 1;
    siblingCount.set(parent, order);
    const id = `${parentId}.__auto_${seed}_${index + 1}`;
    const level = Math.min(parentLevel + sub.depth, 4) as 1 | 2 | 3 | 4;
    subchapters.push({
      id,
      title: sub.title,
      parent_id: parent,
      level,
      order,
      enabled: true,
      locked: false,
    });
    bodies[id] = sub.body;
    stack.push({ depth: sub.depth, id });
  });

  return { subchapters, bodies };
}
