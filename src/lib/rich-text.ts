/**
 * Jembatan dua arah antara editor contentEditable (HTML) dan teks akademik
 * markdown-ish yang dipakai untuk penyimpanan bab dan exportDocx.
 *
 * Format teks akademik yang dipertahankan:
 * - Judul: `## `, `### `, `#### `
 * - Inline: `**tebal**`, `*miring*`, `__garis bawah__`
 * - Perataan: awalan `[AL:left|center|right|justify] ` per baris
 * - Tabel: blok Markdown `| a | b |` + `|---|---|`
 * - Daftar poin inline: `A. `, `a. `, `1. `, `• `, `- ` (teks apa adanya)
 */

export type AcademicAlign = "left" | "center" | "right" | "justify";

export const LIST_MARKERS = ["A.", "a.", "1.", "•", "-"] as const;

const ALIGN_MARKER = /^\[AL:(left|center|right|justify)\]\s?/;
export const CAPTION_LINE = /^(Tabel|Gambar)\s+[IVX0-9]+[.\-]?[0-9]*/i;
const TABLE_ROW = /^\|.*\|$/;

export function escapeHtml(text: string): string {
  return text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
}

/** Atribut gaya inline `[st:color=#rrggbb;size=14pt;font=Arial]` -> style CSS aman. */
function styleAttrsToCss(raw: string): string {
  const css: string[] = [];
  for (const part of raw.split(";")) {
    const [key, ...rest] = part.split("=");
    const value = rest.join("=").trim();
    if (key === "color" && /^#[0-9a-fA-F]{6}$/.test(value)) css.push(`color:${value}`);
    else if (key === "size" && /^\d{1,2}(\.\d+)?pt$/.test(value)) css.push(`font-size:${value}`);
    else if (key === "font" && /^[\w \-]{1,60}$/.test(value)) css.push(`font-family:${value}`);
  }
  return css.join(";");
}

/** Ubah marker inline teks akademik menjadi tag HTML. */
function inlineToHtml(text: string): string {
  return escapeHtml(text)
    .replace(/\[sup\](.*?)\[\/sup\]/g, "<sup>$1</sup>")
    .replace(/\[sub\](.*?)\[\/sub\]/g, "<sub>$1</sub>")
    .replace(/\[st:([^\]]*)\](.*?)\[\/st\]/g, (_m, attrs: string, inner: string) => {
      const css = styleAttrsToCss(attrs);
      return css ? `<span style="${css}">${inner}</span>` : inner;
    })
    .replace(/\*\*([^*]+)\*\*/g, "<strong>$1</strong>")
    .replace(/\*([^*]+)\*/g, "<em>$1</em>")
    .replace(/__([^_]+)__/g, "<u>$1</u>");
}

/** Ubah baris Markdown `| a | b |` menjadi sel. */
function splitTableRow(line: string): string[] {
  const trimmed = line.trim().replace(/^\|/, "").replace(/\|$/, "");
  return trimmed.split("|").map((cell) => cell.trim());
}

function isTableSeparator(line: string): boolean {
  return /^\|?[\s:|-]+\|?$/.test(line.trim()) && line.includes("-");
}

function tableToHtml(rows: string[]): string {
  const cells = rows.map(splitTableRow);
  const [header, ...body] = cells;
  const head = `<thead><tr>${header.map((cell) => `<th>${inlineToHtml(cell)}</th>`).join("")}</tr></thead>`;
  const rowsHtml = body
    .map((row) => `<tr>${row.map((cell) => `<td>${inlineToHtml(cell)}</td>`).join("")}</tr>`)
    .join("");
  return `<table class="academic-table" style="border-collapse:collapse;width:100%">${head}<tbody>${rowsHtml}</tbody></table>`;
}

/**
 * Teks akademik -> HTML untuk contentEditable.
 * Semua teks di-escape; marker inline/align/tabel/daftar dipertahankan.
 */
export function academicTextToHtml(text: string): string {
  const lines = text.replace(/\r\n/g, "\n").split("\n");
  const html: string[] = [];

  for (let i = 0; i < lines.length; i += 1) {
    const line = lines[i];
    if (!line.trim()) continue;

    if (TABLE_ROW.test(line.trim())) {
      const block: string[] = [];
      while (i < lines.length && TABLE_ROW.test(lines[i].trim())) {
        if (!isTableSeparator(lines[i])) block.push(lines[i]);
        i += 1;
      }
      i -= 1;
      if (block.length) html.push(tableToHtml(block));
      continue;
    }

    if (line.startsWith("#### ")) {
      html.push(`<h4>${inlineToHtml(line.slice(5))}</h4>`);
      continue;
    }
    if (line.startsWith("### ")) {
      html.push(`<h3>${inlineToHtml(line.slice(4))}</h3>`);
      continue;
    }
    if (line.startsWith("## ")) {
      html.push(`<h2>${inlineToHtml(line.slice(3))}</h2>`);
      continue;
    }

    const alignMatch = line.match(ALIGN_MARKER);
    const align = alignMatch?.[1] as AcademicAlign | undefined;
    const rest = align ? line.replace(ALIGN_MARKER, "") : line;
    const style = align ? ` style="text-align:${align}"` : "";
    const dataAlign = align ? ` data-align="${align}"` : "";

    if (!align && CAPTION_LINE.test(line)) {
      html.push(`<p data-align="center" style="text-align:center">${inlineToHtml(line)}</p>`);
      continue;
    }

    html.push(`<p${dataAlign}${style}>${inlineToHtml(rest)}</p>`);
  }

  return html.join("\n");
}

