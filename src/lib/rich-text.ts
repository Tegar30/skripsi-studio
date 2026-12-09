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
const PARA_FORMAT_MARKER = /^\[PF:([^\]]+)\]\s?/;
const IMG_MARKER = /^\[IMG:([^\]]*)\](.*?)\[\/IMG\]$/;
export const CAPTION_LINE = /^(Tabel|Gambar)\s+[IVX0-9]+[.\-]?[0-9]*/i;
const TABLE_ROW = /^\|.*\|$/;
const LANDSCAPE_MARKER = "[LANDSCAPE]";

/** Tempelkan `[LANDSCAPE]` di depan teks tabel bila tabelnya lanskap. */
export function withLandscapeMarker(
  tableText: string,
  landscape: boolean
): string {
  return landscape ? `${LANDSCAPE_MARKER}\n${tableText}` : tableText;
}

export function escapeHtml(text: string): string {
  return text
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

/** Atribut gaya inline `[st:color=#rrggbb;size=14pt;font=Arial]` -> style CSS aman. */
function styleAttrsToCss(raw: string): string {
  const css: string[] = [];
  for (const part of raw.split(";")) {
    const [key, ...rest] = part.split("=");
    const value = rest.join("=").trim();
    if (key === "color" && /^#[0-9a-fA-F]{6}$/.test(value))
      css.push(`color:${value}`);
    else if (key === "size" && /^\d{1,2}(\.\d+)?pt$/.test(value))
      css.push(`font-size:${value}`);
    else if (key === "font" && /^[\w \-]{1,60}$/.test(value))
      css.push(`font-family:${value}`);
  }
  return css.join(";");
}

function paraFormatToCss(raw: string): string[] {
  const css: string[] = [];
  for (const part of raw.split(";")) {
    const [k, v] = part.split("=");
    if (!k || !v) continue;
    const num = parseFloat(v);
    if (!Number.isFinite(num)) continue;
    if (k === "l" && num > 0) css.push(`margin-left:${num}cm`);
    else if (k === "r" && num > 0) css.push(`margin-right:${num}cm`);
    else if (k === "ti" && num !== 0) css.push(`text-indent:${num}cm`);
    else if (k === "sb" && num > 0) css.push(`margin-top:${num}pt`);
    else if (k === "sa" && num > 0) css.push(`margin-bottom:${num}pt`);
    else if (k === "lh" && num > 0) css.push(`line-height:${num}`);
  }
  return css;
}
function inlineToHtml(text: string): string {
  return escapeHtml(text)
    .replace(/\[sup\](.*?)\[\/sup\]/g, "<sup>$1</sup>")
    .replace(/\[sub\](.*?)\[\/sub\]/g, "<sub>$1</sub>")
    .replace(
      /\[st:([^\]]*)\](.*?)\[\/st\]/g,
      (_m, attrs: string, inner: string) => {
        const css = styleAttrsToCss(attrs);
        return css ? `<span style="${css}">${inner}</span>` : inner;
      }
    )
    .replace(
      /\[hl:(#[0-9a-fA-F]{6})\](.*?)\[\/hl\]/g,
      '<mark style="background-color:$1">$2</mark>'
    )
    .replace(/\*\*([^*]+)\*\*/g, "<strong>$1</strong>")
    .replace(/~~([^~]+)~~/g, "<s>$1</s>")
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

function tableToHtml(rows: string[], landscape = false): string {
  const cells = rows.map(splitTableRow);
  const [header, ...body] = cells;
  const head = `<thead><tr>${header.map((cell) => `<th>${inlineToHtml(cell)}</th>`).join("")}</tr></thead>`;
  const rowsHtml = body
    .map(
      (row) =>
        `<tr>${row.map((cell) => `<td>${inlineToHtml(cell)}</td>`).join("")}</tr>`
    )
    .join("");
  const attr = landscape ? ' data-landscape="true"' : "";
  return `<table class="academic-table"${attr} style="border-collapse:collapse;width:100%">${head}<tbody>${rowsHtml}</tbody></table>`;
}

/**
 * Teks akademik -> HTML untuk contentEditable.
 * Semua teks di-escape; marker inline/align/tabel/daftar dipertahankan.
 */
export function academicTextToHtml(text: string): string {
  const lines = text.replace(/\r\n/g, "\n").split("\n");
  const html: string[] = [];
  let landscapePending = false;

  for (let i = 0; i < lines.length; i += 1) {
    const line = lines[i];
    if (!line.trim()) continue;

    if (line.trim() === LANDSCAPE_MARKER) {
      landscapePending = true;
      continue;
    }

    if (line.trim() === "[PAGEBREAK]") {
      html.push('<hr data-page-break="true" />');
      continue;
    }

    const imgMatch = line.trim().match(IMG_MARKER);
    if (imgMatch) {
      const metaRaw = imgMatch[1];
      const src = imgMatch[2];
      let w = "75%";
      let al = "center";
      let alt = "";
      for (const part of metaRaw.split(";")) {
        const [k, ...rest] = part.split("=");
        const val = rest.join("=");
        if (k === "w" && /^\d{1,3}%$/.test(val)) w = val;
        else if (
          k === "al" &&
          (val === "left" || val === "center" || val === "right")
        )
          al = val;
        else if (k === "alt") {
          try {
            alt = decodeURIComponent(val);
          } catch {
            alt = val;
          }
        }
      }
      const safeSrc = /^(https?:\/\/|data:image\/)/i.test(src.trim())
        ? src.trim()
        : "";
      if (!safeSrc) continue;
      const margin =
        al === "left"
          ? "12px auto 12px 0"
          : al === "right"
            ? "12px 0 12px auto"
            : "12px auto";
      html.push(
        `<img src="${escapeHtml(safeSrc)}" alt="${escapeHtml(alt)}" style="max-width:100%;width:${w};display:block;margin:${margin};border-radius:4px;cursor:pointer;" />`
      );
      continue;
    }

    if (TABLE_ROW.test(line.trim())) {
      const block: string[] = [];
      while (i < lines.length && TABLE_ROW.test(lines[i].trim())) {
        if (!isTableSeparator(lines[i])) block.push(lines[i]);
        i += 1;
      }
      i -= 1;
      if (block.length) {
        html.push(tableToHtml(block, landscapePending));
        landscapePending = false;
      }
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

    let rest = line;
    let align: AcademicAlign | undefined;
    let pfRaw: string | undefined;

    for (let k = 0; k < 2; k += 1) {
      const aMatch = rest.match(ALIGN_MARKER);
      if (aMatch && !align) {
        align = aMatch[1] as AcademicAlign;
        rest = rest.replace(ALIGN_MARKER, "");
        continue;
      }
      const pMatch = rest.match(PARA_FORMAT_MARKER);
      if (pMatch && !pfRaw) {
        pfRaw = pMatch[1];
        rest = rest.replace(PARA_FORMAT_MARKER, "");
        continue;
      }
      break;
    }

    const styles: string[] = [];
    if (align) styles.push(`text-align:${align}`);
    if (pfRaw) styles.push(...paraFormatToCss(pfRaw));
    const style = styles.length ? ` style="${styles.join(";")}"` : "";
    const dataAlign = align ? ` data-align="${align}"` : "";

    if (!align && !pfRaw && CAPTION_LINE.test(line)) {
      html.push(
        `<p data-align="center" style="text-align:center">${inlineToHtml(line)}</p>`
      );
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
  if (node.nodeType === 3)
    return (node.textContent ?? "").replace(/\u00a0/g, " ");
  if (!isElement(node)) return "";
  const tag = node.tagName.toLowerCase();
  const inner = Array.from(node.childNodes).map(inlineToText).join("");
  if (tag === "br") return "\n";
  if (tag === "strong" || tag === "b") return `**${inner}**`;
  if (tag === "em" || tag === "i") return `*${inner}*`;
  if (tag === "s" || tag === "del" || tag === "strike") return `~~${inner}~~`;
  if (tag === "u") return `__${inner}__`;
  if (tag === "mark") {
    const bg = node.style.backgroundColor
      ? rgbToHex(node.style.backgroundColor)
      : "#fef08a";
    return `[hl:${bg || "#fef08a"}]${inner}[/hl]`;
  }
  if (tag === "sup") return `[sup]${inner}[/sup]`;
  if (tag === "sub") return `[sub]${inner}[/sub]`;
  if (tag === "span" && inner) {
    const attrs: string[] = [];
    const color = node.style.color ? rgbToHex(node.style.color) : null;
    if (color) attrs.push(`color=${color}`);
    const size = node.style.fontSize;
    if (size && /^\d{1,2}(\.\d+)?pt$/.test(size)) attrs.push(`size=${size}`);
    else if (size && /^\d+(\.\d+)?px$/.test(size))
      attrs.push(`size=${Math.round(parseFloat(size) * 0.75 * 2) / 2}pt`);
    const family = node.style.fontFamily
      .replace(/["']/g, "")
      .split(",")[0]
      ?.trim();
    if (family && /^[\w \-]{1,60}$/.test(family)) attrs.push(`font=${family}`);
    if (attrs.length > 0) return `[st:${attrs.join(";")}]${inner}[/st]`;
  }
  return inner;
}

function textAlignOf(el: HTMLElement): AcademicAlign | null {
  const explicit = el.dataset.align as AcademicAlign | undefined;
  if (explicit) return explicit;
  const style = el.style.textAlign as AcademicAlign | undefined;
  if (
    style === "left" ||
    style === "center" ||
    style === "right" ||
    style === "justify"
  )
    return style;
  const attr = el.getAttribute("align");
  if (
    attr === "left" ||
    attr === "center" ||
    attr === "right" ||
    attr === "justify"
  )
    return attr;
  return null;
}

function tableToText(el: HTMLElement): string {
  const rows = Array.from(el.querySelectorAll("tr")).map((row) =>
    Array.from(row.querySelectorAll("th,td")).map((cell) =>
      inlineToText(cell).replace(/\r?\n/g, " ").replace(/\|/g, "\\|").trim()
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
  return [
    pad(header),
    `| ${Array.from({ length: width }, () => "---").join(" | ")} |`,
    ...body.map(pad),
  ].join("\n");
}

function blockToText(el: HTMLElement): string {
  const tag = el.tagName.toLowerCase();
  if (tag === "hr") return "[PAGEBREAK]";
  if (tag === "img") {
    const src = el.getAttribute("src") || "";
    if (!src) return "";
    const w = el.style.width || "75%";
    const ml = el.style.marginLeft;
    const mr = el.style.marginRight;
    const al =
      ml === "0px" || ml === "0"
        ? "left"
        : mr === "0px" || mr === "0"
          ? "right"
          : "center";
    const alt = encodeURIComponent(el.getAttribute("alt") || "");
    return `[IMG:w=${w};al=${al};alt=${alt}]${src}[/IMG]`;
  }
  if (tag === "table")
    return withLandscapeMarker(
      tableToText(el),
      el.getAttribute("data-landscape") === "true"
    );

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
  const pfParts: string[] = [];
  const ml = parseFloat(el.style.marginLeft || "");
  if (Number.isFinite(ml) && ml > 0) pfParts.push(`l=${ml}`);
  const mr = parseFloat(el.style.marginRight || "");
  if (Number.isFinite(mr) && mr > 0) pfParts.push(`r=${mr}`);
  const ti = parseFloat(el.style.textIndent || "");
  if (Number.isFinite(ti) && ti !== 0) pfParts.push(`ti=${ti}`);
  const mt = parseFloat(el.style.marginTop || "");
  if (Number.isFinite(mt) && mt > 0) pfParts.push(`sb=${mt}`);
  const mb = parseFloat(el.style.marginBottom || "");
  if (Number.isFinite(mb) && mb > 0) pfParts.push(`sa=${mb}`);
  const lh = parseFloat(el.style.lineHeight || "");
  if (Number.isFinite(lh) && lh > 0) pfParts.push(`lh=${lh}`);

  const prefixes: string[] = [];
  if (align) prefixes.push(`[AL:${align}]`);
  if (pfParts.length > 0) prefixes.push(`[PF:${pfParts.join(";")}]`);
  return prefixes.length > 0 ? `${prefixes.join(" ")} ${inner}` : inner;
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
        [
          "div",
          "p",
          "h1",
          "h2",
          "h3",
          "h4",
          "ul",
          "ol",
          "table",
          "img",
          "hr",
        ].includes(child.tagName.toLowerCase())
    );
    if (hasBlockChild) {
      for (const child of Array.from(node.childNodes))
        collectBlocks(child, out);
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
  const doc = new DOMParser().parseFromString(
    `<div id="root">${html}</div>`,
    "text/html"
  );
  const root = doc.getElementById("root");
  return root ? domToAcademicText(root) : "";
}
