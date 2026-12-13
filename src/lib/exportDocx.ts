import {
  AlignmentType,
  Document,
  Footer,
  Header,
  HeadingLevel,
  ImageRun,
  Math as DocxMath,
  MathRun,
  NumberFormat,
  Packer,
  PageNumber,
  PageOrientation,
  Paragraph,
  SectionType,
  Table,
  TableCell,
  TableRow,
  TableOfContents,
  TextRun,
  WidthType,
  type ISectionOptions,
} from "docx";
import type { Project, Chapter, WritingGuideline } from "./types";
import { DEFAULT_GUIDELINE, mergeGuideline } from "./format-guidelines";
import { parseLayoutPreferences } from "./preferences";
import { normalizeChapterTitle, toRomanNumeral } from "./project-store";
import { CAPTION_LINE } from "./rich-text";
import { segmentChapterContent } from "./landscape-segments";
import { normalizeResearchBlueprint } from "./research-blueprint";

export interface DocxReferenceItem {
  authors?: string[];
  year?: number | null;
  title?: string;
  journal?: string;
  doi?: string;
  url?: string;
}

export type LogoFetcher = (
  url?: string | null
) => Promise<{ data: ArrayBuffer; type: "png" | "jpg" } | null>;

export interface BuildDocxOptions {
  fetchLogo?: LogoFetcher;
}

type DocxAlign = (typeof AlignmentType)[keyof typeof AlignmentType];

const CM_TO_TWIP = 567;

function cmToTwip(cm: number): number {
  return Math.round(cm * CM_TO_TWIP);
}

function ptToHalfPt(pt: number): number {
  return Math.round(pt * 2);
}

function spacingToLineValue(spacing: number): number {
  return Math.round(spacing * 240);
}

async function fetchLogoBuffer(
  url?: string | null
): Promise<{ data: ArrayBuffer; type: "png" | "jpg" } | null> {
  if (!url) return null;
  try {
    const response = await fetch(url);
    if (!response.ok) return null;
    const contentType = (
      response.headers.get("content-type") || ""
    ).toLowerCase();
    const data = await response.arrayBuffer();
    const bytes = new Uint8Array(data.slice(0, 4));
    const isPng =
      bytes[0] === 0x89 &&
      bytes[1] === 0x50 &&
      bytes[2] === 0x4e &&
      bytes[3] === 0x47;
    const isJpg = bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff;
    if (
      !isPng &&
      !isJpg &&
      !contentType.includes("image/png") &&
      !contentType.includes("image/jpeg") &&
      !contentType.includes("image/jpg")
    ) {
      return null;
    }
    const type: "png" | "jpg" =
      isJpg ||
      (!isPng && (contentType.includes("jpeg") || contentType.includes("jpg")))
        ? "jpg"
        : "png";
    return { data, type };
  } catch {
    return null;
  }
}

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

function parseInlineRuns(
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

const ALIGN_PREFIX = /^\[AL:(left|center|right|justify)\]\s?/;
const PARA_FORMAT_PREFIX = /^\[PF:([^\]]+)\]\s?/;
const TABLE_LINE = /^\|.*\|$/;
const LIST_LINE = /^([A-Z]\.|[a-z]\.|\d+\.|[•-])\s+/;

function alignOf(align: string | undefined, fallback: DocxAlign): DocxAlign {
  if (align === "center") return AlignmentType.CENTER;
  if (align === "right") return AlignmentType.RIGHT;
  if (align === "left") return AlignmentType.LEFT;
  if (align === "justify") return AlignmentType.JUSTIFIED;
  return fallback;
}

function splitTableCell(line: string): string[] {
  return line
    .trim()
    .replace(/^\|/, "")
    .replace(/\|$/, "")
    .split("|")
    .map((cell) => cell.trim());
}

