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
  TableOfContents,
  TextRun,
  type ISectionOptions,
} from "docx"
import { saveAs } from "file-saver"
import type { Project, Chapter, WritingGuideline } from "./types"
import { DEFAULT_GUIDELINE, mergeGuideline } from "./format-guidelines"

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
  const tokens = text.split(/(\*\*[^*]+\*\*|\*[^*]+\*)/g).filter(Boolean)
  return tokens.map((token) => {
    if (token.startsWith("**") && token.endsWith("**")) {
      return new TextRun({
        text: token.slice(2, -2),
        font,
        size: sizeHalfPt,
        bold: true,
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

function buildChapterParagraphs(
  content: string,
  font: string,
  bodySizeHalfPt: number,
  lineSpacing: number,
  paragraphAfter: number,
  firstLineTwip: number,
  boldHeading: boolean
): Paragraph[] {
  const lines = content.split(/\r?\n/)
  const paragraphs: Paragraph[] = []

  for (const rawLine of lines) {
    const line = rawLine.trim()
    if (!line) continue

    if (line.startsWith("#### ")) {
      paragraphs.push(
        new Paragraph({
          heading: HeadingLevel.HEADING_4,
          spacing: { before: 160, after: 80, line: lineSpacing },
          children: [
            new TextRun({
              text: line.slice(5).trim(),
              font,
              size: bodySizeHalfPt,
              bold: boldHeading,
            }),
          ],
        })
      )
      continue
    }

    if (line.startsWith("### ")) {
      paragraphs.push(
        new Paragraph({
          heading: HeadingLevel.HEADING_3,
          spacing: { before: 200, after: 100, line: lineSpacing },
          children: [
            new TextRun({
              text: line.slice(4).trim(),
              font,
              size: bodySizeHalfPt,
              bold: boldHeading,
            }),
          ],
        })
      )
      continue
    }

    if (line.startsWith("## ")) {
      paragraphs.push(
        new Paragraph({
          heading: HeadingLevel.HEADING_2,
          spacing: { before: 240, after: 120, line: lineSpacing },
          children: [
            new TextRun({
              text: line.slice(3).trim(),
              font,
              size: bodySizeHalfPt,
              bold: boldHeading,
            }),
          ],
        })
      )
      continue
    }

    if (/^(Tabel|Gambar)\s+\d+\.\d+/i.test(line)) {
      paragraphs.push(
        new Paragraph({
          alignment: AlignmentType.CENTER,
          spacing: { before: 160, after: 120, line: lineSpacing },
          children: [
            new TextRun({
              text: line,
              font,
              size: bodySizeHalfPt,
              bold: true,
            }),
          ],
        })
      )
      continue
    }

    paragraphs.push(
      new Paragraph({
        alignment: AlignmentType.JUSTIFIED,
        indent: { firstLine: firstLineTwip },
        spacing: { after: paragraphAfter, line: lineSpacing },
        children: parseInlineRuns(line, font, bodySizeHalfPt),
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

  const font = typo.font_family
  const bodySizeHalfPt = ptToHalfPt(typo.body_size)
  const headingSizeHalfPt = ptToHalfPt(typo.heading_size)
  const lineSpacing = spacingToLineValue(typo.line_spacing)
  const paragraphAfter = ptToHalfPt(typo.paragraph_spacing) * 10
  const boldHeading = typo.bold_headings

  const isLetter = page.paper_size === "Letter"
  const paperWidth = isLetter ? 12240 : 11906
  const paperHeight = isLetter ? 15840 : 16838

  const marginSetup = {
    top: cmToTwip(page.margin_top),
    bottom: cmToTwip(page.margin_bottom),
    left: cmToTwip(page.margin_left),
    right: cmToTwip(page.margin_right),
  }
  const firstLineTwip = cmToTwip(page.first_line_indent)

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

  // Front matter: lower roman, bottom center
  const frontMatterFormat = numbering.front_matter_format === "lower_roman"
    ? NumberFormat.LOWER_ROMAN
    : NumberFormat.DECIMAL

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

  // Body: decimal, first page bottom center, rest top right
  const bodyFormat = numbering.body_format === "decimal"
    ? NumberFormat.DECIMAL
    : NumberFormat.LOWER_ROMAN

  const chapterSections: ISectionOptions[] = sortedChapters.map((chapter, index) => {
    const roman = toRomanNumeral(chapter.chapter_number)
    const chTitle = chapter.title.toUpperCase()

    const headerParagraph = new Paragraph({
      heading: HeadingLevel.HEADING_1,
      alignment: AlignmentType.CENTER,
      spacing: { after: 240, line: lineSpacing },
      children: [
        new TextRun({
          text: `BAB ${roman} ${chTitle}`,
          font,
          size: headingSizeHalfPt,
          bold: boldHeading,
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
      boldHeading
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
