import {
  AlignmentType,
  Document,
  Footer,
  Header,
  HeadingLevel,
  ImageRun,
  NumberFormat,
  Packer,
  PageNumber,
  Paragraph,
  SectionType,
  Table,
  TableCell,
  TableRow,
  TableOfContents,
  TextRun,
  WidthType,
  type ISectionOptions,
} from "docx"
import { saveAs } from "file-saver"
import type { Project, Chapter, WritingGuideline } from "./types"
import { DEFAULT_GUIDELINE, mergeGuideline } from "./format-guidelines"
import { parseLayoutPreferences } from "./preferences"
import { normalizeChapterTitle } from "./project-store"

type DocxAlign = (typeof AlignmentType)[keyof typeof AlignmentType]

const CM_TO_TWIP = 567

function cmToTwip(cm: number): number {
  return Math.round(cm * CM_TO_TWIP)
}

function ptToHalfPt(pt: number): number {
  return Math.round(pt * 2)
}

function spacingToLineValue(spacing: number): number {
  return Math.round(spacing * 240)
}

async function fetchLogoBuffer(
  url?: string | null
): Promise<{ data: ArrayBuffer; type: "png" | "jpg" } | null> {
  if (!url) return null
  try {
    const response = await fetch(url)
    if (!response.ok) return null
    const contentType = response.headers.get("content-type") || ""
    const lowerUrl = url.toLowerCase()
    const type: "png" | "jpg" =
      contentType.includes("jpeg") ||
      contentType.includes("jpg") ||
      lowerUrl.endsWith(".jpg") ||
      lowerUrl.endsWith(".jpeg")
        ? "jpg"
        : "png"
    const data = await response.arrayBuffer()
    return { data, type }
  } catch {
    return null
  }
}

function parseInlineRuns(
  text: string,
  font: string,
  sizeHalfPt: number,
  baseBold = false
): TextRun[] {
  const tokens = text.split(/(\*\*[^*]+\*\*|\*[^*]+\*|__[^_]+__)/g).filter(Boolean)
  return tokens.map((token) => {
    if (token.startsWith("**") && token.endsWith("**")) {
      return new TextRun({
        text: token.slice(2, -2),
        font,
        size: sizeHalfPt,
        bold: true,
      })
    }
    if (token.startsWith("__") && token.endsWith("__")) {
      return new TextRun({
        text: token.slice(2, -2),
        font,
        size: sizeHalfPt,
        bold: baseBold,
        underline: {},
      })
    }
    if (token.startsWith("*") && token.endsWith("*")) {
      return new TextRun({
        text: token.slice(1, -1),
        font,
        size: sizeHalfPt,
        bold: baseBold,
        italics: true,
      })
    }
    return new TextRun({
      text: token,
      font,
      size: sizeHalfPt,
      bold: baseBold,
    })
  })
}

const ALIGN_PREFIX = /^\[AL:(left|center|right|justify)\]\s?/
const TABLE_LINE = /^\|.*\|$/
const LIST_LINE = /^(A\.|a\.|\d+\.|[•-])\s+/
const CAPTION_LINE = /^(Tabel|Gambar)\s+[IVX0-9]+[.\-]?[0-9]*/i

function alignOf(align: string | undefined, fallback: DocxAlign): DocxAlign {
  if (align === "center") return AlignmentType.CENTER
  if (align === "right") return AlignmentType.RIGHT
  if (align === "left") return AlignmentType.LEFT
  if (align === "justify") return AlignmentType.JUSTIFIED
  return fallback
}

function splitTableCell(line: string): string[] {
  return line.trim().replace(/^\|/, "").replace(/\|$/, "").split("|").map((cell) => cell.trim())
}

function buildTable(rows: string[][], font: string, sizeHalfPt: number): Table {
  const width = Math.max(...rows.map((row) => row.length))
  return new Table({
    width: { size: 100, type: WidthType.PERCENTAGE },
    rows: rows.map(
      (row) =>
        new TableRow({
          children: Array.from({ length: width }, (_, index) => {
            const cell = row[index] ?? ""
            return new TableCell({
              children: [
                new Paragraph({
                  alignment: AlignmentType.LEFT,
                  children: parseInlineRuns(cell, font, sizeHalfPt),
                }),
              ],
            })
          }),
        })
    ),
  })
}

