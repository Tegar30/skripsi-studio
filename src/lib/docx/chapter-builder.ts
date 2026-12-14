import {
  AlignmentType,
  HeadingLevel,
  ImageRun,
  Math as DocxMath,
  MathRun,
  Paragraph,
  Table,
  TextRun,
} from "docx";
import { CAPTION_LINE } from "../rich-text";
import { alignOf, cmToTwip, spacingToLineValue, type DocxAlign } from "./units";
import {
  ALIGN_PREFIX,
  LIST_LINE,
  PARA_FORMAT_PREFIX,
  TABLE_LINE,
  buildTable,
  formatAutoSourceLine,
  hasFollowingSourceLine,
  parseInlineRuns,
  splitTableCell,
  stripPlaceholderMarkers,
} from "./inline-parser";

export function buildChapterParagraphs(
  content: string,
  font: string,
  bodySizeHalfPt: number,
  subchapterSizeHalfPt: number,
  captionSizeHalfPt: number,
  lineSpacing: number,
  paragraphAfter: number,
  firstLineTwip: number,
  boldHeading: boolean,
  bodyAlign: DocxAlign,
  tableSizeHalfPt: number,
  sourcePrefix: "Sumber:" | "Source:" = "Sumber:"
): (Paragraph | Table)[] {
  const lines = (content ?? "").split(/\r?\n/);
  const paragraphs: (Paragraph | Table)[] = [];
  const listIndentTwip = cmToTwip(1.25);

  for (let i = 0; i < lines.length; i += 1) {
    const rawLine = lines[i];
    const line = rawLine.trim();
    if (!line) continue;

    if (line === "[PAGEBREAK]") {
      paragraphs.push(new Paragraph({ pageBreakBefore: true, children: [] }));
      continue;
    }

    const imgLine = line.match(/^\[IMG:([^\]]*)\](.*?)\[\/IMG\]$/);
    if (imgLine) {
      const meta = imgLine[1];
      const src = imgLine[2];
      let wPct = 75;
      let al: "left" | "center" | "right" = "center";
      let alt = "Gambar";
      for (const p of meta.split(";")) {
        const [k, ...r] = p.split("=");
        const v = r.join("=");
        if (k === "w")
          wPct = Math.max(15, Math.min(100, parseInt(v, 10) || 75));
        else if (
          k === "al" &&
          (v === "left" || v === "center" || v === "right")
        )
          al = v;
        else if (k === "alt" && v) alt = decodeURIComponent(v);
      }
      const b64Match = src.match(/^data:image\/(png|jpeg|jpg);base64,(.+)$/i);
      if (b64Match) {
        const type = b64Match[1].toLowerCase() === "png" ? "png" : "jpg";
        const bin = atob(b64Match[2]);
        const bytes = new Uint8Array(bin.length);
        for (let b = 0; b < bin.length; b += 1) bytes[b] = bin.charCodeAt(b);
        const targetW = Math.round(450 * (wPct / 100));
        const targetH = Math.round(targetW * 0.65);
        paragraphs.push(
          new Paragraph({
            alignment:
              al === "left"
                ? AlignmentType.LEFT
                : al === "right"
                  ? AlignmentType.RIGHT
                  : AlignmentType.CENTER,
            spacing: { before: 120, after: 120 },
            children: [
              new ImageRun({
                data: bytes,
                transformation: { width: targetW, height: targetH },
                type,
              }),
            ],
          })
        );
      } else {
        paragraphs.push(
          new Paragraph({
            alignment: AlignmentType.CENTER,
            spacing: { before: 120, after: 120 },
            children: [
              new TextRun({
                text: `[${alt}]`,
                italics: true,
                font,
                size: bodySizeHalfPt,
              }),
            ],
          })
        );
      }
      if (!hasFollowingSourceLine(lines, i)) {
        paragraphs.push(
          new Paragraph({
            alignment: AlignmentType.CENTER,
            spacing: { after: paragraphAfter, line: lineSpacing },
            children: [
              new TextRun({
                text: formatAutoSourceLine(sourcePrefix),
                italics: true,
                font,
                size: captionSizeHalfPt,
              }),
            ],
          })
        );
      }
      continue;
    }

    if (TABLE_LINE.test(line)) {
      const rows: string[][] = [];
      while (i < lines.length && TABLE_LINE.test(lines[i].trim())) {
        const row = lines[i].trim();
        if (!/^\|?[\s:|-]+\|?$/.test(row) || !row.includes("-"))
          rows.push(splitTableCell(row));
        i += 1;
      }
      i -= 1;
      if (rows.length) {
        paragraphs.push(buildTable(rows, font, tableSizeHalfPt));
        if (!hasFollowingSourceLine(lines, i)) {
          paragraphs.push(
            new Paragraph({
              alignment: AlignmentType.CENTER,
              spacing: { after: paragraphAfter, line: lineSpacing },
              children: [
                new TextRun({
                  text: formatAutoSourceLine(sourcePrefix),
                  italics: true,
                  font,
                  size: captionSizeHalfPt,
                }),
              ],
            })
          );
        }
      }
      continue;
    }

    let text = stripPlaceholderMarkers(line);
    if (!text) continue;
    let alignStr: string | undefined;
    let pfRaw: string | undefined;
    for (let k = 0; k < 2; k += 1) {
      const aMatch = text.match(ALIGN_PREFIX);
      if (aMatch && !alignStr) {
        alignStr = aMatch[1];
        text = text.replace(ALIGN_PREFIX, "");
        continue;
      }
      const pMatch = text.match(PARA_FORMAT_PREFIX);
      if (pMatch && !pfRaw) {
        pfRaw = pMatch[1];
        text = text.replace(PARA_FORMAT_PREFIX, "");
        continue;
      }
      break;
    }
    const bodyAlignForLine = alignOf(alignStr, bodyAlign);

    if (text.startsWith("#### ")) {
      paragraphs.push(
        new Paragraph({
          heading: HeadingLevel.HEADING_4,
          spacing: { before: 160, after: 80, line: lineSpacing },
          children: parseInlineRuns(
            text.slice(5).trim(),
            font,
            subchapterSizeHalfPt,
            boldHeading,
            { color: "000000" }
          ),
        })
      );
      continue;
    }

    if (text.startsWith("### ")) {
      paragraphs.push(
        new Paragraph({
          heading: HeadingLevel.HEADING_3,
          spacing: { before: 200, after: 100, line: lineSpacing },
          children: parseInlineRuns(
            text.slice(4).trim(),
            font,
            subchapterSizeHalfPt,
            boldHeading,
            { color: "000000" }
          ),
        })
      );
      continue;
    }

    if (text.startsWith("## ")) {
      paragraphs.push(
        new Paragraph({
          heading: HeadingLevel.HEADING_2,
          spacing: { before: 240, after: 120, line: lineSpacing },
          children: parseInlineRuns(
            text.slice(3).trim(),
            font,
            subchapterSizeHalfPt,
            boldHeading,
            { color: "000000" }
          ),
        })
      );
      continue;
    }

    if (text.startsWith("$$") && text.endsWith("$$") && text.length > 4) {
      const expr = text.slice(2, -2).trim();
      paragraphs.push(
        new Paragraph({
          alignment: AlignmentType.CENTER,
          spacing: { before: 120, after: 120, line: lineSpacing },
          children: [new DocxMath({ children: [new MathRun(expr)] })],
        })
      );
      continue;
    }

    if (CAPTION_LINE.test(text)) {
      paragraphs.push(
        new Paragraph({
          alignment: AlignmentType.CENTER,
          spacing: { before: 160, after: 120, line: lineSpacing },
          children: parseInlineRuns(text, font, captionSizeHalfPt, true),
        })
      );
      continue;
    }

    const isListLine = LIST_LINE.test(text);
    const customIndent: {
      left?: number;
      right?: number;
      firstLine?: number;
      hanging?: number;
    } = isListLine ? { left: listIndentTwip } : { firstLine: firstLineTwip };
    let customBefore: number | undefined;
    let customAfter = paragraphAfter;
    let customLine = lineSpacing;

    if (pfRaw) {
      let leftCm = 0;
      let rightCm = 0;
      let tiCm = 0;
      for (const part of pfRaw.split(";")) {
        const [k, v] = part.split("=");
        const num = parseFloat(v || "");
        if (!Number.isFinite(num)) continue;
        if (k === "l") leftCm = num;
        else if (k === "r") rightCm = num;
        else if (k === "ti") tiCm = num;
        else if (k === "sb" && num >= 0) customBefore = Math.round(num * 20);
        else if (k === "sa" && num >= 0) customAfter = Math.round(num * 20);
        else if (k === "lh" && num > 0) customLine = spacingToLineValue(num);
      }
      if (leftCm > 0) customIndent.left = cmToTwip(leftCm);
      if (rightCm > 0) customIndent.right = cmToTwip(rightCm);
      if (tiCm > 0) {
        delete customIndent.hanging;
        customIndent.firstLine = cmToTwip(tiCm);
      } else if (tiCm < 0) {
        delete customIndent.firstLine;
        customIndent.hanging = cmToTwip(Math.abs(tiCm));
      }
    }

    paragraphs.push(
      new Paragraph({
        alignment: bodyAlignForLine,
        indent: customIndent,
        spacing: {
          ...(customBefore !== undefined ? { before: customBefore } : {}),
          after: customAfter,
          line: customLine,
        },
        children: parseInlineRuns(text, font, bodySizeHalfPt),
      })
    );
  }

  return paragraphs;
}