function buildTable(rows: string[][], font: string, sizeHalfPt: number): Table {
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

function buildChapterParagraphs(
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

export function landscapePageSize(
  landscape: boolean,
  width: number,
  height: number
): { width: number; height: number } {
  return landscape ? { width: height, height: width } : { width, height };
}

function stripHtmlToLines(raw: string): string[] {
  return raw
    .replace(/<(?:\/p|\/div|\/h[1-6]|\/li|\/tr|br\s*\/?)>/gi, "\n")
    .replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;/gi, " ")
    .split("\n")
    .map((l) => l.replace(/[ \t]+/g, " ").trim())
    .filter(Boolean);
}

export function extractSyncedCaptions(chapters: Chapter[]): {
  tables: string[];
  figures: string[];
} {
  const tables: string[] = [];
  const figures: string[] = [];
  const seenTables = new Set<string>();
  const seenFigures = new Set<string>();
  const TABLE_BLOCK_LINE = /^\|.*\|$/;

  for (const ch of chapters) {
    const lines = stripHtmlToLines(ch.content || "");
    const usedNumbers = new Set<number>();
    const blockStart = new Set<number>();

    for (let i = 0; i < lines.length; i++) {
      const line = lines[i];
      if (TABLE_BLOCK_LINE.test(line)) {
        const cells = line
          .slice(1, -1)
          .split("|")
          .map((c) => c.trim());
        const isSeparator =
          cells.length > 0 && cells.every((c) => /^:?-{2,}:?$/.test(c));
        if (isSeparator && i > 0) {
          blockStart.add(i - 1);
        } else if (!isSeparator && !TABLE_BLOCK_LINE.test(lines[i - 1] ?? "")) {
          // Tabel tanpa baris pemisah: blok dimulai di baris pipe pertama.
          blockStart.add(i);
        }
        continue;
      }
      if (!CAPTION_LINE.test(line)) continue;
      if (/^tabel\b/i.test(line)) {
        const num = line.match(/^Tabel\s+(?:[IVX\d]+[.-])?(\d+)/i)?.[1];
        if (num) usedNumbers.add(Number(num));
        if (!seenTables.has(line)) {
          seenTables.add(line);
          tables.push(line);
        }
      } else if (/^gambar\b/i.test(line)) {
        if (!seenFigures.has(line)) {
          seenFigures.add(line);
          figures.push(line);
        }
      }
    }

    // Tabel nyata tanpa baris caption tetap harus masuk DAFTAR TABEL.
    let autoNum = 1;
    for (const start of blockStart) {
      const prev = lines[start - 1] ?? "";
      if (CAPTION_LINE.test(prev) && /^tabel\b/i.test(prev)) continue;
      while (usedNumbers.has(autoNum)) autoNum += 1;
      const label = `Tabel ${ch.chapter_number}.${autoNum} Tanpa Judul`;
      usedNumbers.add(autoNum);
      autoNum += 1;
      if (!seenTables.has(label)) {
        seenTables.add(label);
        tables.push(label);
      }
    }
  }

  return { tables, figures };
}

export function areAllChaptersComplete(chapters: Chapter[]): boolean {
  if (chapters.length < 5) return false;
  return chapters.every((ch) => {
    const words = stripHtmlToLines(ch.content || "")
      .join(" ")
      .split(/\s+/)
      .filter(Boolean).length;
    return words >= 20;
  });
}

export function buildAutoAbstractLines(
  project: Project,
  chapters: Chapter[]
): { body: string; keywords: string } {
  const bp = normalizeResearchBlueprint(project.research_blueprint);
  const title = (project.title || "Penelitian Skripsi").trim();
  const method = (
    bp.metodePenelitian ||
    project.method ||
    "penelitian akademik"
  ).trim();
  const goal =
    bp.tujuanPenelitian[0]?.trim() ||
    bp.rumusanMasalah[0]?.trim() ||
    `mengkaji ${title}`;
  const subject = bp.objekLokasi?.trim()
    ? ` pada ${bp.objekLokasi.trim()}`
    : "";

  const bab5 = chapters.find((c) => c.chapter_number === 5);
  const bab5Plain = bab5 ? stripHtmlToLines(bab5.content || "").join(" ") : "";
  const bab5Sentences = bab5Plain
    .split(/(?<=[.!?])\s+/)
    .map((s) => s.trim())
    .filter((s) => s.length >= 25)
    .slice(0, 2)
    .join(" ");

  const bodyParts = [
    `Penelitian berjudul "${title}" ini bertujuan untuk ${goal.replace(/\.+$/, "")}${subject}.`,
    `Metode yang digunakan dalam penelitian ini adalah ${method}.`,
    bab5Sentences ||
      `Hasil penelitian disusun secara sistematis mulai dari pendahuluan, kajian pustaka, metodologi, hasil dan pembahasan, hingga penutup yang menjawab rumusan masalah penelitian.`,
  ];

  const keywordCandidates = [
    bp.variabel.independen,
    bp.variabel.dependen,
    bp.variabel.intervening,
    bp.fokusPenelitian,
    bp.produkTarget,
    project.major,
    project.method,
  ]
    .map((k) => (k || "").trim())
    .filter((k) => k.length >= 3);

  const uniqueKeywords = Array.from(new Set(keywordCandidates)).slice(0, 5);
  const keywords =
    uniqueKeywords.length > 0 ? uniqueKeywords.join(", ") : title;

  return {
    body: bodyParts.join(" "),
    keywords,
  };
}

export function buildAutoEnglishAbstractLines(
  project: Project,
  chapters: Chapter[]
): { body: string; keywords: string } {
  const bp = normalizeResearchBlueprint(project.research_blueprint);
  const title = (project.title || "Undergraduate Thesis").trim();
  const method = (
    bp.metodePenelitian ||
    project.method ||
    "academic research"
  ).trim();
  const subject = bp.objekLokasi?.trim()
    ? ` conducted at ${bp.objekLokasi.trim()}`
    : "";
  const idAbstract = buildAutoAbstractLines(project, chapters);

  const body = [
    `This study, titled "${title}"${subject}, examines the research problem using ${method}.`,
    `The research is organized systematically across ${chapters.length} chapters covering background and problem formulation, literature review, research methodology, findings and discussion, and conclusions with actionable recommendations.`,
  ].join(" ");

  return {
    body,
    keywords: idAbstract.keywords,
  };
}

export async function buildDocxDocument(
  project: Project,
  chaptersArg?: Chapter[] | null,
  guidelineArg?: WritingGuideline | null,
  referencesArg?: DocxReferenceItem[] | null,
  options?: BuildDocxOptions
): Promise<Document> {
  const activeGuideline = mergeGuideline(
    DEFAULT_GUIDELINE,
    guidelineArg ?? project.guideline ?? {}
  );
  const typo = activeGuideline.typography;
  const page = activeGuideline.page_setup;
  const numbering = activeGuideline.numbering_rules;

  // project.layout_preferences diutamakan; cadangan ref_settings.editor; lalu guideline.
  const layoutSource =
    project.layout_preferences ?? project.ref_settings?.editor ?? null;
  const layout = layoutSource ? parseLayoutPreferences(layoutSource) : null;
  const bodyAlign = alignOf(
    layout ? layout.text_align : typo.text_align,
    AlignmentType.JUSTIFIED
  );

  const font = layout ? layout.font_body : typo.font_family;
  const bodySizeHalfPt = ptToHalfPt(layout ? layout.size_body : typo.body_size);
  const coverTitleSizeHalfPt = ptToHalfPt(
    layout ? layout.size_cover_title : typo.heading_size
  );
  const headingSizeHalfPt = ptToHalfPt(
    layout ? layout.size_chapter_title : typo.heading_size
  );
  const subchapterSizeHalfPt = ptToHalfPt(
    layout ? layout.size_subchapter : typo.body_size
  );
  const captionSizeHalfPt = ptToHalfPt(
    layout ? layout.size_caption : typo.body_size
  );
  const lineSpacing = spacingToLineValue(
    layout ? layout.line_spacing : typo.line_spacing
  );
  const paragraphAfter =
    ptToHalfPt(layout ? layout.space_after_paragraph : typo.paragraph_spacing) *
    10;
  const boldHeading = layout ? true : typo.bold_headings;
  const tableSizeHalfPt = layout
    ? ptToHalfPt(layout.size_table)
    : bodySizeHalfPt;

  const paperName = (layout ? layout.paper_size : page.paper_size) || "A4";
  const isLetter = /letter/i.test(paperName);
  const isF4 = /f4|folio/i.test(paperName);
  const paperWidth = isLetter ? 12240 : isF4 ? 12189 : 11906;
  const paperHeight = isLetter ? 15840 : isF4 ? 18709 : 16838;

  const marginSetup = layout
    ? {
        top: cmToTwip(layout.margin_top),
        bottom: cmToTwip(layout.margin_bottom),
        left: cmToTwip(layout.margin_left),
        right: cmToTwip(layout.margin_right),
      }
    : {
        top: cmToTwip(page.margin_top),
        bottom: cmToTwip(page.margin_bottom),
        left: cmToTwip(page.margin_left),
        right: cmToTwip(page.margin_right),
      };
  const firstLineTwip = cmToTwip(
    layout ? layout.first_line_indent : page.first_line_indent
  );

  // Format nomor halaman mengikuti layout_preferences bila ada.
  const hideFrontMatterNumbers = layout?.front_matter_page_start === "hidden";
  const frontMatterFormat = layout
    ? layout.front_matter_page_start === "lower_roman"
      ? NumberFormat.LOWER_ROMAN
      : NumberFormat.DECIMAL
    : numbering.front_matter_format === "lower_roman"
      ? NumberFormat.LOWER_ROMAN
      : NumberFormat.DECIMAL;
  const bodyFormat = layout
    ? layout.body_page_start === "continuous_decimal" ||
      layout.body_page_start === "chapter_arabic_arabic"
      ? NumberFormat.DECIMAL
      : NumberFormat.LOWER_ROMAN
    : numbering.body_format === "decimal"
      ? NumberFormat.DECIMAL
      : NumberFormat.LOWER_ROMAN;

  const coverSection = await buildCoverSection({
    project,
    font,
    bodySizeHalfPt,
    coverTitleSizeHalfPt,
    lineSpacing,
    paperWidth,
    paperHeight,
    marginSetup,
    fetchLogo: options?.fetchLogo,
  });

  const rawChapters = chaptersArg ?? project.chapters ?? [];
  const sortedChapters = [...rawChapters].sort(
    (a, b) => a.chapter_number - b.chapter_number
  );
  const syncedCaptions = extractSyncedCaptions(sortedChapters);
  const includeAbstract = areAllChaptersComplete(sortedChapters);
  const frontMatterSection = buildFrontMatterSection({
    project,
    sortedChapters,
    syncedCaptions,
    includeAbstract,
    layout,
    page,
    font,
    bodySizeHalfPt,
    headingSizeHalfPt,
    lineSpacing,
    paragraphAfter,
    bodyAlign,
    paperWidth,
    paperHeight,
    marginSetup,
    frontMatterFormat,
    hideFrontMatterNumbers,
  });

  // Body: format mengikuti layout_preferences (di atas)
  const pageNumPos = layout?.page_number_position ?? "bottom_center_top_right";
  const useArabicChapter = layout?.chapter_number_format === "arab";

  const chapterSections: ISectionOptions[] = sortedChapters.flatMap(
    (chapter, index) => {
      const chapterNumLabel = useArabicChapter
        ? String(chapter.chapter_number)
        : toRomanNumeral(chapter.chapter_number);
      const chTitle = normalizeChapterTitle(chapter.title ?? "").toUpperCase();

      const headerParagraph = new Paragraph({
        heading: HeadingLevel.HEADING_1,
        alignment: AlignmentType.CENTER,
        spacing: { after: 240, line: lineSpacing },
        children: [
          new TextRun({
            text: `BAB ${chapterNumLabel}`,
            font,
            size: headingSizeHalfPt,
            bold: boldHeading,
            color: "000000",
          }),
          new TextRun({
            text: chTitle,
            font,
            size: headingSizeHalfPt,
            bold: boldHeading,
            color: "000000",
            break: 1,
          }),
        ],
      });

      const pageNumParagraph = (alignment: DocxAlign) =>
        new Paragraph({
          alignment,
          children: [
            new TextRun({
              font,
              size: bodySizeHalfPt,
              children: [PageNumber.CURRENT],
            }),
          ],
        });

      const emptyHeader = new Header({ children: [] });
      const emptyFooter = new Footer({ children: [] });
      const bottomCenterFooter = new Footer({
        children: [pageNumParagraph(AlignmentType.CENTER)],
      });
      const bottomRightFooter = new Footer({
        children: [pageNumParagraph(AlignmentType.RIGHT)],
      });
      const topRightHeader = new Header({
        children: [pageNumParagraph(AlignmentType.RIGHT)],
      });

      const headers =
        pageNumPos === "bottom_center_all" || pageNumPos === "bottom_right_all"
          ? { first: emptyHeader, default: emptyHeader }
          : { first: emptyHeader, default: topRightHeader };

      const footers =
        pageNumPos === "bottom_center_all"
          ? { first: bottomCenterFooter, default: bottomCenterFooter }
          : pageNumPos === "bottom_right_all"
            ? { first: bottomRightFooter, default: bottomRightFooter }
            : { first: bottomCenterFooter, default: emptyFooter };

      const segments = segmentChapterContent(chapter.content ?? "");
      const chapterSegments = segments.length
        ? segments
        : [{ landscape: false, content: "" }];

      return chapterSegments.map((segment, segmentIndex) => {
        const isFirstSegment = segmentIndex === 0;
        const bodyParagraphs = buildChapterParagraphs(
          segment.content,
          font,
          bodySizeHalfPt,
          subchapterSizeHalfPt,
          captionSizeHalfPt,
          lineSpacing,
          paragraphAfter,
          firstLineTwip,
          boldHeading,
          bodyAlign,
          tableSizeHalfPt,
          layout?.source_prefix ?? "Sumber:"
        );

        return {
          properties: {
            type: SectionType.NEXT_PAGE,
            titlePage: isFirstSegment,
            page: {
              // docx swaps w:w/w:h itself when orientation is LANDSCAPE,
              // so pass the natural (unswapped) dimensions here.
              size: {
                width: paperWidth,
                height: paperHeight,
                orientation: segment.landscape
                  ? PageOrientation.LANDSCAPE
                  : PageOrientation.PORTRAIT,
              },
              margin: marginSetup,
              pageNumbers: {
                start: isFirstSegment && index === 0 ? 1 : undefined,
                formatType: bodyFormat,
              },
            },
          },
          headers,
          footers,
          children: isFirstSegment
            ? [headerParagraph, ...bodyParagraphs]
            : bodyParagraphs,
        };
      });
    }
  );

  const sections: ISectionOptions[] = [
    coverSection,
    frontMatterSection,
    ...chapterSections,
  ];

  const refs = (referencesArg ?? []).filter(
    (r) => r && (r.title || (r.authors && r.authors.length > 0))
  );
  if (refs.length > 0) {
    const refParagraphs = buildBibliographyParagraphs({
      references: refs,
      font,
      bodySizeHalfPt,
      headingSizeHalfPt,
      lineSpacing,
    });
    sections.push({
      properties: {
        type: SectionType.NEXT_PAGE,
        page: {
          size: { width: paperWidth, height: paperHeight },
          margin: marginSetup,
        },
      },
      children: refParagraphs,
    });
  }

  return new Document({
    features: { updateFields: true },
    sections,
  });
}

export function buildFrontMatterSection({
  project,
  sortedChapters,
  syncedCaptions,
  includeAbstract,
  layout = null,
  page = { first_line_indent: 1.27 },
  font = "Times New Roman",
  bodySizeHalfPt = 24,
  headingSizeHalfPt = 28,
  lineSpacing = 360,
  paragraphAfter = 0,
  bodyAlign = AlignmentType.JUSTIFIED,
  paperWidth = 11906,
  paperHeight = 16838,
  marginSetup = { top: 1701, bottom: 1701, left: 2268, right: 1701 },
  frontMatterFormat = NumberFormat.LOWER_ROMAN,
  hideFrontMatterNumbers = false,
}: {
  project: Project;
  sortedChapters: Chapter[];
  syncedCaptions: { tables: string[]; figures: string[] };
  includeAbstract: boolean;
  layout?: ReturnType<typeof parseLayoutPreferences> | null;
  page?: { first_line_indent?: number };
  font?: string;
  bodySizeHalfPt?: number;
  headingSizeHalfPt?: number;
  lineSpacing?: number;
  paragraphAfter?: number;
  bodyAlign?: (typeof AlignmentType)[keyof typeof AlignmentType];
  paperWidth?: number;
  paperHeight?: number;
  marginSetup?: { top: number; bottom: number; left: number; right: number };
  frontMatterFormat?: (typeof NumberFormat)[keyof typeof NumberFormat];
  hideFrontMatterNumbers?: boolean;
}): ISectionOptions {
  const abstractLineSpacing = spacingToLineValue(
    layout ? layout.abstract_bibliography_spacing : 1.0
  );
  const abstractData = includeAbstract
    ? buildAutoAbstractLines(project, sortedChapters)
    : null;
  const firstLineIndent = {
    firstLine: cmToTwip(page.first_line_indent || 1.27),
  };
  const currentYear = new Date().getFullYear();
  const studentDisplay = project.student_name?.trim() || "Penulis";
  const universityDisplay = project.university_name?.trim() || "Universitas";
  const majorDisplay = project.major?.trim() || "Program Studi";
  const facultyDisplay = project.faculty?.trim() || "Fakultas";
  const researchTypeDisplay = (
    project.research_type || "Skripsi"
  ).toLowerCase();

  const frontMatterChildren: (Paragraph | TableOfContents)[] = [
    new Paragraph({
      alignment: AlignmentType.CENTER,
      spacing: { after: 240, line: lineSpacing },
      children: [
        new TextRun({
          text: "KATA PENGANTAR",
          font,
          size: headingSizeHalfPt,
          bold: true,
        }),
      ],
    }),
    new Paragraph({
      alignment: bodyAlign,
      spacing: { after: paragraphAfter, line: lineSpacing },
      indent: firstLineIndent,
      children: [
        new TextRun({
          text: `Puji syukur penulis panjatkan ke hadirat Tuhan Yang Maha Esa atas rahmat dan karunia-Nya sehingga penulis dapat menyelesaikan penyusunan ${researchTypeDisplay} yang berjudul "${project.title || "Skripsi"}" ini dengan baik.`,
          font,
          size: bodySizeHalfPt,
        }),
      ],
    }),
    new Paragraph({
      alignment: bodyAlign,
      spacing: { after: paragraphAfter, line: lineSpacing },
      indent: firstLineIndent,
      children: [
        new TextRun({
          text: `Penyusunan karya ilmiah ini merupakan salah satu syarat akademik pada Program Studi ${majorDisplay}, ${facultyDisplay}, ${universityDisplay}. Penulis mengucapkan terima kasih kepada dosen pembimbing, pihak kampus, serta seluruh pihak yang telah memberikan bimbingan, data, dan dukungan selama proses penelitian.`,
          font,
          size: bodySizeHalfPt,
        }),
      ],
    }),
    new Paragraph({
      alignment: bodyAlign,
      spacing: { after: 240, line: lineSpacing },
      indent: firstLineIndent,
      children: [
        new TextRun({
          text: `Penulis menyadari bahwa karya ini masih memiliki keterbatasan. Oleh karena itu, kritik dan saran yang membangun sangat diharapkan demi penyempurnaan penelitian di masa mendatang.`,
          font,
          size: bodySizeHalfPt,
        }),
      ],
    }),
    new Paragraph({
      alignment: AlignmentType.RIGHT,
      spacing: { after: 120, line: lineSpacing },
      children: [
        new TextRun({
          text: `${universityDisplay}, ${currentYear} — ${studentDisplay}`,
          font,
          size: bodySizeHalfPt,
        }),
      ],
    }),
  ];

  if (abstractData) {
    const englishAbstract = buildAutoEnglishAbstractLines(
      project,
      sortedChapters
    );
    frontMatterChildren.push(
      new Paragraph({
        pageBreakBefore: true,
        alignment: AlignmentType.CENTER,
        spacing: { after: 240, line: abstractLineSpacing },
        children: [
          new TextRun({
            text: "ABSTRAK",
            font,
            size: headingSizeHalfPt,
            bold: true,
          }),
        ],
      }),
      new Paragraph({
        alignment: bodyAlign,
        spacing: { after: paragraphAfter, line: abstractLineSpacing },
        children: [
          new TextRun({
            text: abstractData.body,
            font,
            size: bodySizeHalfPt,
          }),
        ],
      }),
      new Paragraph({
        alignment: AlignmentType.LEFT,
        spacing: { after: paragraphAfter, line: abstractLineSpacing },
        children: [
          new TextRun({
            text: "Kata Kunci: ",
            font,
            size: bodySizeHalfPt,
            bold: true,
          }),
          new TextRun({
            text: abstractData.keywords,
            font,
            size: bodySizeHalfPt,
          }),
        ],
      }),
      new Paragraph({
        pageBreakBefore: true,
        alignment: AlignmentType.CENTER,
        spacing: { after: 240, line: abstractLineSpacing },
        children: [
          new TextRun({
            text: "ABSTRACT",
            font,
            size: headingSizeHalfPt,
            bold: true,
            italics: true,
          }),
        ],
      }),
      new Paragraph({
        alignment: bodyAlign,
        spacing: { after: paragraphAfter, line: abstractLineSpacing },
        children: [
          new TextRun({
            text: englishAbstract.body,
            font,
            size: bodySizeHalfPt,
            italics: true,
          }),
        ],
      }),
      new Paragraph({
        alignment: AlignmentType.LEFT,
        spacing: { after: paragraphAfter, line: abstractLineSpacing },
        children: [
          new TextRun({
            text: "Keywords: ",
            font,
            size: bodySizeHalfPt,
            bold: true,
            italics: true,
          }),
          new TextRun({
            text: englishAbstract.keywords,
            font,
            size: bodySizeHalfPt,
            italics: true,
          }),
        ],
      })
    );
  }

  frontMatterChildren.push(
    new Paragraph({
      pageBreakBefore: true,
      alignment: AlignmentType.CENTER,
      spacing: { after: 240, line: lineSpacing },
      children: [
        new TextRun({
          text: "DAFTAR ISI",
          font,
          size: headingSizeHalfPt,
          bold: true,
        }),
      ],
    }),
    new TableOfContents("Daftar Isi", {
      hyperlink: true,
      headingStyleRange: "1-4",
    }),
    new Paragraph({
      pageBreakBefore: true,
      alignment: AlignmentType.CENTER,
      spacing: { after: 240, line: lineSpacing },
      children: [
        new TextRun({
          text: "DAFTAR TABEL",
          font,
          size: headingSizeHalfPt,
          bold: true,
        }),
      ],
    }),
    ...(syncedCaptions.tables.length > 0
      ? syncedCaptions.tables.map(
          (caption) =>
            new Paragraph({
              alignment: AlignmentType.LEFT,
              spacing: { after: 100, line: lineSpacing },
              children: [
                new TextRun({ text: caption, font, size: bodySizeHalfPt }),
              ],
            })
        )
      : [
          new Paragraph({
            alignment: AlignmentType.LEFT,
            spacing: { after: 120, line: lineSpacing },
            children: [
              new TextRun({
                text: "Belum ada tabel pada naskah. Perbarui daftar di Word dengan F9 bila perlu.",
                font,
                size: bodySizeHalfPt,
                italics: true,
              }),
            ],
          }),
        ]),
    new Paragraph({
      pageBreakBefore: true,
      alignment: AlignmentType.CENTER,
      spacing: { after: 240, line: lineSpacing },
      children: [
        new TextRun({
          text: "DAFTAR GAMBAR",
          font,
          size: headingSizeHalfPt,
          bold: true,
        }),
      ],
    }),
    ...(syncedCaptions.figures.length > 0
      ? syncedCaptions.figures.map(
          (caption) =>
            new Paragraph({
              alignment: AlignmentType.LEFT,
              spacing: { after: 100, line: lineSpacing },
              children: [
                new TextRun({ text: caption, font, size: bodySizeHalfPt }),
              ],
            })
        )
      : [
          new Paragraph({
            alignment: AlignmentType.LEFT,
            spacing: { after: 120, line: lineSpacing },
            children: [
              new TextRun({
                text: "Belum ada gambar pada naskah. Perbarui daftar di Word dengan F9 bila perlu.",
                font,
                size: bodySizeHalfPt,
                italics: true,
              }),
            ],
          }),
        ])
  );

  // Front matter: format mengikuti layout_preferences (di atas)
  const frontMatterSection: ISectionOptions = {
    properties: {
      type: SectionType.NEXT_PAGE,
      page: {
        size: { width: paperWidth, height: paperHeight },
        margin: marginSetup,
        pageNumbers: {
          start: 1,
          formatType: frontMatterFormat,
        },
      },
    },
    footers: {
      default: new Footer({
        children: hideFrontMatterNumbers
          ? []
          : [
              new Paragraph({
                alignment: AlignmentType.CENTER,
                children: [
                  new TextRun({
                    font,
                    size: bodySizeHalfPt,
                    children: [PageNumber.CURRENT],
                  }),
                ],
              }),
            ],
      }),
    },
    children: frontMatterChildren,
  };
  return frontMatterSection;
}

export async function buildCoverSection({
  project,
  font = "Times New Roman",
  bodySizeHalfPt = 24,
  coverTitleSizeHalfPt = 28,
  lineSpacing = 360,
  paperWidth = 11906,
  paperHeight = 16838,
  marginSetup = { top: 1701, bottom: 1701, left: 2268, right: 1701 },
  fetchLogo = fetchLogoBuffer,
}: {
  project: Project;
  font?: string;
  bodySizeHalfPt?: number;
  coverTitleSizeHalfPt?: number;
  lineSpacing?: number;
  paperWidth?: number;
  paperHeight?: number;
  marginSetup?: { top: number; bottom: number; left: number; right: number };
  fetchLogo?: LogoFetcher;
}): Promise<ISectionOptions> {
  const titleText = (project.title ?? "SKRIPSI").toUpperCase();
  const researchTypeText = (project.research_type ?? "SKRIPSI").toUpperCase();
  const studentNameText = (project.student_name ?? "").toUpperCase();
  const studentNimText = project.student_nim ?? "";
  const majorText = (project.major ?? "").toUpperCase();
  const facultyText = (project.faculty ?? "").toUpperCase();
  const universityText = (project.university_name ?? "").toUpperCase();

  const coverChildren: Paragraph[] = [
    new Paragraph({
      alignment: AlignmentType.CENTER,
      spacing: { after: 240, line: lineSpacing },
      children: [
        new TextRun({
          text: titleText,
          font,
          size: coverTitleSizeHalfPt,
          bold: true,
        }),
      ],
    }),
    new Paragraph({
      alignment: AlignmentType.CENTER,
      spacing: { before: 240, after: 480, line: lineSpacing },
      children: [
        new TextRun({
          text: researchTypeText,
          font,
          size: bodySizeHalfPt,
          bold: true,
        }),
      ],
    }),
  ];

  const logo = await fetchLogo(project.logo_url);
  if (logo) {
    coverChildren.push(
      new Paragraph({
        alignment: AlignmentType.CENTER,
        spacing: { before: 120, after: 360 },
        children: [
          new ImageRun({
            data: logo.data,
            type: logo.type,
            transformation: { width: 110, height: 110 },
          }),
        ],
      })
    );
  }

  coverChildren.push(
    new Paragraph({
      alignment: AlignmentType.CENTER,
      spacing: { before: 240, after: 80, line: lineSpacing },
      children: [new TextRun({ text: "Oleh:", font, size: bodySizeHalfPt })],
    }),
    new Paragraph({
      alignment: AlignmentType.CENTER,
      spacing: { after: 60, line: lineSpacing },
      children: [
        new TextRun({
          text: studentNameText,
          font,
          size: bodySizeHalfPt,
          bold: true,
        }),
      ],
    }),
    new Paragraph({
      alignment: AlignmentType.CENTER,
      spacing: { after: 480, line: lineSpacing },
      children: [
        new TextRun({
          text: `NPM/NIM: ${studentNimText}`,
          font,
          size: bodySizeHalfPt,
          bold: true,
        }),
      ],
    }),
    new Paragraph({
      alignment: AlignmentType.CENTER,
      spacing: { before: 360, after: 60, line: lineSpacing },
      children: [
        new TextRun({
          text: `PROGRAM STUDI ${majorText}`,
          font,
          size: bodySizeHalfPt,
          bold: true,
        }),
      ],
    }),
    new Paragraph({
      alignment: AlignmentType.CENTER,
      spacing: { after: 60, line: lineSpacing },
      children: [
        new TextRun({
          text: `FAKULTAS ${facultyText}`,
          font,
          size: bodySizeHalfPt,
          bold: true,
        }),
      ],
    }),
    new Paragraph({
      alignment: AlignmentType.CENTER,
      spacing: { after: 60, line: lineSpacing },
      children: [
        new TextRun({
          text: universityText,
          font,
          size: bodySizeHalfPt,
          bold: true,
        }),
      ],
    }),
    ...(typeof (
      project.layout_preferences as Record<string, unknown> | undefined
    )?.campus_city === "string" &&
    String(
      (project.layout_preferences as Record<string, unknown>).campus_city
    ).trim()
      ? [
          new Paragraph({
            alignment: AlignmentType.CENTER,
            spacing: { after: 60, line: lineSpacing },
            children: [
              new TextRun({
                text: String(
                  (project.layout_preferences as Record<string, unknown>)
                    .campus_city
                )
                  .trim()
                  .toUpperCase(),
                font,
                size: bodySizeHalfPt,
                bold: true,
              }),
            ],
          }),
        ]
      : []),
    new Paragraph({
      alignment: AlignmentType.CENTER,
      spacing: { after: 120, line: lineSpacing },
      children: [
        new TextRun({
          text: String(new Date().getFullYear()),
          font,
          size: bodySizeHalfPt,
          bold: true,
        }),
      ],
    })
  );

  return {
    properties: {
      titlePage: true,
      page: {
        size: { width: paperWidth, height: paperHeight },
        margin: marginSetup,
      },
    },
    children: coverChildren,
  };
}

export function buildBibliographyParagraphs({
  references,
  font = "Times New Roman",
  bodySizeHalfPt = 24,
  headingSizeHalfPt = 28,
  lineSpacing = 360,
}: {
  references: DocxReferenceItem[];
  font?: string;
  bodySizeHalfPt?: number;
  headingSizeHalfPt?: number;
  lineSpacing?: number;
}): Paragraph[] {
  const refs = references.filter(
    (r) => r && (r.title || (r.authors && r.authors.length > 0))
  );
  if (refs.length === 0) return [];

  const sortedRefs = [...refs].sort((a, b) => {
    const keyA = (a.authors?.[0] || a.title || "").toLowerCase();
    const keyB = (b.authors?.[0] || b.title || "").toLowerCase();
    return keyA.localeCompare(keyB, "id");
  });

  return [
    new Paragraph({
      heading: HeadingLevel.HEADING_1,
      alignment: AlignmentType.CENTER,
      spacing: { after: 240, line: lineSpacing },
      children: [
        new TextRun({
          text: "DAFTAR PUSTAKA",
          font,
          size: headingSizeHalfPt,
          bold: true,
          color: "000000",
        }),
      ],
    }),
    ...sortedRefs.map((ref) => {
      const authors = ref.authors?.length ? ref.authors.join(", ") : "Anonim";
      const year = ref.year ? `(${ref.year}).` : "(n.d.).";
      const title = ref.title ? ` ${ref.title}.` : "";
      const journal = ref.journal ? ` ${ref.journal}.` : "";
      // Skip virtual:// URLs (placeholder for sources without real URL)
      const isVirtual = ref.url?.startsWith("virtual://") ?? false;
      const link = isVirtual
        ? ""
        : ref.doi
          ? ` https://doi.org/${ref.doi}`
          : ref.url
            ? ` ${ref.url}`
            : "";
      return new Paragraph({
        alignment: AlignmentType.JUSTIFIED,
        indent: { left: cmToTwip(1.25), hanging: cmToTwip(1.25) },
        spacing: { after: 120, line: lineSpacing },
        children: [
          new TextRun({
            text: `${authors} ${year}${title}${journal}${link}`,
            font,
            size: bodySizeHalfPt,
          }),
        ],
      });
    }),
  ];
}

function downloadBlob(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export async function exportProjectToDocx(
  project: Project,
  chaptersArg?: Chapter[] | null,
  guidelineArg?: WritingGuideline | null,
  referencesArg?: DocxReferenceItem[] | null,
  options?: BuildDocxOptions
): Promise<Blob> {
  const doc = await buildDocxDocument(
    project,
    chaptersArg,
    guidelineArg,
    referencesArg,
    options
  );
  const blob = await Packer.toBlob(doc);
  const safeName = (project.title ?? "skripsi-studio")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");
  downloadBlob(blob, `${safeName || "skripsi-studio"}.docx`);
  return blob;
}

export default exportProjectToDocx;