function buildChapterParagraphs(
  content: string,
  font: string,
  bodySizeHalfPt: number,
  lineSpacing: number,
  paragraphAfter: number,
  firstLineTwip: number,
  boldHeading: boolean,
  bodyAlign: DocxAlign,
  tableSizeHalfPt: number
): (Paragraph | Table)[] {
  const lines = content.split(/\r?\n/)
  const paragraphs: (Paragraph | Table)[] = []
  const listIndentTwip = cmToTwip(1.25)

  for (let i = 0; i < lines.length; i += 1) {
    const rawLine = lines[i]
    const line = rawLine.trim()
    if (!line) continue

    if (TABLE_LINE.test(line)) {
      const rows: string[][] = []
      while (i < lines.length && TABLE_LINE.test(lines[i].trim())) {
        const row = lines[i].trim()
        if (!/^\|?[\s:|-]+\|?$/.test(row) || !row.includes("-")) rows.push(splitTableCell(row))
        i += 1
      }
      i -= 1
      if (rows.length) paragraphs.push(buildTable(rows, font, tableSizeHalfPt))
      continue
    }

    const alignMatch = line.match(ALIGN_PREFIX)
    const bodyAlignForLine = alignOf(alignMatch?.[1], bodyAlign)
    const text = alignMatch ? line.replace(ALIGN_PREFIX, "") : line

    if (text.startsWith("#### ")) {
      paragraphs.push(
        new Paragraph({
          heading: HeadingLevel.HEADING_4,
          spacing: { before: 160, after: 80, line: lineSpacing },
          children: [
            new TextRun({
              text: text.slice(5).trim(),
              font,
              size: bodySizeHalfPt,
              bold: boldHeading,
            }),
          ],
        })
      )
      continue
    }

    if (text.startsWith("### ")) {
      paragraphs.push(
        new Paragraph({
          heading: HeadingLevel.HEADING_3,
          spacing: { before: 200, after: 100, line: lineSpacing },
          children: [
            new TextRun({
              text: text.slice(4).trim(),
              font,
              size: bodySizeHalfPt,
              bold: boldHeading,
            }),
          ],
        })
      )
      continue
    }

    if (text.startsWith("## ")) {
      paragraphs.push(
        new Paragraph({
          heading: HeadingLevel.HEADING_2,
          spacing: { before: 240, after: 120, line: lineSpacing },
          children: [
            new TextRun({
              text: text.slice(3).trim(),
              font,
              size: bodySizeHalfPt,
              bold: boldHeading,
            }),
          ],
        })
      )
      continue
    }

    if (CAPTION_LINE.test(text)) {
      paragraphs.push(
        new Paragraph({
          alignment: AlignmentType.CENTER,
          spacing: { before: 160, after: 120, line: lineSpacing },
          children: [
            new TextRun({
              text,
              font,
              size: bodySizeHalfPt,
              bold: true,
            }),
          ],
        })
      )
      continue
    }

    const isListLine = LIST_LINE.test(text)
    paragraphs.push(
      new Paragraph({
        alignment: bodyAlignForLine,
        indent: isListLine ? { left: listIndentTwip } : { firstLine: firstLineTwip },
        spacing: { after: paragraphAfter, line: lineSpacing },
        children: parseInlineRuns(text, font, bodySizeHalfPt),
      })
    )
  }

  return paragraphs
}

function toRomanNumeral(num: number): string {
  const map: Record<number, string> = { 1: "I", 2: "II", 3: "III", 4: "IV", 5: "V", 6: "VI", 7: "VII", 8: "VIII", 9: "IX", 10: "X" }
  return map[num] || String(num)
}

