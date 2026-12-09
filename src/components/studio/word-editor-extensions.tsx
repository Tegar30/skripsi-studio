"use client";

import { useRef, useState } from "react";
import { Extension, Mark, Node as TiptapNode } from "@tiptap/core";
import {
  NodeViewWrapper,
  ReactNodeViewRenderer,
  type NodeViewProps,
} from "@tiptap/react";
import OrderedList from "@tiptap/extension-ordered-list";
import BulletList from "@tiptap/extension-bullet-list";
import { Table } from "@tiptap/extension-table";
import { escapeHtml } from "@/lib/rich-text";

function ResizableImageView({
  node,
  selected,
  updateAttributes,
}: NodeViewProps) {
  const wrapRef = useRef<HTMLDivElement>(null);
  const [dragging, setDragging] = useState(false);

  const widthStr = String(node.attrs.width || "75%");
  const align = String(node.attrs.align || "center");
  const justifyCls =
    align === "left"
      ? "justify-start"
      : align === "right"
        ? "justify-end"
        : "justify-center";

  const startResize = (e: React.PointerEvent<HTMLButtonElement>) => {
    e.preventDefault();
    e.stopPropagation();
    const handleEl = e.currentTarget;
    const wrapper = wrapRef.current;
    const parentEl = wrapper?.parentElement;
    if (!wrapper || !parentEl) return;

    try {
      handleEl.setPointerCapture(e.pointerId);
    } catch {
      /* abaikan */
    }

    const parentWidth = parentEl.getBoundingClientRect().width || 600;
    const startX = e.clientX;
    const startPx = wrapper.getBoundingClientRect().width;
    setDragging(true);

    const onMove = (ev: PointerEvent) => {
      const delta =
        align === "right" ? startX - ev.clientX : ev.clientX - startX;
      const nextPx = Math.max(60, Math.min(parentWidth, startPx + delta));
      const pct = Math.max(
        15,
        Math.min(100, Math.round((nextPx / parentWidth) * 100))
      );
      updateAttributes({ width: `${pct}%` });
    };

    const onUp = (ev: PointerEvent) => {
      setDragging(false);
      try {
        if (handleEl.hasPointerCapture(ev.pointerId)) {
          handleEl.releasePointerCapture(ev.pointerId);
        }
      } catch {
        /* abaikan */
      }
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onUp);
      window.removeEventListener("pointercancel", onUp);
    };

    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", onUp);
    window.addEventListener("pointercancel", onUp);
  };

  return (
    <NodeViewWrapper
      contentEditable={false}
      className={`my-3 flex w-full ${justifyCls}`}
    >
      <div
        ref={wrapRef}
        className={`group relative inline-block select-none rounded transition-shadow ${
          selected || dragging
            ? "ring-2 ring-accent ring-offset-2"
            : "hover:ring-1 hover:ring-accent/60"
        }`}
        style={{ width: widthStr, maxWidth: "100%" }}
      >
        {/* eslint-disable-next-line @next/next/no-img-element -- gambar/shape/grafik dinamis dari editor */}
        <img
          src={String(node.attrs.src || "")}
          alt={String(node.attrs.alt || "")}
          className="block h-auto w-full rounded"
          draggable={false}
        />
        {dragging ? (
          <span className="pointer-events-none absolute right-2 top-2 rounded bg-ink/85 px-1.5 py-0.5 text-[10px] font-semibold tabular-nums text-white">
            {widthStr}
          </span>
        ) : null}
        {/* Handle drag sudut kanan-bawah */}
        <button
          type="button"
          onMouseDown={(e) => {
            e.preventDefault();
            e.stopPropagation();
          }}
          onPointerDown={startResize}
          aria-label="Geser untuk mengubah ukuran objek"
          title="Geser untuk mengubah ukuran"
          className={`absolute -bottom-2 -right-2 z-30 h-4 w-4 cursor-nwse-resize rounded-sm border-2 border-paper bg-accent shadow transition-opacity ${
            selected || dragging
              ? "opacity-100"
              : "opacity-0 group-hover:opacity-100"
          }`}
        />
        {/* Handle drag sisi kanan */}
        <button
          type="button"
          onMouseDown={(e) => {
            e.preventDefault();
            e.stopPropagation();
          }}
          onPointerDown={startResize}
          aria-label="Geser sisi kanan untuk mengubah lebar"
          title="Geser untuk mengubah lebar"
          className={`absolute right-0 top-1/2 z-30 h-7 w-2.5 -translate-y-1/2 translate-x-1/2 cursor-ew-resize rounded-full border border-paper bg-accent shadow transition-opacity ${
            selected || dragging
              ? "opacity-100"
              : "opacity-0 group-hover:opacity-100"
          }`}
        />
      </div>
    </NodeViewWrapper>
  );
}