function isElement(node: Node): node is HTMLElement {
  return node.nodeType === 1;
}

function rgbToHex(value: string): string | null {
  const v = value.trim();
  if (/^#[0-9a-fA-F]{6}$/.test(v)) return v.toLowerCase();
  const m = v.match(/^rgba?\(\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)/i);
  if (!m) return null;
  return `#${[m[1], m[2], m[3]].map((n) => Number(n).toString(16).padStart(2, "0")).join("")}`;
}

function inlineToText(node: Node): string {
  if (node.nodeType === 3) return (node.textContent ?? "").replace(/\u00a0/g, " ");
  if (!isElement(node)) return "";
  const tag = node.tagName.toLowerCase();
  const inner = Array.from(node.childNodes).map(inlineToText).join("");
  if (tag === "br") return "\n";
  if (tag === "strong" || tag === "b") return `**${inner}**`;
  if (tag === "em" || tag === "i") return `*${inner}*`;
  if (tag === "u") return `__${inner}__`;
  if (tag === "sup") return `[sup]${inner}[/sup]`;
  if (tag === "sub") return `[sub]${inner}[/sub]`;
  if (tag === "span" && inner) {
    const attrs: string[] = [];
    const color = node.style.color ? rgbToHex(node.style.color) : null;
    if (color) attrs.push(`color=${color}`);
    const size = node.style.fontSize;
    if (size && /^\d{1,2}(\.\d+)?pt$/.test(size)) attrs.push(`size=${size}`);
    else if (size && /^\d+(\.\d+)?px$/.test(size)) attrs.push(`size=${Math.round((parseFloat(size) * 0.75) * 2) / 2}pt`);
    const family = node.style.fontFamily.replace(/["']/g, "").split(",")[0]?.trim();
    if (family && /^[\w \-]{1,60}$/.test(family)) attrs.push(`font=${family}`);
    if (attrs.length > 0) return `[st:${attrs.join(";")}]${inner}[/st]`;
  }
  return inner;
}

function textAlignOf(el: HTMLElement): AcademicAlign | null {
  const explicit = el.dataset.align as AcademicAlign | undefined;
  if (explicit) return explicit;
  const style = el.style.textAlign as AcademicAlign | undefined;
  if (style === "left" || style === "center" || style === "right" || style === "justify") return style;
  const attr = el.getAttribute("align");
  if (attr === "left" || attr === "center" || attr === "right" || attr === "justify") return attr;
  return null;
}

function tableToText(el: HTMLElement): string {
  const rows = Array.from(el.querySelectorAll("tr")).map((row) =>
    Array.from(row.querySelectorAll("th,td")).map((cell) =>
      inlineToText(cell)
        .replace(/\r?\n/g, " ")
        .replace(/\|/g, "\\|")
        .trim()
    )
  );
  if (rows.length === 0) return "";
  const width = Math.max(...rows.map((row) => row.length));
  const pad = (row: string[]) => {
    const next = [...row];
    while (next.length < width) next.push("");
    return `| ${next.join(" | ")} |`;
  };
  const [header, ...body] = rows;
  return [pad(header), `| ${Array.from({ length: width }, () => "---").join(" | ")} |`, ...body.map(pad)].join("\n");
}

function blockToText(el: HTMLElement): string {
  const tag = el.tagName.toLowerCase();
  if (tag === "table") return tableToText(el);

  if (tag === "ul" || tag === "ol") {
    return Array.from(el.querySelectorAll(":scope > li"))
      .map((li, index) => {
        const prefix = tag === "ol" ? `${index + 1}.` : "•";
        return `${prefix} ${inlineToText(li).trim()}`;
      })
      .join("\n");
  }

  const inner = inlineToText(el).trim();
  if (!inner) return "";

  if (tag === "h1" || tag === "h2") return `## ${inner}`;
  if (tag === "h3") return `### ${inner}`;
  if (tag === "h4") return `#### ${inner}`;

  const align = textAlignOf(el);
  return align ? `[AL:${align}] ${inner}` : inner;
}

function collectBlocks(node: Node, out: string[]): void {
  if (!isElement(node)) {
    const text = inlineToText(node).trim();
    if (text) out.push(text);
    return;
  }
  const tag = node.tagName.toLowerCase();
  if (tag === "div") {
    const hasBlockChild = Array.from(node.childNodes).some(
      (child) =>
        isElement(child) &&
        ["div", "p", "h1", "h2", "h3", "h4", "ul", "ol", "table"].includes(child.tagName.toLowerCase())
    );
    if (hasBlockChild) {
      for (const child of Array.from(node.childNodes)) collectBlocks(child, out);
      return;
    }
  }
  const block = blockToText(node);
  if (block) out.push(block);
}

/** DOM contentEditable -> teks akademik. */
export function domToAcademicText(root: HTMLElement): string {
  const blocks: string[] = [];
  for (const node of Array.from(root.childNodes)) {
    collectBlocks(node, blocks);
  }
  return blocks.join("\n\n");
}

/** HTML contentEditable -> teks akademik (butuh DOMParser di browser). */
export function htmlToAcademicText(html: string): string {
  if (typeof DOMParser === "undefined") return html.trim();
  const doc = new DOMParser().parseFromString(`<div id="root">${html}</div>`, "text/html");
  const root = doc.getElementById("root");
  return root ? domToAcademicText(root) : "";
}