export async function exportProjectToDocx(
  project: Project,
  chaptersArg?: Chapter[] | null,
  guidelineArg?: WritingGuideline | null
): Promise<Blob> {
  const activeGuideline = mergeGuideline(
    DEFAULT_GUIDELINE,
    guidelineArg ?? project.guideline ?? {}
  )
  const typo = activeGuideline.typography
  const page = activeGuideline.page_setup
  const numbering = activeGuideline.numbering_rules

  // project.layout_preferences diutamakan; cadangan ref_settings.editor; lalu guideline.
  const layoutSource = project.layout_preferences ?? project.ref_settings?.editor ?? null
  const layout = layoutSource ? parseLayoutPreferences(layoutSource) : null
  const bodyAlign = alignOf(layout ? layout.text_align : typo.text_align, AlignmentType.JUSTIFIED)

  const font = layout ? layout.font_body : typo.font_family
  const bodySizeHalfPt = ptToHalfPt(layout ? layout.size_body : typo.body_size)
  const headingSizeHalfPt = ptToHalfPt(layout ? layout.size_chapter_title : typo.heading_size)
  const lineSpacing = spacingToLineValue(layout ? layout.line_spacing : typo.line_spacing)
  const paragraphAfter = ptToHalfPt(layout ? layout.space_after_paragraph : typo.paragraph_spacing) * 10
  const boldHeading = layout ? true : typo.bold_headings
  const tableSizeHalfPt = layout ? ptToHalfPt(layout.size_table) : bodySizeHalfPt

  const paperName = layout ? layout.paper_size : page.paper_size
  const isLetter = paperName === "Letter"
  const paperWidth = isLetter ? 12240 : 11906
  const paperHeight = isLetter ? 15840 : 16838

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
      }
  const firstLineTwip = cmToTwip(layout ? layout.first_line_indent : page.first_line_indent)

  // Format nomor halaman mengikuti layout_preferences bila ada.
  const frontMatterFormat = layout
    ? layout.front_matter_page_start === "lower_roman"
      ? NumberFormat.LOWER_ROMAN
      : NumberFormat.DECIMAL
    : numbering.front_matter_format === "lower_roman"
      ? NumberFormat.LOWER_ROMAN
      : NumberFormat.DECIMAL
  const bodyFormat = layout
    ? layout.body_page_start === "continuous_decimal"
      ? NumberFormat.DECIMAL
      : NumberFormat.LOWER_ROMAN
    : numbering.body_format === "decimal"
      ? NumberFormat.DECIMAL
      : NumberFormat.LOWER_ROMAN

  const titleText = project.title.toUpperCase()
  const researchTypeText = project.research_type.toUpperCase()
  const studentNameText = project.student_name.toUpperCase()
  const studentNimText = project.student_nim
  const majorText = project.major.toUpperCase()
  const facultyText = project.faculty.toUpperCase()
  const universityText = project.university_name.toUpperCase()

  const coverChildren: Paragraph[] = [
    new Paragraph({
      alignment: AlignmentType.CENTER,
      spacing: { after: 240, line: lineSpacing },
      children: [
        new TextRun({
          text: titleText,
          font,
          size: headingSizeHalfPt,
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
  ]

  const logo = await fetchLogoBuffer(project.logo_url)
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
    )
  }

  coverChildren.push(
    new Paragraph({
      alignment: AlignmentType.CENTER,
      spacing: { before: 240, after: 80, line: lineSpacing },
      children: [
        new TextRun({ text: "Oleh:", font, size: bodySizeHalfPt }),
      ],
    }),
    new Paragraph({
      alignment: AlignmentType.CENTER,
      spacing: { after: 60, line: lineSpacing },
      children: [
        new TextRun({ text: studentNameText, font, size: bodySizeHalfPt, bold: true }),
      ],
    }),
    new Paragraph({
      alignment: AlignmentType.CENTER,
      spacing: { after: 480, line: lineSpacing },
      children: [
        new TextRun({ text: `NPM/NIM: ${studentNimText}`, font, size: bodySizeHalfPt, bold: true }),
      ],
    }),
    new Paragraph({
      alignment: AlignmentType.CENTER,
      spacing: { before: 360, after: 60, line: lineSpacing },
      children: [
        new TextRun({ text: `PROGRAM STUDI ${majorText}`, font, size: bodySizeHalfPt, bold: true }),
      ],
    }),
    new Paragraph({
      alignment: AlignmentType.CENTER,
      spacing: { after: 60, line: lineSpacing },
      children: [
        new TextRun({ text: `FAKULTAS ${facultyText}`, font, size: bodySizeHalfPt, bold: true }),
      ],
    }),
    new Paragraph({
      alignment: AlignmentType.CENTER,
      spacing: { after: 60, line: lineSpacing },
      children: [
        new TextRun({ text: universityText, font, size: bodySizeHalfPt, bold: true }),
      ],
    }),
    new Paragraph({
      alignment: AlignmentType.CENTER,
      spacing: { after: 120, line: lineSpacing },
      children: [
        new TextRun({ text: String(new Date().getFullYear()), font, size: bodySizeHalfPt, bold: true }),
      ],
    })
  )

  const coverSection: ISectionOptions = {
    properties: {
      titlePage: true,
      page: {
        size: { width: paperWidth, height: paperHeight },
        margin: marginSetup,
      },
    },
    children: coverChildren,
  }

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
        children: [
          new Paragraph({
            alignment: AlignmentType.CENTER,
            children: [
              new TextRun({ font, size: bodySizeHalfPt, children: [PageNumber.CURRENT] }),
            ],
          }),
        ],
      }),
    },
    children: [
      new Paragraph({
        alignment: AlignmentType.CENTER,
        spacing: { after: 240, line: lineSpacing },
        children: [
          new TextRun({ text: "DAFTAR ISI", font, size: headingSizeHalfPt, bold: true }),
        ],
      }),
      new TableOfContents("Daftar Isi", { hyperlink: true, headingStyleRange: "1-4" }),
      new Paragraph({
        pageBreakBefore: true,
        alignment: AlignmentType.CENTER,
        spacing: { after: 240, line: lineSpacing },
        children: [
          new TextRun({ text: "DAFTAR TABEL", font, size: headingSizeHalfPt, bold: true }),
        ],
      }),
      new Paragraph({
        alignment: AlignmentType.LEFT,
        spacing: { after: 120, line: lineSpacing },
        children: [
          new TextRun({
            text: "Perbarui daftar tabel di Microsoft Word dengan menekan tombol F9.",
            font,
            size: bodySizeHalfPt,
            italics: true,
          }),
        ],
      }),
      new Paragraph({
        pageBreakBefore: true,
        alignment: AlignmentType.CENTER,
        spacing: { after: 240, line: lineSpacing },
        children: [
          new TextRun({ text: "DAFTAR GAMBAR", font, size: headingSizeHalfPt, bold: true }),
        ],
      }),
      new Paragraph({
        alignment: AlignmentType.LEFT,
        spacing: { after: 120, line: lineSpacing },
        children: [
          new TextRun({
            text: "Perbarui daftar gambar di Microsoft Word dengan menekan tombol F9.",
            font,
            size: bodySizeHalfPt,
            italics: true,
          }),
        ],
      }),
    ],
  }

  const rawChapters = chaptersArg ?? project.chapters ?? []
  const sortedChapters = [...rawChapters].sort((a, b) => a.chapter_number - b.chapter_number)

  // Body: format mengikuti layout_preferences (di atas)
  const chapterSections: ISectionOptions[] = sortedChapters.map((chapter, index) => {
    const roman = toRomanNumeral(chapter.chapter_number)
    const chTitle = normalizeChapterTitle(chapter.title).toUpperCase()

    const headerParagraph = new Paragraph({
      heading: HeadingLevel.HEADING_1,
      alignment: AlignmentType.CENTER,
      spacing: { after: 240, line: lineSpacing },
      children: [
        new TextRun({
          text: `BAB ${roman}`,
          font,
          size: headingSizeHalfPt,
          bold: boldHeading,
        }),
        new TextRun({
          text: chTitle,
          font,
          size: headingSizeHalfPt,
          bold: boldHeading,
          break: 1,
        }),
      ],
    })

    const bodyParagraphs = buildChapterParagraphs(
      chapter.content,
      font,
      bodySizeHalfPt,
      lineSpacing,
      paragraphAfter,
      firstLineTwip,
      boldHeading,
      bodyAlign,
      tableSizeHalfPt
    )

    // First page of chapter: bottom center footer, no header
    const firstFooter = new Footer({
      children: [
        new Paragraph({
          alignment: AlignmentType.CENTER,
          children: [
            new TextRun({ font, size: bodySizeHalfPt, children: [PageNumber.CURRENT] }),
          ],
        }),
      ],
    })

    // Subsequent pages: top right header, no footer
    const defaultHeader = new Header({
      children: [
        new Paragraph({
          alignment: AlignmentType.RIGHT,
          children: [
            new TextRun({ font, size: bodySizeHalfPt, children: [PageNumber.CURRENT] }),
          ],
        }),
      ],
    })

    return {
      properties: {
        type: SectionType.NEXT_PAGE,
        titlePage: true,
        page: {
          size: { width: paperWidth, height: paperHeight },
          margin: marginSetup,
          pageNumbers: {
            start: index === 0 ? 1 : undefined,
            formatType: bodyFormat,
          },
        },
      },
      headers: {
        first: new Header({ children: [] }),
        default: defaultHeader,
      },
      footers: {
        first: firstFooter,
        default: new Footer({ children: [] }),
      },
      children: [headerParagraph, ...bodyParagraphs],
    }
  })

  const doc = new Document({
    features: { updateFields: true },
    sections: [coverSection, frontMatterSection, ...chapterSections],
  })

  const blob = await Packer.toBlob(doc)
  const safeName = titleText
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "")
  saveAs(blob, `${safeName || "skripsi-studio"}.docx`)
  return blob
}

export default exportProjectToDocx
