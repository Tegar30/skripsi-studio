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

export interface TypographyConfig {
  font_family?: string
  fontFamily?: string
  body_size?: number
  bodySize?: number
  heading_size?: number
  headingSize?: number
  line_spacing?: number
  lineSpacing?: number
  paragraph_spacing?: number
  paragraphSpacing?: number
  bold_headings?: boolean
  boldHeadings?: boolean
  italic_foreign?: boolean
  italicForeign?: boolean
}

export interface PageSetupConfig {
  paper_size?: string
  paperSize?: string
  margin_top?: number
  marginTop?: number
  margin_bottom?: number
  marginBottom?: number
  margin_left?: number
  marginLeft?: number
  margin_right?: number
  marginRight?: number
  first_line_indent?: number
  firstLineIndent?: number
}

export interface WritingGuidelineConfig {
  campus_name?: string
  campusName?: string
  typography?: TypographyConfig | null
  page_setup?: PageSetupConfig | null
  pageSetup?: PageSetupConfig | null
}

export interface ExportChapterItem {
  chapter_number?: number
  chapterNumber?: number
  title?: string | null
  content?: string | null
}

export interface ExportProjectInput {
  title?: string | null
  research_type?: string | null
  researchType?: string | null
  student_name?: string | null
  studentName?: string | null
  student_nim?: string | null
  studentNim?: string | null
  university_name?: string | null
  universityName?: string | null
  major?: string | null
  faculty?: string | null
  logo_url?: string | null
  logoUrl?: string | null
  guideline?: WritingGuidelineConfig | null
  chapters?: ExportChapterItem[] | null
}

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
  const map: Record<number, string> = {
    1: "I",
    2: "II",
    3: "III",
    4: "IV",
    5: "V",
  }
  return map[num] || String(num)
}

export async function exportProjectToDocx(
  project: ExportProjectInput,
  chaptersArg?: ExportChapterItem[] | null,
  guidelineArg?: WritingGuidelineConfig | null
): Promise<Blob> {
  const activeGuideline = guidelineArg ?? project.guideline ?? {}
  const typo = activeGuideline.typography ?? {}
  const page = activeGuideline.page_setup ?? activeGuideline.pageSetup ?? {}

  const font = typo.font_family ?? typo.fontFamily ?? "Times New Roman"
  const bodySizeHalfPt = ptToHalfPt(typo.body_size ?? typo.bodySize ?? 12)
  const headingSizeHalfPt = ptToHalfPt(
    typo.heading_size ?? typo.headingSize ?? 14
  )
  const lineSpacing = spacingToLineValue(
    typo.line_spacing ?? typo.lineSpacing ?? 1.5
  )
  const paragraphAfter =
    ptToHalfPt(typo.paragraph_spacing ?? typo.paragraphSpacing ?? 6) * 10
  const boldHeading = typo.bold_headings ?? typo.boldHeadings ?? true

  const paperSize = page.paper_size ?? page.paperSize ?? "A4"
  const isLetter = paperSize === "Letter"
  const paperWidth = isLetter ? 12240 : 11906
  const paperHeight = isLetter ? 15840 : 16838

  const marginSetup = {
    top: cmToTwip(page.margin_top ?? page.marginTop ?? 4),
    bottom: cmToTwip(page.margin_bottom ?? page.marginBottom ?? 3),
    left: cmToTwip(page.margin_left ?? page.marginLeft ?? 4),
    right: cmToTwip(page.margin_right ?? page.marginRight ?? 3),
  }
  const firstLineTwip = cmToTwip(
    page.first_line_indent ?? page.firstLineIndent ?? 1.27
  )

  const titleText = (project.title || "JUDUL SKRIPSI").toUpperCase()
  const researchTypeText = (
    project.research_type ??
    project.researchType ??
    "SKRIPSI"
  ).toUpperCase()
  const studentNameText = (
    project.student_name ??
    project.studentName ??
    "NAMA MAHASISWA"
  ).toUpperCase()
  const studentNimText =
    project.student_nim ?? project.studentNim ?? "000000000"
  const majorText = (project.major || "PROGRAM STUDI").toUpperCase()
  const facultyText = (project.faculty || "FAKULTAS").toUpperCase()
  const universityText = (
    project.university_name ??
    project.universityName ??
    "UNIVERSITAS"
  ).toUpperCase()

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

  const logo = await fetchLogoBuffer(project.logo_url ?? project.logoUrl)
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
        new TextRun({
          text: "Oleh:",
          font,
          size: bodySizeHalfPt,
        }),
      ],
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

  const frontMatterSection: ISectionOptions = {
    properties: {
      type: SectionType.NEXT_PAGE,
      page: {
        size: { width: paperWidth, height: paperHeight },
        margin: marginSetup,
        pageNumbers: {
          start: 1,
          formatType: NumberFormat.LOWER_ROMAN,
        },
      },
    },
    footers: {
      default: new Footer({
        children: [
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
    children: [
      new Paragraph({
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
          new TextRun({
            text: "DAFTAR GAMBAR",
            font,
            size: headingSizeHalfPt,
            bold: true,
          }),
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
  const sortedChapters = [...rawChapters].sort(
    (a, b) =>
      (a.chapter_number ?? a.chapterNumber ?? 0) -
      (b.chapter_number ?? b.chapterNumber ?? 0)
  )

  const chapterSections: ISectionOptions[] = sortedChapters.map(
    (chapter, index) => {
      const chNum = chapter.chapter_number ?? chapter.chapterNumber ?? index + 1
      const roman = toRomanNumeral(chNum)
      const chTitle = (chapter.title || `BAB ${roman}`).toUpperCase()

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
        chapter.content || "",
        font,
        bodySizeHalfPt,
        lineSpacing,
        paragraphAfter,
        firstLineTwip,
        boldHeading
      )

      return {
        properties: {
          type: SectionType.NEXT_PAGE,
          titlePage: true,
          page: {
            size: { width: paperWidth, height: paperHeight },
            margin: marginSetup,
            pageNumbers: {
              start: index === 0 ? 1 : undefined,
              formatType: NumberFormat.DECIMAL,
            },
          },
        },
        headers: {
          first: new Header({ children: [] }),
          default: new Header({
            children: [
              new Paragraph({
                alignment: AlignmentType.RIGHT,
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
        footers: {
          first: new Footer({
            children: [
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
          default: new Footer({ children: [] }),
        },
        children: [headerParagraph, ...bodyParagraphs],
      }
    }
  )

  const doc = new Document({
    features: {
      updateFields: true,
    },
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

export const exportDocx = exportProjectToDocx
export const generateDocx = exportProjectToDocx
export default exportProjectToDocx
