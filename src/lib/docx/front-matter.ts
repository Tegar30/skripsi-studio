import {
  AlignmentType,
  Footer,
  HeadingLevel,
  ImageRun,
  NumberFormat,
  PageNumber,
  Paragraph,
  SectionType,
  TableOfContents,
  TextRun,
  type ISectionOptions,
} from "docx";
import type { Chapter, Project } from "../types";
import { CAPTION_LINE } from "../rich-text";
import { parseLayoutPreferences } from "../preferences";
import { normalizeResearchBlueprint } from "../research-blueprint";
import {
  cmToTwip,
  fetchLogoBuffer,
  spacingToLineValue,
  type DocxReferenceItem,
  type LogoFetcher,
} from "./units";
import { stripHtmlToLines } from "./inline-parser";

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
