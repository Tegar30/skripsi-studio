import {
  AlignmentType,
  Document,
  Footer,
  Header,
  HeadingLevel,
  NumberFormat,
  Packer,
  PageNumber,
  PageOrientation,
  Paragraph,
  SectionType,
  TextRun,
  type ISectionOptions,
} from "docx";
import type { Project, Chapter, WritingGuideline } from "./types";
import { DEFAULT_GUIDELINE, mergeGuideline } from "./format-guidelines";
import { parseLayoutPreferences } from "./preferences";
import { normalizeChapterTitle, toRomanNumeral } from "./chapter-tree";
import { segmentChapterContent } from "./landscape-segments";
import {
  alignOf,
  cmToTwip,
  landscapePageSize,
  ptToHalfPt,
  spacingToLineValue,
  type BuildDocxOptions,
  type DocxAlign,
  type DocxReferenceItem,
  type LogoFetcher,
} from "./docx/units";
import {
  formatAutoSourceLine,
  hasFollowingSourceLine,
  stripPlaceholderMarkers,
} from "./docx/inline-parser";
import { buildChapterParagraphs } from "./docx/chapter-builder";
import {
  areAllChaptersComplete,
  buildAutoAbstractLines,
  buildAutoEnglishAbstractLines,
  buildBibliographyParagraphs,
  buildCoverSection,
  buildFrontMatterSection,
  extractSyncedCaptions,
} from "./docx/front-matter";

export type { DocxReferenceItem, LogoFetcher, BuildDocxOptions };
export {
  formatAutoSourceLine,
  hasFollowingSourceLine,
  stripPlaceholderMarkers,
  landscapePageSize,
  extractSyncedCaptions,
  areAllChaptersComplete,
  buildAutoAbstractLines,
  buildAutoEnglishAbstractLines,
  buildFrontMatterSection,
  buildCoverSection,
  buildBibliographyParagraphs,
};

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