export const AcademicImage = TiptapNode.create({
  name: "academicImage",
  group: "block",
  atom: true,
  addAttributes() {
    return {
      src: { default: null },
      alt: { default: "" },
      width: { default: "75%" },
      align: { default: "center" },
    };
  },
  parseHTML() {
    return [{ tag: "img[src]" }];
  },
  renderHTML({ HTMLAttributes }) {
    const w = HTMLAttributes.width || "75%";
    const align = HTMLAttributes.align || "center";
    const margin =
      align === "left"
        ? "12px auto 12px 0"
        : align === "right"
          ? "12px 0 12px auto"
          : "12px auto";
    return [
      "img",
      {
        src: HTMLAttributes.src,
        alt: HTMLAttributes.alt || "",
        style: `max-width: 100%; width: ${w}; display: block; margin: ${margin}; border-radius: 4px; cursor: pointer;`,
      },
    ];
  },
  addNodeView() {
    return ReactNodeViewRenderer(ResizableImageView);
  },
});

export function buildChartDataUrl(
  title: string,
  kind: "bar" | "line",
  rowsText: string
): string {
  const rows = rowsText
    .split("\n")
    .map((l) => l.split(",").map((p) => p.trim()))
    .filter(
      (parts) => parts.length >= 2 && Number.isFinite(parseFloat(parts[1]))
    )
    .map(([label, val]) => ({ label, value: parseFloat(val) }));
  const data =
    rows.length > 0
      ? rows
      : [
          { label: "Data A", value: 10 },
          { label: "Data B", value: 20 },
        ];
  const maxVal = Math.max(...data.map((d) => d.value), 1);
  const w = 520;
  const h = 280;
  const padL = 50;
  const padR = 24;
  const padT = 44;
  const padB = 46;
  const plotW = w - padL - padR;
  const plotH = h - padT - padB;

  let seriesSvg = "";
  if (kind === "bar") {
    const slotW = plotW / data.length;
    const barW = Math.min(48, slotW * 0.6);
    seriesSvg = data
      .map((d, i) => {
        const bh = (d.value / maxVal) * plotH;
        const x = padL + i * slotW + (slotW - barW) / 2;
        const y = padT + plotH - bh;
        return `<rect x="${x.toFixed(1)}" y="${y.toFixed(1)}" width="${barW.toFixed(1)}" height="${bh.toFixed(1)}" fill="#365d4c" rx="2" />
          <text x="${(x + barW / 2).toFixed(1)}" y="${(y - 6).toFixed(1)}" text-anchor="middle" font-family="sans-serif" font-size="11" fill="#203a32">${d.value}</text>
          <text x="${(x + barW / 2).toFixed(1)}" y="${h - 22}" text-anchor="middle" font-family="sans-serif" font-size="11" fill="#55655d">${escapeHtml(d.label.slice(0, 12))}</text>`;
      })
      .join("");
  } else {
    const stepX = data.length > 1 ? plotW / (data.length - 1) : 0;
    const pts = data.map((d, i) => ({
      x: data.length === 1 ? padL + plotW / 2 : padL + i * stepX,
      y: padT + plotH - (d.value / maxVal) * plotH,
      ...d,
    }));
    const poly = pts
      .map((p) => `${p.x.toFixed(1)},${p.y.toFixed(1)}`)
      .join(" ");
    seriesSvg =
      `<polyline fill="none" stroke="#365d4c" stroke-width="2.5" points="${poly}" />` +
      pts
        .map(
          (
            p
          ) => `<circle cx="${p.x.toFixed(1)}" cy="${p.y.toFixed(1)}" r="4" fill="#365d4c" />
            <text x="${p.x.toFixed(1)}" y="${(p.y - 9).toFixed(1)}" text-anchor="middle" font-family="sans-serif" font-size="11" fill="#203a32">${p.value}</text>
            <text x="${p.x.toFixed(1)}" y="${h - 22}" text-anchor="middle" font-family="sans-serif" font-size="11" fill="#55655d">${escapeHtml(p.label.slice(0, 12))}</text>`
        )
        .join("");
  }

  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}" style="background:#ffffff">
    <text x="${w / 2}" y="24" text-anchor="middle" font-family="sans-serif" font-size="14" font-weight="700" fill="#203a32">${escapeHtml(title.trim() || "Grafik Data")}</text>
    <line x1="${padL}" y1="${padT}" x2="${padL}" y2="${padT + plotH}" stroke="#dce4dd" stroke-width="1.5" />
    <line x1="${padL}" y1="${padT + plotH}" x2="${w - padR}" y2="${padT + plotH}" stroke="#dce4dd" stroke-width="1.5" />
    ${seriesSvg}
  </svg>`;
  return `data:image/svg+xml;utf8,${encodeURIComponent(svg)}`;
}

export const TextHighlight = Mark.create({
  name: "textHighlight",
  addAttributes() {
    return {
      color: {
        default: "#fef08a",
        parseHTML: (el) => (el as HTMLElement).style.backgroundColor || null,
        renderHTML: (attrs) =>
          attrs.color ? { style: `background-color: ${attrs.color}` } : {},
      },
    };
  },
  parseHTML() {
    return [{ tag: "mark" }, { style: "background-color" }];
  },
  renderHTML({ HTMLAttributes }) {
    return ["mark", HTMLAttributes, 0];
  },
});

export const HIGHLIGHT_COLORS = [
  { label: "Kuning", value: "#fef08a" },
  { label: "Hijau", value: "#bbf7d0" },
  { label: "Biru", value: "#bae6fd" },
  { label: "Merah Muda", value: "#fbcfe8" },
] as const;

export function tsvToHtmlTable(plain: string): string | null {
  const lines = plain
    .replace(/\r\n/g, "\n")
    .split("\n")
    .filter((l) => l.trim().length > 0);
  if (lines.length < 2 || !lines.every((l) => l.includes("\t"))) return null;
  const rows = lines.map((l) => l.split("\t").map((c) => c.trim()));
  const cols = Math.max(...rows.map((r) => r.length));
  if (cols < 2) return null;
  const [header, ...body] = rows;
  const pad = (r: string[]) => {
    const out = [...r];
    while (out.length < cols) out.push("");
    return out;
  };
  const headHtml = `<thead><tr>${pad(header)
    .map((c) => `<th>${escapeHtml(c)}</th>`)
    .join("")}</tr></thead>`;
  const bodyHtml = body
    .map(
      (r) =>
        `<tr>${pad(r)
          .map((c) => `<td>${escapeHtml(c)}</td>`)
          .join("")}</tr>`
    )
    .join("");
  return `<table>${headHtml}<tbody>${bodyHtml}</tbody></table>`;
}

export function isMarkdownTableText(plain: string): boolean {
  const lines = plain
    .replace(/\r\n/g, "\n")
    .split("\n")
    .map((l) => l.trim())
    .filter(Boolean);
  return (
    lines.length >= 2 && lines.filter((l) => /^\|.*\|$/.test(l)).length >= 2
  );
}

export function sanitizePastedHtmlTable(html: string): string | null {
  if (typeof DOMParser === "undefined") return null;
  const doc = new DOMParser().parseFromString(html, "text/html");
  const table = doc.querySelector("table");
  if (!table) return null;
  const rows = Array.from(table.querySelectorAll("tr"));
  if (rows.length === 0) return null;

  const cleanRows = rows
    .map((tr, rIdx) => {
      const cells = Array.from(tr.querySelectorAll("th, td"));
      if (cells.length === 0) return null;
      const cellHtml = cells
        .map((cell) => {
          const isHeader = cell.tagName.toLowerCase() === "th" || rIdx === 0;
          const tag = isHeader ? "th" : "td";
          const colspan = cell.getAttribute("colspan");
          const rowspan = cell.getAttribute("rowspan");
          const attrs = [
            colspan && Number(colspan) > 1
              ? ` colspan="${Number(colspan)}"`
              : "",
            rowspan && Number(rowspan) > 1
              ? ` rowspan="${Number(rowspan)}"`
              : "",
          ].join("");
          const text = escapeHtml(
            (cell.textContent || "").replace(/\s+/g, " ").trim()
          );
          return `<${tag}${attrs}>${text}</${tag}>`;
        })
        .join("");
      return { isHeaderRow: rIdx === 0, html: `<tr>${cellHtml}</tr>` };
    })
    .filter((r): r is { isHeaderRow: boolean; html: string } => r !== null);

  if (cleanRows.length === 0) return null;
  const [first, ...rest] = cleanRows;
  const bodyHtml = rest.map((r) => r.html).join("");
  return `<table><thead>${first.html}</thead>${bodyHtml ? `<tbody>${bodyHtml}</tbody>` : ""}</table>`;
}

export type SpecialIndent = "none" | "first-line" | "hanging";

export const ParagraphIndent = Extension.create({
  name: "paragraphIndent",
  addGlobalAttributes() {
    return [
      {
        types: ["paragraph", "heading"],
        attributes: {
          indentLeft: {
            default: 0,
            parseHTML: (el) => {
              const raw = (el as HTMLElement).style.marginLeft || "";
              const num = parseFloat(raw);
              return Number.isFinite(num) ? num : 0;
            },
            renderHTML: () => ({}),
          },
          indentRight: {
            default: 0,
            parseHTML: (el) => {
              const raw = (el as HTMLElement).style.marginRight || "";
              const num = parseFloat(raw);
              return Number.isFinite(num) ? num : 0;
            },
            renderHTML: () => ({}),
          },
          specialIndent: {
            default: "none" as SpecialIndent,
            parseHTML: (el) => {
              const raw = (el as HTMLElement).style.textIndent || "";
              const num = parseFloat(raw);
              if (!Number.isFinite(num) || num === 0) return "none";
              return num < 0 ? "hanging" : "first-line";
            },
            renderHTML: () => ({}),
          },
          specialBy: {
            default: 1.27,
            parseHTML: (el) => {
              const raw = (el as HTMLElement).style.textIndent || "";
              const num = parseFloat(raw);
              return Number.isFinite(num) && num !== 0 ? Math.abs(num) : 1.27;
            },
            renderHTML: () => ({}),
          },
          spaceBefore: {
            default: 0,
            parseHTML: (el) => {
              const raw = (el as HTMLElement).style.marginTop || "";
              const num = parseFloat(raw);
              return Number.isFinite(num) ? num : 0;
            },
            renderHTML: () => ({}),
          },
          spaceAfter: {
            default: 0,
            parseHTML: (el) => {
              const raw = (el as HTMLElement).style.marginBottom || "";
              const num = parseFloat(raw);
              return Number.isFinite(num) ? num : 0;
            },
            renderHTML: () => ({}),
          },
          lineSpacing: {
            default: 0,
            parseHTML: (el) => {
              const raw = (el as HTMLElement).style.lineHeight || "";
              const num = parseFloat(raw);
              return Number.isFinite(num) && num > 0 ? num : 0;
            },
            renderHTML: (attrs) => {
              const left = Number(attrs.indentLeft) || 0;
              const right = Number(attrs.indentRight) || 0;
              const special = (attrs.specialIndent as SpecialIndent) || "none";
              const by = Number(attrs.specialBy) || 1.27;
              const before = Number(attrs.spaceBefore) || 0;
              const after = Number(attrs.spaceAfter) || 0;
              const line = Number(attrs.lineSpacing) || 0;
              const styles: string[] = [];
              if (special === "first-line") {
                if (left > 0) styles.push(`margin-left: ${left}cm`);
                if (right > 0) styles.push(`margin-right: ${right}cm`);
                styles.push(`text-indent: ${by}cm`);
              } else if (special === "hanging") {
                styles.push(`margin-left: ${Number((left + by).toFixed(2))}cm`);
                if (right > 0) styles.push(`margin-right: ${right}cm`);
                styles.push(`text-indent: -${by}cm`);
              } else {
                if (left > 0) styles.push(`margin-left: ${left}cm`);
                if (right > 0) styles.push(`margin-right: ${right}cm`);
              }
              if (before > 0) styles.push(`margin-top: ${before}pt`);
              if (after > 0) styles.push(`margin-bottom: ${after}pt`);
              if (line > 0) styles.push(`line-height: ${line}`);
              return styles.length ? { style: styles.join("; ") } : {};
            },
          },
        },
      },
    ];
  },
  addKeyboardShortcuts() {
    return {
      Tab: () => {
        if (
          this.editor.isActive("bulletList") ||
          this.editor.isActive("orderedList") ||
          this.editor.isActive("table")
        ) {
          return false;
        }
        const attrs = this.editor.getAttributes("paragraph");
        const left = Number(attrs.indentLeft) || 0;
        const special = (attrs.specialIndent as SpecialIndent) || "none";
        if (left === 0 && special === "none") {
          return this.editor
            .chain()
            .focus()
            .updateAttributes("paragraph", {
              specialIndent: "first-line",
              specialBy: 1.27,
            })
            .run();
        }
        return this.editor
          .chain()
          .focus()
          .updateAttributes("paragraph", {
            indentLeft: Number((left + 1.27).toFixed(2)),
          })
          .run();
      },
      "Shift-Tab": () => {
        if (
          this.editor.isActive("bulletList") ||
          this.editor.isActive("orderedList") ||
          this.editor.isActive("table")
        ) {
          return false;
        }
        const attrs = this.editor.getAttributes("paragraph");
        const left = Number(attrs.indentLeft) || 0;
        const special = (attrs.specialIndent as SpecialIndent) || "none";
        if (left > 0) {
          return this.editor
            .chain()
            .focus()
            .updateAttributes("paragraph", {
              indentLeft: Math.max(0, Number((left - 1.27).toFixed(2))),
            })
            .run();
        }
        if (special !== "none") {
          return this.editor
            .chain()
            .focus()
            .updateAttributes("paragraph", { specialIndent: "none" })
            .run();
        }
        return true;
      },
    };
  },
});

export const StyledOrderedList = OrderedList.extend({
  addAttributes() {
    return {
      ...this.parent?.(),
      listStyleType: {
        default: "decimal",
        parseHTML: (el) => (el as HTMLElement).style.listStyleType || "decimal",
        renderHTML: (attrs) =>
          attrs.listStyleType
            ? { style: `list-style-type: ${attrs.listStyleType}` }
            : {},
      },
    };
  },
});

export const StyledBulletList = BulletList.extend({
  addAttributes() {
    return {
      ...this.parent?.(),
      listStyleType: {
        default: "disc",
        parseHTML: (el) => (el as HTMLElement).style.listStyleType || "disc",
        renderHTML: (attrs) =>
          attrs.listStyleType
            ? { style: `list-style-type: ${attrs.listStyleType}` }
            : {},
      },
    };
  },
});

export const AcademicTable = Table.extend({
  addAttributes() {
    return {
      ...this.parent?.(),
      landscape: {
        default: false,
        parseHTML: (el: HTMLElement) => el.hasAttribute("data-landscape"),
        renderHTML: (attrs: Record<string, unknown>) =>
          attrs.landscape ? { "data-landscape": "true" } : {},
      },
    };
  },
});

export const NUMBERING_STYLES = [
  { value: "decimal", label: "1. 2. 3. (Angka)" },
  { value: "lower-alpha", label: "a. b. c. (Huruf kecil)" },
  { value: "upper-alpha", label: "A. B. C. (Huruf besar)" },
  { value: "lower-roman", label: "i. ii. iii. (Romawi kecil)" },
] as const;

export const BULLET_STYLES = [
  { value: "disc", label: "• Bulat penuh" },
  { value: "circle", label: "○ Bulat kosong" },
  { value: "square", label: "▪ Kotak" },
] as const;

export type CaseMode = "sentence" | "lower" | "upper" | "title" | "toggle";

export const CASE_OPTIONS: Array<{ mode: CaseMode; label: string }> = [
  { mode: "sentence", label: "Sentence case." },
  { mode: "lower", label: "lowercase" },
  { mode: "upper", label: "UPPERCASE" },
  { mode: "title", label: "Capitalize Each Word" },
  { mode: "toggle", label: "tOGGLE cASE" },
];

const isLetter = (ch: string) => /\p{L}/u.test(ch);

/** Ubah huruf besar/kecil sambil menjaga status kalimat/kata antar potongan teks. */
export function makeCaseTransformer(mode: CaseMode) {
  let newSentence = true;
  let inWord = false;
  return (text: string): string => {
    let out = "";
    for (const ch of text) {
      if (mode === "lower") out += ch.toLowerCase();
      else if (mode === "upper") out += ch.toUpperCase();
      else if (mode === "toggle")
        out += ch === ch.toUpperCase() ? ch.toLowerCase() : ch.toUpperCase();
      else if (mode === "sentence") {
        if (isLetter(ch)) {
          out += newSentence ? ch.toUpperCase() : ch.toLowerCase();
          newSentence = false;
        } else {
          if (/[.!?]/.test(ch)) newSentence = true;
          out += ch;
        }
      } else {
        if (isLetter(ch)) {
          out += inWord ? ch.toLowerCase() : ch.toUpperCase();
          inWord = true;
        } else {
          inWord = /[\d'’]/.test(ch) && inWord;
          out += ch;
        }
      }
    }
    return out;
  };
}
