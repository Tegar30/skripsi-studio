import type { Chapter, Project } from "@/lib/types";
import { academicTextToHtml, escapeHtml } from "@/lib/rich-text";

export interface PrintPreviewOptions {
  paperSize?: string;
  fontFamily?: string;
  includeTitle?: boolean;
}

/** Full standalone HTML for the native print dialog (Save as PDF). */
export function buildPrintableHtml(
  project: Pick<Project, "title">,
  chapters: Chapter[],
  options: PrintPreviewOptions = {}
): string {
  const {
    paperSize = "A4",
    fontFamily = "Times New Roman",
    includeTitle = true,
  } = options;
  const size = paperSize.toLowerCase().includes("f4")
    ? "215mm 330mm"
    : paperSize.toLowerCase().includes("letter")
      ? "letter"
      : "A4";
  const body = chapters
    .map((ch) => {
      const heading = `<h1 class="chapter">BAB ${ch.chapter_number} ${escapeHtml(ch.title)}</h1>`;
      return heading + academicTextToHtml(ch.content || "");
    })
    .join("\n");
  return `<!doctype html><html lang="id"><head><meta charset="utf-8" /><title>${escapeHtml(
    project.title || "Naskah"
  )}</title><style>
@page { size: ${size}; margin: 4cm 3cm 3cm 4cm; }
body { font-family: "${fontFamily}", serif; font-size: 12pt; line-height: 1.5; color: #000; }
h1.chapter { font-size: 14pt; text-align: center; text-transform: uppercase; margin: 24pt 0 18pt; }
h2, h3, h4 { color: #000; }
p { text-align: justify; margin: 0 0 8pt; }
table { border-collapse: collapse; width: 100%; margin: 10pt 0; }
td, th { border: 1px solid #000; padding: 4pt; font-size: 10pt; }
img { max-width: 100%; }
.cover-title { text-align: center; font-size: 18pt; font-weight: bold; margin: 24pt 0; }
</style></head><body>${
    includeTitle && project.title
      ? `<p class="cover-title">${escapeHtml(project.title)}</p>`
      : ""
  }${body}</body></html>`;
}

/** Download the HTML as a .pdf-friendly file? No — open print dialog instead. */
export function openPrintPreview(html: string): void {
  const frame = document.createElement("iframe");
  frame.style.position = "fixed";
  frame.style.right = "0";
  frame.style.bottom = "0";
  frame.style.width = "0";
  frame.style.height = "0";
  frame.style.border = "0";
  document.body.appendChild(frame);
  const doc = frame.contentWindow?.document;
  if (!doc) {
    frame.remove();
    return;
  }
  doc.open();
  doc.write(html);
  doc.close();
  frame.onload = () => {
    frame.contentWindow?.focus();
    frame.contentWindow?.print();
    setTimeout(() => frame.remove(), 1000);
  };
  if (doc.readyState === "complete") {
    frame.contentWindow?.focus();
    frame.contentWindow?.print();
    setTimeout(() => frame.remove(), 1000);
  }
}
