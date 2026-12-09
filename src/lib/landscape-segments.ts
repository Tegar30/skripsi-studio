import { CAPTION_LINE } from "@/lib/rich-text";

export const LANDSCAPE_MARKER = "[LANDSCAPE]";

export type ContentSegment = { landscape: boolean; content: string };

const TABLE_LINE = /^\|.*\|$/;
const SOURCE_LINE = /^(Sumber|Source)\s*:/i;
const MAX_PORTRAIT_COLUMNS = 8;

const isTable = (line: string) => TABLE_LINE.test(line.trim());
const isSource = (line: string) => SOURCE_LINE.test(line.trim());

function countColumns(row: string): number {
  const cells = row.trim().split("|");
  if (cells[0]?.trim() === "") cells.shift();
  if (cells[cells.length - 1]?.trim() === "") cells.pop();
  return cells.length;
}

function nextNonEmpty(lines: string[], from: number): number {
  for (let i = from; i < lines.length; i++) {
    if (lines[i].trim() !== "") return i;
  }
  return lines.length;
}

function prevNonEmpty(lines: string[], from: number): number {
  for (let i = from - 1; i >= 0; i--) {
    if (lines[i].trim() !== "") return i;
  }
  return -1;
}

function tableEnd(lines: string[], start: number): number {
  let end = start;
  while (end + 1 < lines.length && isTable(lines[end + 1])) end++;
  return end;
}

export function segmentChapterContent(content: string): ContentSegment[] {
  if (!content.trim()) return [];

  const lines = content.split("\n");
  const hasMarker = lines.some((l) => l.trim() === LANDSCAPE_MARKER);

  // Identify wide table blocks (safety net when no marker is present).
  const wideBlocks: Array<[number, number]> = [];
  for (let i = 0; i < lines.length; i++) {
    if (!isTable(lines[i]) || isTable(lines[i - 1] ?? "")) continue;
    const end = tableEnd(lines, i);
    if (countColumns(lines[i]) > MAX_PORTRAIT_COLUMNS)
      wideBlocks.push([i, end]);
    i = end;
  }

  if (!hasMarker && wideBlocks.length === 0) {
    return [{ landscape: false, content }];
  }

  const landscape = new Array<boolean>(lines.length).fill(false);

  const mark = (start: number, end: number) => {
    for (let i = Math.max(0, start); i <= end && i < lines.length; i++) {
      landscape[i] = true;
    }
  };

  // Extend a landscape run upward to a directly preceding caption.
  const captionStart = (tableStart: number) => {
    const idx = prevNonEmpty(lines, tableStart);
    return idx >= 0 && CAPTION_LINE.test(lines[idx].trim()) ? idx : tableStart;
  };

  // Extend a landscape run downward past a following Sumber/Source line.
  const sourceEnd = (end: number) => {
    const next = nextNonEmpty(lines, end + 1);
    return isSource(lines[next] ?? "") ? next : end;
  };

  for (const [start, end] of wideBlocks) {
    mark(captionStart(start), sourceEnd(end));
  }

  for (let i = 0; i < lines.length; i++) {
    if (lines[i].trim() !== LANDSCAPE_MARKER) continue;
    let start = i;
    let end = i;
    const next = nextNonEmpty(lines, i + 1);
    if (next < lines.length) {
      if (isTable(lines[next])) {
        end = sourceEnd(tableEnd(lines, next));
      } else if (
        CAPTION_LINE.test(lines[next].trim()) &&
        isTable(lines[nextNonEmpty(lines, next + 1)] ?? "")
      ) {
        // Marker above a caption: pull caption, then the table under it.
        const table = nextNonEmpty(lines, next + 1);
        end = sourceEnd(tableEnd(lines, table));
      } else {
        // Marker manual per sub-bab (setelah heading): landscape sampai heading berikutnya.
        end = next;
        while (
          end + 1 < lines.length &&
          !/^#{1,6}\s/.test(lines[end + 1].trim())
        )
          end++;
      }
    }
    const prev = prevNonEmpty(lines, i);
    if (
      prev >= 0 &&
      (CAPTION_LINE.test(lines[prev].trim()) ||
        /^#{1,6}\s/.test(lines[prev].trim()))
    )
      start = prev;
    mark(start, end);
  }

  const groups: Array<{ landscape: boolean; lines: string[] }> = [];
  for (let i = 0; i < lines.length; i++) {
    if (lines[i].trim() === LANDSCAPE_MARKER) continue;
    const line = lines[i].trim();
    const last = groups[groups.length - 1];
    if (!last || last.landscape !== landscape[i]) {
      groups.push({ landscape: landscape[i], lines: [line] });
    } else {
      last.lines.push(line);
    }
  }

  return groups
    .map((g) => {
      const body = g.lines.slice();
      while (body[0] === "") body.shift();
      while (body[body.length - 1] === "") body.pop();
      return { landscape: g.landscape, content: body.join("\n") };
    })
    .filter((s) => s.content !== "");
}
