import {
  AlignmentType,
  Math as DocxMath,
  MathRun,
  Paragraph,
  Table,
  TableCell,
  TableRow,
  TextRun,
  WidthType,
} from "docx";
import { CAPTION_LINE } from "../rich-text";

interface RunStyle {
  bold?: boolean;
  italics?: boolean;
  underline?: boolean;
  strike?: boolean;
  sup?: boolean;
  sub?: boolean;
  color?: string;
  highlightFill?: string;
  sizeHalfPt?: number;
  font?: string;
}

function parseStyleAttrs(raw: string): Partial<RunStyle> {
  const style: Partial<RunStyle> = {};
  for (const part of raw.split(";")) {
    const [key, ...rest] = part.split("=");
    const value = rest.join("=").trim();
    if (key === "color" && /^#[0-9a-fA-F]{6}$/.test(value))
      style.color = value.slice(1);
    else if (key === "size" && /^\d{1,2}(\.\d+)?pt$/.test(value))
      style.sizeHalfPt = Math.round(parseFloat(value) * 2);
    else if (key === "font" && /^[\w \-]{1,60}$/.test(value))
      style.font = value;
  }
  return style;
}

export function parseInlineRuns(
  text: string,
  font: string,
  sizeHalfPt: number,
  baseBold = false,
  style: RunStyle = {}
): (TextRun | DocxMath)[] {
  const tokens = text
    .split(
      /(\$\$[^$]+\$\$|\$[^$]+\$|\*\*[^*]+\*\*|~~[^~]+~~|\*[^*]+\*|__[^_]+__|\[sup\].*?\[\/sup\]|\[sub\].*?\[\/sub\]|\[hl:#[0-9a-fA-F]{6}\].*?\[\/hl\]|\[st:[^\]]*\].*?\[\/st\])/g
    )
    .filter(Boolean);
  const recurse = (inner: string, extra: Partial<RunStyle>) =>
    parseInlineRuns(inner, font, sizeHalfPt, baseBold, { ...style, ...extra });

  return tokens.flatMap((token): (TextRun | DocxMath)[] => {
    if (
      (token.startsWith("$$") && token.endsWith("$$")) ||
      (token.startsWith("$") && token.endsWith("$"))
    ) {
      const expr = token.startsWith("$$")
        ? token.slice(2, -2).trim()
        : token.slice(1, -1).trim();
      return [new DocxMath({ children: [new MathRun(expr)] })];
    }
    if (token.startsWith("**") && token.endsWith("**"))
      return recurse(token.slice(2, -2), { bold: true });
    if (token.startsWith("~~") && token.endsWith("~~"))
      return recurse(token.slice(2, -2), { strike: true });
    if (token.startsWith("__") && token.endsWith("__"))
      return recurse(token.slice(2, -2), { underline: true });
    if (token.startsWith("*") && token.endsWith("*") && token.length > 2)
      return recurse(token.slice(1, -1), { italics: true });
    if (token.startsWith("[sup]") && token.endsWith("[/sup]"))
      return recurse(token.slice(5, -6), { sup: true, sub: false });
    if (token.startsWith("[sub]") && token.endsWith("[/sub]"))
      return recurse(token.slice(5, -6), { sub: true, sup: false });
    const hl = token.match(/^\[hl:(#[0-9a-fA-F]{6})\](.*)\[\/hl\]$/);
    if (hl) return recurse(hl[2], { highlightFill: hl[1].slice(1) });
    const st = token.match(/^\[st:([^\]]*)\](.*)\[\/st\]$/);
    if (st) return recurse(st[2], parseStyleAttrs(st[1]));
    return [
      new TextRun({
        text: token,
        font: style.font ?? font,
        size: style.sizeHalfPt ?? sizeHalfPt,
        bold: baseBold || style.bold,
        italics: style.italics,
        underline: style.underline ? {} : undefined,
        strike: style.strike,
        superScript: style.sup,
        subScript: style.sub,
        color: style.color,
        shading: style.highlightFill
          ? { fill: style.highlightFill }
          : undefined,
      }),
    ];
  });
}

export const ALIGN_PREFIX = /^\[AL:(left|center|right|justify)\]\s?/;
export const PARA_FORMAT_PREFIX = /^\[PF:([^\]]+)\]\s?/;
export const TABLE_LINE = /^\|.*\|$/;
export const LIST_LINE = /^([A-Z]\.|[a-z]\.|\d+\.|[•-])\s+/;

export function splitTableCell(line: string): string[] {
  return line
    .trim()
    .replace(/^\|/, "")
    .replace(/\|$/, "")
    .split("|")
    .map((cell) => cell.trim());
}

export function buildTable(
  rows: string[][],
  font: string,
  sizeHalfPt: number
): Table {
  const width = Math.max(...rows.map((row) => row.length));
  return new Table({
    width: { size: 100, type: WidthType.PERCENTAGE },
    rows: rows.map(
      (row, rowIndex) =>
        new TableRow({
          tableHeader: rowIndex === 0,
          children: Array.from({ length: width }, (_, index) => {
            const cell = stripPlaceholderMarkers(
              (row[index] ?? "").replace(/\\\|/g, "|")
            );
            return new TableCell({
              children: [
                new Paragraph({
                  alignment: AlignmentType.LEFT,
                  children: parseInlineRuns(
                    cell,
                    font,
                    sizeHalfPt,
                    rowIndex === 0
                  ),
                }),
              ],
            });
          }),
        })
    ),
  });
}

export function formatAutoSourceLine(
  sourcePrefix: "Sumber:" | "Source:",
  year = new Date().getFullYear()
): string {
  return sourcePrefix === "Source:"
    ? `Source: Author's Analysis (${year})`
    : `Sumber: Olahan Peneliti (${year})`;
}

export function hasFollowingSourceLine(
  lines: string[],
  startIndex: number
): boolean {
  let checked = 0;
  for (let j = startIndex + 1; j < lines.length && checked < 2; j += 1) {
    const candidate = lines[j].trim();
    if (!candidate) continue;
    checked += 1;
    if (/^(?:Sumber|Source)\s*:/i.test(candidate)) return true;
    if (!CAPTION_LINE.test(candidate)) return false;
  }
  return false;
}

export function stripPlaceholderMarkers(text: string): string {
  return text
    .replace(
      /\[(?:PERLU DATA LAPANGAN|MASUKKAN DATA(?: HASIL OLAH)?|BUTUH REFERENSI)[^\]]*\]/gi,
      ""
    )
    .replace(/[ \t]{2,}/g, " ")
    .replace(/\s+([.,;:])/g, "$1")
    .trim();
}

export function stripHtmlToLines(raw: string): string[] {
  return raw
    .replace(/<(?:\/p|\/div|\/h[1-6]|\/li|\/tr|br\s*\/?)>/gi, "\n")
    .replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;/gi, " ")
    .split("\n")
    .map((l) => l.replace(/[ \t]+/g, " ").trim())
    .filter(Boolean);
}
