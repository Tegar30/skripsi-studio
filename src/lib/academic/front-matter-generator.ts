import type { Chapter, SubChapter } from "../types";
import { toRomanNumeral, normalizeChapterTitle } from "../chapter-tree";

export interface TocEntry {
  id: string;
  label: string;
  level: 1 | 2 | 3 | 4;
  parentId?: string | null;
}

export interface LotEntry {
  id: string;
  label: string;
  // caption position: "above" or "below"
  captionPosition: "above" | "below";
}

export interface LoFEntry {
  id: string;
  label: string;
  captionPosition: "above" | "below";
}

export interface FrontMatter {
  toc: TocEntry[];
  lot: LotEntry[];
  lof: LoFEntry[];
  frontMatterPageStart: "lower_roman" | "hidden";
}

interface CaptionEntry {
  id: string;
  label: string;
  captionPosition: "above" | "below";
}

function isRomanStyle(style: string): boolean {
  return ["roman_dash", "roman_dot", "roman_plain"].includes(style);
}

/**
 * Pola tangkapan Tabel / Gambar. Romawi diperluas ke [IVX]+ agar
 * Bab I sampai Bab VI (dan seterusnya) terdeteksi.
 */
function getCaptionPattern(style: string, kind: "Tabel" | "Gambar"): RegExp {
  const prefix = kind;
  switch (style) {
    case "roman_dash":
      return new RegExp(`${prefix} ([IVX]+-[0-9]+)`, "g");
    case "roman_dot":
      return new RegExp(`${prefix} ([IVX]+\\.[0-9]+)`, "g");
    case "roman_plain":
      return new RegExp(`${prefix} ([IVX]+[0-9]*|[0-9]+)`, "g");
    case "arab_dash":
      return new RegExp(`${prefix} ([0-9]+-[0-9]+)`, "g");
    case "arab_dot":
      return new RegExp(`${prefix} ([0-9]+\\.[0-9]+)`, "g");
    case "global":
      return new RegExp(`${prefix} ([0-9]+)`, "g");
    default:
      return new RegExp(`${prefix} ([0-9]+(?:\\.[0-9]+)*)`, "g");
  }
}

function extractCaptions(
  text: string,
  pattern: RegExp,
  kind: "Tabel" | "Gambar"
): CaptionEntry[] {
  const results: CaptionEntry[] = [];
  const regex = new RegExp(pattern.source, pattern.flags);
  let match: RegExpExecArray | null;

  while ((match = regex.exec(text)) !== null) {
    const number = (match[1] || "").trim();
    results.push({
      id: `obj-${kind.toLowerCase()}-${results.length + 1}`,
      label: `${kind} ${number}`,
      // Tabel lazimnya di atas objek, gambar di bawah objek.
      captionPosition: kind === "Tabel" ? "above" : "below",
    });
  }

  return results;
}

function subchapterLevel(sub: SubChapter): 2 | 3 | 4 {
  if (sub.level === 3 || sub.level === 4) return sub.level;
  if (sub.level === 2) return 2;
  return sub.parent_id ? 3 : 2;
}

/**
 * ToC 4 tingkat berdasarkan parent_id dan order. Status kunci tidak
 * menyembunyikan entri; hanya enabled === false yang dilewati.
 */
function buildToc(chapters: Chapter[], style: string): TocEntry[] {
  const entries: TocEntry[] = [];

  for (const chapter of chapters) {
    const numeral = isRomanStyle(style)
      ? toRomanNumeral(chapter.chapter_number)
      : String(chapter.chapter_number);
    entries.push({
      id: chapter.id,
      label: `BAB ${numeral} ${normalizeChapterTitle(chapter.title)}`,
      level: 1,
      parentId: null,
    });

    const subs = (chapter.subchapters ?? []).filter(
      (sub) => sub.enabled !== false
    );
    const childrenOf = new Map<string, SubChapter[]>();
    for (const sub of subs) {
      const key = sub.parent_id ?? "";
      const list = childrenOf.get(key) ?? [];
      list.push(sub);
      childrenOf.set(key, list);
    }
    for (const list of childrenOf.values()) {
      list.sort((a, b) => (a.order ?? 0) - (b.order ?? 0));
    }

    const walk = (parentId: string, depth: 2 | 3 | 4) => {
      for (const sub of childrenOf.get(parentId) ?? []) {
        entries.push({
          id: sub.id,
          label: `${sub.id} ${sub.title}`,
          level: depth,
          parentId: parentId || null,
        });
        if (depth < 4) {
          walk(sub.id, (depth + 1) as 3 | 4);
        }
      }
    };

    walk("", 2);
    // Anak yang parent_id-nya tidak ditemukan tetap ditampilkan (bukan hilang diam-diam).
    const counted = new Set(entries.map((entry) => entry.id));
    for (const sub of subs) {
      if (counted.has(sub.id)) continue;
      entries.push({
        id: sub.id,
        label: `${sub.id} ${sub.title}`,
        level: subchapterLevel(sub),
        parentId: sub.parent_id ?? null,
      });
    }
  }

  return entries;
}

export function generateFrontMatter(
  chapters: Chapter[],
  manuscriptText: string,
  numberingStyle: string
): FrontMatter {
  const lot = extractCaptions(
    manuscriptText,
    getCaptionPattern(numberingStyle, "Tabel"),
    "Tabel"
  );
  const lof = extractCaptions(
    manuscriptText,
    getCaptionPattern(numberingStyle, "Gambar"),
    "Gambar"
  );
  const toc = buildToc(chapters, numberingStyle);

  return {
    toc,
    lot,
    lof,
    frontMatterPageStart: "lower_roman",
  };
}
