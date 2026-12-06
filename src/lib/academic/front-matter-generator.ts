import type { Chapter } from "../types";
import { toRomanNumeral } from "../project-store";

export interface TocEntry {
  id: string;
  label: string;
  level: 1 | 2 | 3;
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
  // caption position: "above" or "below"
  captionPosition: "above" | "below";
}

export interface FrontMatter {
  toc: TocEntry[];
  lot: LotEntry[];
  lof: LoFEntry[];
  frontMatterPageStart: "lower_roman" | "hidden";
}

function isRomanStyle(style: string): boolean {
  return ["roman_dash", "roman_dot", "roman_plain"].includes(style);
}

function getNumberingPattern(style: string): RegExp {
  switch (style) {
    case "roman_dash": return /Tabel (V-[0-9]+)|Gambar (V-[0-9]+)/g;
    case "roman_dot": return /Tabel (V\.[0-9]+)|Gambar (V\.[0-9]+)/g;
    case "roman_plain": return /Tabel (V[0-9]*|[0-9]+)|Gambar (V[0-9]*|[0-9]+)/g;
    case "arab_dash": return /Tabel ([0-9]+-[0-9]+)|Gambar ([0-9]+-[0-9]+)/g;
    case "arab_dot": return /Tabel ([0-9]+\.[0-9]+)|Gambar ([0-9]+\.[0-9]+)/g;
    case "global": return /Tabel ([0-9]+)|Gambar ([0-9]+)/g;
    default: return /Tabel ([0-9]+(\.[0-9]+)*)|Gambar ([0-9]+(\.[0-9]+)*)/g;
  }
}

function extractCaptions(text: string, pattern: RegExp): Array<{ id: string; label: string; captionPosition: "above" | "below" }> {
  const results: Array<{ id: string; label: string; captionPosition: "above" | "below" }> = [];
  let match;
  while ((match = pattern.exec(text)) !== null) {
    const fullMatch = match[0];
    const isTable = fullMatch.startsWith("Tabel");
    const position: "above" | "below" = isTable ? "above" : "below";
    const number = (match[1] || match[2] || "").trim();
    results.push({
      id: `obj-${results.length + 1}`,
      label: fullMatch.trim(),
      captionPosition: position,
    });
  }
  return results;
}

function buildToc(chapters: Chapter[], style: string): TocEntry[] {
  const entries: TocEntry[] = [];

  function walk(ch: Chapter, level: 1 | 2 | 3) {
    if (ch.is_locked) return;
    const numeral = isRomanStyle(style) && level === 1 ? toRomanNumeral(ch.chapter_number) : String(ch.chapter_number);
    const label = level === 1 ? `BAB ${numeral} ${ch.title}` : ch.title;
    entries.push({ id: ch.id, label, level });
    for (const sub of ch.subchapters ?? []) {
      if (sub.enabled === false) continue;
      entries.push({ id: sub.id, label: `${ch.title} — ${sub.title}`, level: 2 });
    }
  }

  for (const ch of chapters) {
    walk(ch, 1);
  }

  return entries;
}

export function generateFrontMatter(
  chapters: Chapter[],
  manuscriptText: string,
  numbering_style: string
): FrontMatter {
  const pattern = getNumberingPattern(numbering_style);
  const lot = extractCaptions(manuscriptText, pattern);
  const lof = extractCaptions(manuscriptText, pattern);

  // Build TOC from active chapters only
  const toc = buildToc(chapters, numbering_style);

  return {
    toc,
    lot,
    lof,
    frontMatterPageStart: "lower_roman",
  };
}
