"use client";

import { forwardRef, useEffect, useImperativeHandle, useRef, useState } from "react";
import { Extension } from "@tiptap/core";
import { useEditor, EditorContent } from "@tiptap/react";
import StarterKit from "@tiptap/starter-kit";
import OrderedList from "@tiptap/extension-ordered-list";
import BulletList from "@tiptap/extension-bullet-list";
import TextAlign from "@tiptap/extension-text-align";
import Placeholder from "@tiptap/extension-placeholder";
import { TextStyle, Color, FontFamily, FontSize } from "@tiptap/extension-text-style";
import Subscript from "@tiptap/extension-subscript";
import Superscript from "@tiptap/extension-superscript";
import { FONT_BODY_OPTIONS, FONT_SIZE_OPTIONS } from "@/lib/preferences";
import { Table } from "@tiptap/extension-table";
import { TableRow } from "@tiptap/extension-table-row";
import { TableCell } from "@tiptap/extension-table-cell";
import { TableHeader } from "@tiptap/extension-table-header";
import {
  Bold,
  Italic,
  Underline as UnderlineIcon,
  AlignLeft,
  AlignCenter,
  AlignRight,
  AlignJustify,
  List,
  ListOrdered,
  Table as TableIcon,
  Sigma,
  Undo2,
  Redo2,
  FileText,
  Plus,
  Trash2,
  Subscript as SubIcon,
  Superscript as SupIcon,
  CaseSensitive,
  RemoveFormatting,
  ChevronDown,
  IndentIncrease,
  IndentDecrease,
  Lock,
  SlidersHorizontal,
} from "lucide-react";
import { WorkspaceRuler } from "./WorkspaceRuler";
import { normalizeChapterTitle, toRomanNumeral } from "@/lib/project-store";

type SpecialIndent = "none" | "first-line" | "hanging";

const ParagraphIndent = Extension.create({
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
        if (this.editor.isActive("bulletList") || this.editor.isActive("orderedList") || this.editor.isActive("table")) {
          return false;
        }
        const attrs = this.editor.getAttributes("paragraph");
        const left = Number(attrs.indentLeft) || 0;
        const special = (attrs.specialIndent as SpecialIndent) || "none";
        if (left === 0 && special === "none") {
          return this.editor.chain().focus().updateAttributes("paragraph", { specialIndent: "first-line", specialBy: 1.27 }).run();
        }
        return this.editor.chain().focus().updateAttributes("paragraph", { indentLeft: Number((left + 1.27).toFixed(2)) }).run();
      },
      "Shift-Tab": () => {
        if (this.editor.isActive("bulletList") || this.editor.isActive("orderedList") || this.editor.isActive("table")) {
          return false;
        }
        const attrs = this.editor.getAttributes("paragraph");
        const left = Number(attrs.indentLeft) || 0;
        const special = (attrs.specialIndent as SpecialIndent) || "none";
        if (left > 0) {
          return this.editor.chain().focus().updateAttributes("paragraph", { indentLeft: Math.max(0, Number((left - 1.27).toFixed(2))) }).run();
        }
        if (special !== "none") {
          return this.editor.chain().focus().updateAttributes("paragraph", { specialIndent: "none" }).run();
        }
        return true;
      },
    };
  },
});

const StyledOrderedList = OrderedList.extend({
  addAttributes() {
    return {
      ...this.parent?.(),
      listStyleType: {
        default: "decimal",
        parseHTML: (el) => (el as HTMLElement).style.listStyleType || "decimal",
        renderHTML: (attrs) =>
          attrs.listStyleType ? { style: `list-style-type: ${attrs.listStyleType}` } : {},
      },
    };
  },
});

const StyledBulletList = BulletList.extend({
  addAttributes() {
    return {
      ...this.parent?.(),
      listStyleType: {
        default: "disc",
        parseHTML: (el) => (el as HTMLElement).style.listStyleType || "disc",
        renderHTML: (attrs) =>
          attrs.listStyleType ? { style: `list-style-type: ${attrs.listStyleType}` } : {},
      },
    };
  },
});

const NUMBERING_STYLES = [
  { value: "decimal", label: "1. 2. 3. (Angka)" },
  { value: "lower-alpha", label: "a. b. c. (Huruf kecil)" },
  { value: "upper-alpha", label: "A. B. C. (Huruf besar)" },
  { value: "lower-roman", label: "i. ii. iii. (Romawi kecil)" },
] as const;

const BULLET_STYLES = [
  { value: "disc", label: "• Bulat penuh" },
  { value: "circle", label: "○ Bulat kosong" },
  { value: "square", label: "▪ Kotak" },
] as const;

type CaseMode = "sentence" | "lower" | "upper" | "title" | "toggle";

const CASE_OPTIONS: Array<{ mode: CaseMode; label: string }> = [
  { mode: "sentence", label: "Sentence case." },
  { mode: "lower", label: "lowercase" },
  { mode: "upper", label: "UPPERCASE" },
  { mode: "title", label: "Capitalize Each Word" },
  { mode: "toggle", label: "tOGGLE cASE" },
];

const isLetter = (ch: string) => /\p{L}/u.test(ch);

/** Ubah huruf besar/kecil sambil menjaga status kalimat/kata antar potongan teks. */
function makeCaseTransformer(mode: CaseMode) {
  let newSentence = true;
  let inWord = false;
  return (text: string): string => {
    let out = "";
    for (const ch of text) {
      if (mode === "lower") out += ch.toLowerCase();
      else if (mode === "upper") out += ch.toUpperCase();
      else if (mode === "toggle") out += ch === ch.toUpperCase() ? ch.toLowerCase() : ch.toUpperCase();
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

export interface WordEditorHandle {
  getHtml: () => string;
  setHtml: (html: string) => void;
  appendHtml: (html: string) => void;
  replaceSelection: (text: string) => void;
  insertHtml: (html: string) => void;
  focus: () => void;
}

export interface FullScrollSection {
  subId: string;
  subTitle: string;
  chapterNumber: number;
  chapterTitle: string;
  html: string;
  isLocked: boolean;
}

interface WordEditorProps {
  locked: boolean;
  placeholder?: string;
  fontFamily?: string;
  paperSize?: string;
  margins?: { top: number; right: number; bottom: number; left: number };
  onChangeMargin?: (side: "left" | "right", cm: number) => void;
  pageNumberPosition?: string;
  fullScrollSections?: FullScrollSection[];
  activeSubId?: string;
  onSelectSubchapter?: (subId: string) => void;
  onDirty: () => void;
  onSelectionChange: (selectedText: string) => void;
  onImportCsvClick: () => void;
  header?: React.ReactNode;
}

function getPaperDimensions(paperSize?: string): { label: string; widthPx: number; heightPx: number } {
  const name = (paperSize || "A4").toLowerCase();
  if (name.includes("f4") || name.includes("folio")) {
    return { label: "F4 / Folio", widthPx: 813, heightPx: 1247 };
  }
  if (name.includes("letter")) {
    return { label: "Letter", widthPx: 816, heightPx: 1056 };
  }
  return { label: "A4", widthPx: 794, heightPx: 1123 };
}

const toolBtn =
  "flex h-8 min-w-8 shrink-0 items-center justify-center rounded px-2 text-muted hover:bg-accent-soft hover:text-ink disabled:opacity-40";
const toolBtnActive = "bg-accent-soft text-ink font-semibold";

export const WordEditor = forwardRef<WordEditorHandle, WordEditorProps>(function WordEditor(
  {
    locked,
    placeholder = "Mulai tulis konten bab di sini…",
    fontFamily,
    paperSize,
    margins = { top: 4, right: 3, bottom: 3, left: 4 },
    onChangeMargin,
    pageNumberPosition = "bottom-center",
    fullScrollSections,
    activeSubId,
    onSelectSubchapter,
    onDirty,
    onSelectionChange,
    onImportCsvClick,
    header,
  },
  ref
) {
  const paper = getPaperDimensions(paperSize);
  const scrollRef = useRef<HTMLDivElement>(null);
  const sheetRef = useRef<HTMLDivElement>(null);
  const [pageInfo, setPageInfo] = useState({ current: 1, total: 1, words: 0 });
  const [indentMenu, setIndentMenu] = useState<{ x: number; y: number } | null>(null);
  const [indentLeftInput, setIndentLeftInput] = useState("0");
  const [indentRightInput, setIndentRightInput] = useState("0");
  const [specialInput, setSpecialInput] = useState<SpecialIndent>("none");
  const [specialByInput, setSpecialByInput] = useState("1.27");
  const [alignInput, setAlignInput] = useState<"left" | "center" | "right" | "justify">("left");
  const [spaceBeforeInput, setSpaceBeforeInput] = useState("0");
  const [spaceAfterInput, setSpaceAfterInput] = useState("0");
  const [lineSpacingMode, setLineSpacingMode] = useState<string>("1.5");
  const [lineSpacingAt, setLineSpacingAt] = useState("1.5");
  const [activeParaIndent, setActiveParaIndent] = useState<{ left: number; right: number }>({ left: 0, right: 0 });
  const editor = useEditor({
    immediatelyRender: false,
    shouldRerenderOnTransaction: true,
    editable: !locked,
    extensions: [
      StarterKit.configure({
        heading: { levels: [2, 3, 4] },
        orderedList: false,
        bulletList: false,
      }),
      StyledOrderedList,
      StyledBulletList,
      ParagraphIndent,
      TextStyle,
      Color,
      FontFamily,
      FontSize,
      Subscript,
      Superscript,
      TextAlign.configure({
        types: ["heading", "paragraph"],
      }),
      Placeholder.configure({
        placeholder,
      }),
      Table.configure({
        resizable: true,
      }),
      TableRow,
      TableHeader,
      TableCell,
    ],
    editorProps: {
      attributes: {
        class:
          "min-h-[60vh] w-full bg-transparent font-serif text-[17px] leading-[1.85] text-ink outline-none [&_h2]:mb-4 [&_h2]:text-center [&_h2]:text-base [&_h2]:font-bold [&_h3]:mb-3 [&_h3]:text-sm [&_h3]:font-bold [&_h4]:mb-2 [&_h4]:text-sm [&_h4]:font-semibold [&_ol]:list-decimal [&_ol]:pl-6 [&_p]:my-2 [&_table]:my-3 [&_table]:w-full [&_table]:border-collapse [&_td]:border [&_td]:border-line [&_td]:px-2 [&_td]:py-1 [&_th]:border [&_th]:border-line [&_th]:bg-accent-soft [&_th]:px-2 [&_th]:py-1 [&_th]:text-left [&_th]:font-semibold [&_ul]:list-disc [&_ul]:pl-6",
        role: "textbox",
        "aria-multiline": "true",
        "aria-label": "Konten sub-bab",
      },
      handlePaste: (_view, event) => {
        if (locked) return true;
        const plain = event.clipboardData?.getData("text/plain");
        if (!plain) return false;
        event.preventDefault();
        editor?.chain().focus().insertContent(plain).run();
        return true;
      },
    },
    onUpdate: () => {
      onDirty();
    },
    onSelectionUpdate: ({ editor: ed }) => {
      const { from, to } = ed.state.selection;
      const text = from !== to ? ed.state.doc.textBetween(from, to, "\n").trim() : "";
      onSelectionChange(text);
      const attrs = ed.getAttributes("paragraph");
      setActiveParaIndent({
        left: Number(attrs.indentLeft) || 0,
        right: Number(attrs.indentRight) || 0,
      });
    },
  });

  useEffect(() => {
    if (editor) {
      editor.setEditable(!locked);
    }
  }, [editor, locked]);

  const recalcPages = () => {
    const scroller = scrollRef.current;
    const sheet = sheetRef.current;
    if (!scroller || !sheet) return;
    const totalHeight = Math.max(sheet.scrollHeight, paper.heightPx);
    const total = Math.max(1, Math.ceil(totalHeight / paper.heightPx));
    const current = Math.min(total, Math.max(1, Math.floor((scroller.scrollTop + paper.heightPx * 0.35) / paper.heightPx) + 1));
    const text = editor?.getText() ?? "";
    const words = text.trim() ? text.trim().split(/\s+/).length : 0;
    setPageInfo({ current, total, words });
  };

  useEffect(() => {
    recalcPages();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [paper.heightPx, editor?.state.doc]);

  useImperativeHandle(
    ref,
    () => ({
      getHtml: () => editor?.getHTML() ?? "",
      setHtml: (html: string) => {
        editor?.commands.setContent(html || "", { emitUpdate: false });
      },
      appendHtml: (html: string) => {
        if (!editor) return;
        const endPos = editor.state.doc.content.size;
        editor.chain().focus().insertContentAt(endPos, html).run();
      },
      replaceSelection: (text: string) => {
        if (!editor) return;
        editor.chain().focus().insertContent(text).run();
      },
      insertHtml: (html: string) => {
        if (!editor) return;
        editor.chain().focus().insertContent(html).run();
      },
      focus: () => {
        editor?.commands.focus();
      },
    }),
    [editor]
  );

  const [eqOpen, setEqOpen] = useState(false);
  const [eqInput, setEqInput] = useState("");

  const insertEquation = () => {
    if (!editor || locked) return;
    setEqInput("");
    setEqOpen(true);
  };

  const confirmEquation = () => {
    if (!editor || locked || !eqInput.trim()) {
      setEqOpen(false);
      return;
    }
    const clean = eqInput.trim();
    const isBlock = clean.length > 25 || clean.includes("\\frac") || clean.includes("\\sum");
    editor.chain().focus().insertContent(isBlock ? `<p>$$${clean}$$</p>` : `$${clean}$`).run();
    setEqOpen(false);
  };

  const inTable = editor?.isActive("table") ?? false;

  const [caseMenu, setCaseMenu] = useState<{ x: number; y: number } | null>(null);
  const [listMenu, setListMenu] = useState<{ kind: "ordered" | "bullet"; x: number; y: number } | null>(null);

  const applyOrderedStyle = (listStyleType: string) => {
    setListMenu(null);
    if (!editor || locked) return;
    if (!editor.isActive("orderedList")) {
      editor.chain().focus().toggleOrderedList().updateAttributes("orderedList", { listStyleType }).run();
    } else {
      editor.chain().focus().updateAttributes("orderedList", { listStyleType }).run();
    }
  };

  const applyBulletStyle = (listStyleType: string) => {
    setListMenu(null);
    if (!editor || locked) return;
    if (!editor.isActive("bulletList")) {
      editor.chain().focus().toggleBulletList().updateAttributes("bulletList", { listStyleType }).run();
    } else {
      editor.chain().focus().updateAttributes("bulletList", { listStyleType }).run();
    }
  };

  const applyCase = (mode: CaseMode) => {
    setCaseMenu(null);
    if (!editor || locked) return;
    const { from, to, empty } = editor.state.selection;
    if (empty) return;
    const { doc, schema } = editor.state;
    const pieces: Array<{ s: number; e: number; text: string; marks: readonly import("@tiptap/pm/model").Mark[] }> = [];
    doc.nodesBetween(from, to, (node, pos) => {
      if (node.isText && node.text) {
        const s = Math.max(from, pos);
        const e = Math.min(to, pos + node.nodeSize);
        pieces.push({ s, e, text: node.text.slice(s - pos, e - pos), marks: node.marks });
      }
    });
    const transform = makeCaseTransformer(mode);
    const changed = pieces.map((p) => ({ ...p, next: transform(p.text) }));
    const tr = editor.state.tr;
    for (const p of [...changed].reverse()) {
      if (p.next !== p.text) tr.replaceWith(p.s, p.e, schema.text(p.next, p.marks));
    }
    editor.view.dispatch(tr);
    editor.commands.focus();
  };

  const currentFont = (editor?.getAttributes("textStyle").fontFamily as string | undefined)?.replace(/["']/g, "") ?? "";
  const currentSize = String(parseFloat((editor?.getAttributes("textStyle").fontSize as string | undefined) ?? "") || "");
  const currentColor = (editor?.getAttributes("textStyle").color as string | undefined) ?? "";

  return (
    <div className="flex min-h-0 flex-1 flex-col overflow-hidden">
      {/* Word-style Ribbon Toolbar (wraps cleanly into 2 neat rows on laptop screens) */}
      <div className="flex shrink-0 flex-wrap items-center gap-1 border-b border-line bg-paper px-3 py-1.5">
        <button
          type="button"
          disabled={locked || !editor?.can().undo()}
          onClick={() => editor?.chain().focus().undo().run()}
          className={toolBtn}
          aria-label="Urungkan (Undo)"
          title="Urungkan (Ctrl+Z)"
        >
          <Undo2 className="h-3.5 w-3.5" />
        </button>
        <button
          type="button"
          disabled={locked || !editor?.can().redo()}
          onClick={() => editor?.chain().focus().redo().run()}
          className={toolBtn}
          aria-label="Ulangi (Redo)"
          title="Ulangi (Ctrl+Y)"
        >
          <Redo2 className="h-3.5 w-3.5" />
        </button>

        <span className="mx-1 h-4 w-px shrink-0 bg-line" aria-hidden="true" />

        <select
          aria-label="Jenis font"
          disabled={locked || !editor}
          value={currentFont}
          onChange={(e) => {
            if (!editor) return;
            if (e.target.value) editor.chain().focus().setFontFamily(e.target.value).run();
            else editor.chain().focus().unsetFontFamily().run();
          }}
          className="h-8 w-36 shrink-0 rounded border border-line bg-canvas px-2 text-xs text-ink focus:border-accent focus:outline-none disabled:opacity-40"
        >
          <option value="">Font bawaan</option>
          {FONT_BODY_OPTIONS.map((f) => (
            <option key={f} value={f}>{f}</option>
          ))}
        </select>
        <select
          aria-label="Ukuran font"
          disabled={locked || !editor}
          value={currentSize}
          onChange={(e) => {
            if (!editor) return;
            if (e.target.value) editor.chain().focus().setFontSize(`${e.target.value}pt`).run();
            else editor.chain().focus().unsetFontSize().run();
          }}
          className="h-8 w-20 shrink-0 rounded border border-line bg-canvas px-2 text-xs text-ink focus:border-accent focus:outline-none disabled:opacity-40"
        >
          <option value="">Ukuran</option>
          {FONT_SIZE_OPTIONS.map((pt) => (
            <option key={pt} value={String(pt)}>{pt} pt</option>
          ))}
        </select>

        <span className="mx-1 h-4 w-px shrink-0 bg-line" aria-hidden="true" />

        <select
          aria-label="Gaya paragraf"
          disabled={locked || !editor}
          value={
            editor?.isActive("heading", { level: 2 })
              ? "h2"
              : editor?.isActive("heading", { level: 3 })
                ? "h3"
                : editor?.isActive("heading", { level: 4 })
                  ? "h4"
                  : "p"
          }
          onChange={(e) => {
            if (!editor) return;
            const v = e.target.value;
            if (v === "p") editor.chain().focus().setParagraph().run();
            else if (v === "h2") editor.chain().focus().toggleHeading({ level: 2 }).run();
            else if (v === "h3") editor.chain().focus().toggleHeading({ level: 3 }).run();
            else if (v === "h4") editor.chain().focus().toggleHeading({ level: 4 }).run();
          }}
          className="h-7 rounded border border-line bg-canvas px-2 text-xs text-ink focus:border-accent focus:outline-none disabled:opacity-40"
        >
          <option value="p">Paragraf</option>
          <option value="h2">Sub-bab (H2)</option>
          <option value="h3">Sub-sub-bab (H3)</option>
          <option value="h4">Heading 4</option>
        </select>

        <span className="mx-1 h-4 w-px bg-line" aria-hidden="true" />

        <button
          type="button"
          disabled={locked || !editor}
          onClick={() => editor?.chain().focus().toggleBold().run()}
          className={`${toolBtn} ${editor?.isActive("bold") ? toolBtnActive : ""}`}
          aria-label="Tebal (Bold)"
          title="Tebal (Ctrl+B)"
        >
          <Bold className="h-3.5 w-3.5" />
        </button>
        <button
          type="button"
          disabled={locked || !editor}
          onClick={() => editor?.chain().focus().toggleItalic().run()}
          className={`${toolBtn} ${editor?.isActive("italic") ? toolBtnActive : ""}`}
          aria-label="Miring (Italic)"
          title="Miring (Ctrl+I)"
        >
          <Italic className="h-3.5 w-3.5" />
        </button>
        <button
          type="button"
          disabled={locked || !editor}
          onClick={() => editor?.chain().focus().toggleUnderline().run()}
          className={`${toolBtn} ${editor?.isActive("underline") ? toolBtnActive : ""}`}
          aria-label="Garis Bawah (Underline)"
          title="Garis Bawah (Ctrl+U)"
        >
          <UnderlineIcon className="h-3.5 w-3.5" />
        </button>
        <button
          type="button"
          disabled={locked || !editor}
          onClick={() => editor?.chain().focus().toggleSubscript().run()}
          className={`${toolBtn} ${editor?.isActive("subscript") ? toolBtnActive : ""}`}
          aria-label="Subscript (x₂)"
          title="Subscript (x₂)"
        >
          <SubIcon className="h-3.5 w-3.5" />
        </button>
        <button
          type="button"
          disabled={locked || !editor}
          onClick={() => editor?.chain().focus().toggleSuperscript().run()}
          className={`${toolBtn} ${editor?.isActive("superscript") ? toolBtnActive : ""}`}
          aria-label="Superscript (x²)"
          title="Superscript (x²)"
        >
          <SupIcon className="h-3.5 w-3.5" />
        </button>
        <label
          className={`${toolBtn} relative cursor-pointer ${locked ? "pointer-events-none opacity-40" : ""}`}
          title="Warna font"
        >
          <span className="flex flex-col items-center text-xs font-bold leading-none text-ink">
            A
            <span className="mt-0.5 h-1 w-4 rounded-sm" style={{ backgroundColor: currentColor || "#000000" }} />
          </span>
          <input
            type="color"
            aria-label="Warna font"
            value={/^#[0-9a-fA-F]{6}$/.test(currentColor) ? currentColor : "#000000"}
            onChange={(e) => editor?.chain().focus().setColor(e.target.value).run()}
            className="absolute inset-0 h-full w-full cursor-pointer opacity-0"
          />
        </label>
        <button
          type="button"
          disabled={locked || !editor}
          onClick={(e) => {
            const r = e.currentTarget.getBoundingClientRect();
            setCaseMenu((prev) => (prev ? null : { x: r.left, y: r.bottom + 4 }));
          }}
          className={toolBtn}
          aria-label="Ubah huruf besar/kecil"
          aria-haspopup="menu"
          aria-expanded={caseMenu !== null}
          title="Ubah huruf besar/kecil (Change Case)"
        >
          <CaseSensitive className="h-4 w-4" />
        </button>
        <button
          type="button"
          disabled={locked || !editor}
          onClick={() => editor?.chain().focus().unsetAllMarks().run()}
          className={toolBtn}
          aria-label="Hapus format teks"
          title="Hapus format teks (warna, font, ukuran, dll.)"
        >
          <RemoveFormatting className="h-3.5 w-3.5" />
        </button>

        <span className="mx-1 h-4 w-px bg-line" aria-hidden="true" />

        <button
          type="button"
          disabled={locked || !editor}
          onClick={() => editor?.chain().focus().setTextAlign("left").run()}
          className={`${toolBtn} ${editor?.isActive({ textAlign: "left" }) ? toolBtnActive : ""}`}
          aria-label="Rata Kiri"
          title="Rata Kiri"
        >
          <AlignLeft className="h-3.5 w-3.5" />
        </button>
        <button
          type="button"
          disabled={locked || !editor}
          onClick={() => editor?.chain().focus().setTextAlign("center").run()}
          className={`${toolBtn} ${editor?.isActive({ textAlign: "center" }) ? toolBtnActive : ""}`}
          aria-label="Rata Tengah"
          title="Rata Tengah"
        >
          <AlignCenter className="h-3.5 w-3.5" />
        </button>
        <button
          type="button"
          disabled={locked || !editor}
          onClick={() => editor?.chain().focus().setTextAlign("right").run()}
          className={`${toolBtn} ${editor?.isActive({ textAlign: "right" }) ? toolBtnActive : ""}`}
          aria-label="Rata Kanan"
          title="Rata Kanan"
        >
          <AlignRight className="h-3.5 w-3.5" />
        </button>
        <button
          type="button"
          disabled={locked || !editor}
          onClick={() => editor?.chain().focus().setTextAlign("justify").run()}
          className={`${toolBtn} ${editor?.isActive({ textAlign: "justify" }) ? toolBtnActive : ""}`}
          aria-label="Rata Kiri-Kanan (Justify)"
          title="Rata Kiri-Kanan"
        >
          <AlignJustify className="h-3.5 w-3.5" />
        </button>

        <span className="mx-1 h-4 w-px bg-line" aria-hidden="true" />

        <div className="inline-flex shrink-0 items-center">
          <button
            type="button"
            disabled={locked || !editor}
            onClick={() => editor?.chain().focus().toggleOrderedList().run()}
            className={`${toolBtn} rounded-r-none ${editor?.isActive("orderedList") ? toolBtnActive : ""}`}
            aria-label="Daftar Angka (1, 2, 3)"
            title="Daftar Angka (1, 2, 3)"
          >
            <ListOrdered className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            disabled={locked || !editor}
            onClick={(e) => {
              const r = e.currentTarget.getBoundingClientRect();
              setListMenu((prev) =>
                prev?.kind === "ordered" ? null : { kind: "ordered", x: r.left, y: r.bottom + 4 }
              );
            }}
            className="flex h-8 w-4 shrink-0 items-center justify-center rounded-r text-muted hover:bg-accent-soft hover:text-ink disabled:opacity-40"
            aria-label="Pilih gaya penomoran"
            title="Pilih gaya penomoran (1., a., A., i.)"
          >
            <ChevronDown className="h-3 w-3" />
          </button>
        </div>
        <div className="inline-flex shrink-0 items-center">
          <button
            type="button"
            disabled={locked || !editor}
            onClick={() => editor?.chain().focus().toggleBulletList().run()}
            className={`${toolBtn} rounded-r-none ${editor?.isActive("bulletList") ? toolBtnActive : ""}`}
            aria-label="Daftar Poin (Bullet)"
            title="Daftar Poin (Bullet)"
          >
            <List className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            disabled={locked || !editor}
            onClick={(e) => {
              const r = e.currentTarget.getBoundingClientRect();
              setListMenu((prev) =>
                prev?.kind === "bullet" ? null : { kind: "bullet", x: r.left, y: r.bottom + 4 }
              );
            }}
            className="flex h-8 w-4 shrink-0 items-center justify-center rounded-r text-muted hover:bg-accent-soft hover:text-ink disabled:opacity-40"
            aria-label="Pilih gaya bullet"
            title="Pilih gaya bullet (•, ○, ▪)"
          >
            <ChevronDown className="h-3 w-3" />
          </button>
        </div>
        <button
          type="button"
          disabled={locked || !editor?.can().sinkListItem("listItem")}
          onClick={() => editor?.chain().focus().sinkListItem("listItem").run()}
          className={toolBtn}
          aria-label="Tambah indentasi daftar (Tab)"
          title="Tambah indentasi daftar (Sub-poin)"
        >
          <IndentIncrease className="h-3.5 w-3.5" />
        </button>
        <button
          type="button"
          disabled={locked || !editor?.can().liftListItem("listItem")}
          onClick={() => editor?.chain().focus().liftListItem("listItem").run()}
          className={toolBtn}
          aria-label="Kurangi indentasi daftar (Shift+Tab)"
          title="Kurangi indentasi daftar"
        >
          <IndentDecrease className="h-3.5 w-3.5" />
        </button>

        <button
          type="button"
          disabled={locked || !editor}
          onClick={(e) => {
            const r = e.currentTarget.getBoundingClientRect();
            const attrs = editor?.isActive("heading")
              ? editor.getAttributes("heading")
              : (editor?.getAttributes("paragraph") ?? {});
            const currentAlign = editor?.isActive({ textAlign: "center" })
              ? "center"
              : editor?.isActive({ textAlign: "right" })
                ? "right"
                : editor?.isActive({ textAlign: "justify" })
                  ? "justify"
                  : "left";
            setAlignInput(currentAlign);
            setIndentLeftInput(String(Number(attrs.indentLeft) || 0));
            setIndentRightInput(String(Number(attrs.indentRight) || 0));
            setSpecialInput((attrs.specialIndent as SpecialIndent) || "none");
            setSpecialByInput(String(Number(attrs.specialBy) || 1.27));
            setSpaceBeforeInput(String(Number(attrs.spaceBefore) || 0));
            setSpaceAfterInput(String(Number(attrs.spaceAfter) || 0));
            const ls = Number(attrs.lineSpacing) || 1.5;
            if (ls === 1 || ls === 1.15 || ls === 1.5 || ls === 2) {
              setLineSpacingMode(String(ls));
            } else {
              setLineSpacingMode("multiple");
            }
            setLineSpacingAt(String(ls));
            setIndentMenu((prev) => (prev ? null : { x: r.left, y: r.bottom + 4 }));
          }}
          className={`inline-flex h-8 shrink-0 items-center gap-1 rounded px-2 text-xs font-medium text-muted hover:bg-accent-soft hover:text-ink disabled:opacity-40 ${indentMenu ? toolBtnActive : ""}`}
          aria-label="Pengaturan Paragraf: Indents & Spacing"
          title="Paragraf (Indents & Spacing)"
        >
          <SlidersHorizontal className="h-3.5 w-3.5" />
          <span className="hidden md:inline">Paragraf</span>
        </button>

        <span className="mx-1 h-4 w-px bg-line" aria-hidden="true" />

        <button
          type="button"
          disabled={locked || !editor}
          onClick={() => editor?.chain().focus().insertTable({ rows: 3, cols: 3, withHeaderRow: true }).run()}
          className={toolBtn}
          aria-label="Sisipkan Tabel 3x3"
          title="Sisipkan Tabel"
        >
          <TableIcon className="h-3.5 w-3.5" />
        </button>
        {inTable ? (
          <>
            <button
              type="button"
              disabled={locked}
              onClick={() => editor?.chain().focus().addRowAfter().run()}
              className="inline-flex h-7 items-center gap-0.5 rounded px-1.5 text-[11px] text-ink hover:bg-accent-soft"
              title="Tambah baris di bawah"
            >
              <Plus className="h-3 w-3" /> Baris
            </button>
            <button
              type="button"
              disabled={locked}
              onClick={() => editor?.chain().focus().addColumnAfter().run()}
              className="inline-flex h-7 items-center gap-0.5 rounded px-1.5 text-[11px] text-ink hover:bg-accent-soft"
              title="Tambah kolom di kanan"
            >
              <Plus className="h-3 w-3" /> Kolom
            </button>
            <button
              type="button"
              disabled={locked}
              onClick={() => editor?.chain().focus().deleteTable().run()}
              className="inline-flex h-7 items-center gap-0.5 rounded px-1.5 text-[11px] text-red-700 hover:bg-red-50"
              title="Hapus tabel"
            >
              <Trash2 className="h-3 w-3" />
            </button>
          </>
        ) : null}

        <button
          type="button"
          disabled={locked || !editor}
          onClick={insertEquation}
          className={toolBtn}
          aria-label="Sisipkan Rumus Matematika"
          title="Sisipkan Rumus Matematika (Word Equation)"
        >
          <Sigma className="h-3.5 w-3.5" />
        </button>

        <button
          type="button"
          disabled={locked}
          onClick={onImportCsvClick}
          className={toolBtn}
          aria-label="Import tabel CSV"
          title="Import tabel CSV"
        >
          <FileText className="h-3.5 w-3.5" />
        </button>
      </div>

      {caseMenu ? (
        <>
          <div className="fixed inset-0 z-40" onClick={() => setCaseMenu(null)} aria-hidden="true" />
          <div
            role="menu"
            className="fixed z-50 w-52 rounded-md border border-line bg-paper py-1 shadow-lg"
            style={{ left: caseMenu.x, top: caseMenu.y }}
          >
            {CASE_OPTIONS.map((opt) => (
              <button
                key={opt.mode}
                type="button"
                role="menuitem"
                onClick={() => applyCase(opt.mode)}
                className="block w-full px-4 py-1.5 text-left text-sm text-ink hover:bg-accent-soft"
              >
                {opt.label}
              </button>
            ))}
          </div>
        </>
      ) : null}

      {listMenu ? (
        <>
          <div className="fixed inset-0 z-40" onClick={() => setListMenu(null)} aria-hidden="true" />
          <div
            role="menu"
            className="fixed z-50 w-48 rounded-md border border-line bg-paper py-1 shadow-lg"
            style={{ left: listMenu.x, top: listMenu.y }}
          >
            {listMenu.kind === "ordered"
              ? NUMBERING_STYLES.map((opt) => (
                  <button
                    key={opt.value}
                    type="button"
                    role="menuitem"
                    onClick={() => applyOrderedStyle(opt.value)}
                    className="block w-full px-3.5 py-1.5 text-left text-xs text-ink hover:bg-accent-soft"
                  >
                    {opt.label}
                  </button>
                ))
              : BULLET_STYLES.map((opt) => (
                  <button
                    key={opt.value}
                    type="button"
                    role="menuitem"
                    onClick={() => applyBulletStyle(opt.value)}
                    className="block w-full px-3.5 py-1.5 text-left text-xs text-ink hover:bg-accent-soft"
                  >
                    {opt.label}
                  </button>
                ))}
          </div>
        </>
      ) : null}

      {eqOpen ? (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-ink/40 p-4">
          <div className="w-full max-w-md rounded-xl border border-line bg-paper p-5 shadow-pop">
            <h3 className="text-sm font-semibold text-ink">Sisipkan Rumus Matematika</h3>
            <p className="mt-1 text-xs text-muted">
              Tulis rumus LaTeX/Unicode (otomatis menjadi Word Equation saat ekspor .docx).
            </p>
            <input
              type="text"
              autoFocus
              value={eqInput}
              onChange={(e) => setEqInput(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter") { e.preventDefault(); confirmEquation(); }
                if (e.key === "Escape") setEqOpen(false);
              }}
              placeholder="Contoh: Y = a + bX atau \frac{n}{N}"
              className="mt-3 min-h-10 w-full rounded-md border border-line bg-canvas px-3 font-mono text-sm text-ink focus:border-accent focus:outline-none"
            />
            {eqInput.trim() ? (
              <div className="mt-3 rounded-md border border-line bg-canvas px-3 py-2 text-center font-serif text-base italic text-ink">
                {eqInput.trim()}
              </div>
            ) : null}
            <div className="mt-4 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setEqOpen(false)}
                className="rounded-md border border-line px-3 py-1.5 text-xs font-medium text-muted hover:text-ink"
              >
                Batal
              </button>
              <button
                type="button"
                onClick={confirmEquation}
                className="rounded-md bg-ink px-4 py-1.5 text-xs font-semibold text-white hover:bg-accent"
              >
                Sisipkan
              </button>
            </div>
          </div>
        </div>
      ) : null}

      {indentMenu ? (
        <>
          <div className="fixed inset-0 z-40" onClick={() => setIndentMenu(null)} aria-hidden="true" />
          <div
            role="dialog"
            aria-label="Pengaturan Paragraf: Indents and Spacing"
            className="fixed z-50 w-[360px] max-w-[94vw] rounded-lg border border-line bg-paper p-4 shadow-pop"
            style={{ left: Math.min(indentMenu.x, window.innerWidth - 380), top: indentMenu.y }}
          >
            <h4 className="border-b border-line pb-2 text-xs font-bold uppercase tracking-wider text-ink">
              Paragraf · Indents and Spacing
            </h4>

            {/* General */}
            <div className="mt-3">
              <p className="mb-1.5 text-[11px] font-bold uppercase tracking-wide text-muted">General</p>
              <label className="flex items-center justify-between gap-3 text-xs font-medium text-ink">
                <span>Alignment</span>
                <select
                  value={alignInput}
                  onChange={(e) => setAlignInput(e.target.value as "left" | "center" | "right" | "justify")}
                  className="h-8 w-44 rounded border border-line bg-canvas px-2 text-xs text-ink focus:border-accent focus:outline-none"
                >
                  <option value="left">Left</option>
                  <option value="center">Centered</option>
                  <option value="right">Right</option>
                  <option value="justify">Justified</option>
                </select>
              </label>
            </div>

            {/* Indentation */}
            <div className="mt-3 border-t border-line pt-3">
              <p className="mb-2 text-[11px] font-bold uppercase tracking-wide text-muted">Indentation</p>
              <div className="grid grid-cols-2 gap-2.5">
                <label className="block space-y-1 text-xs font-medium text-ink">
                  <span>Left (cm)</span>
                  <input
                    type="number"
                    step="0.1"
                    min="0"
                    max="10"
                    value={indentLeftInput}
                    onChange={(e) => setIndentLeftInput(e.target.value)}
                    className="h-8 w-full rounded border border-line bg-canvas px-2 text-xs text-ink focus:border-accent focus:outline-none"
                  />
                </label>
                <label className="block space-y-1 text-xs font-medium text-ink">
                  <span>Right (cm)</span>
                  <input
                    type="number"
                    step="0.1"
                    min="0"
                    max="10"
                    value={indentRightInput}
                    onChange={(e) => setIndentRightInput(e.target.value)}
                    className="h-8 w-full rounded border border-line bg-canvas px-2 text-xs text-ink focus:border-accent focus:outline-none"
                  />
                </label>
                <label className="block space-y-1 text-xs font-medium text-ink">
                  <span>Special</span>
                  <select
                    value={specialInput}
                    onChange={(e) => setSpecialInput(e.target.value as SpecialIndent)}
                    className="h-8 w-full rounded border border-line bg-canvas px-1.5 text-xs text-ink focus:border-accent focus:outline-none"
                  >
                    <option value="none">(none)</option>
                    <option value="first-line">First line</option>
                    <option value="hanging">Hanging</option>
                  </select>
                </label>
                <label className="block space-y-1 text-xs font-medium text-ink">
                  <span>By (cm)</span>
                  <input
                    type="number"
                    step="0.1"
                    min="0"
                    max="5"
                    disabled={specialInput === "none"}
                    value={specialByInput}
                    onChange={(e) => setSpecialByInput(e.target.value)}
                    className="h-8 w-full rounded border border-line bg-canvas px-2 text-xs text-ink focus:border-accent focus:outline-none disabled:opacity-50"
                  />
                </label>
              </div>
            </div>

            {/* Spacing */}
            <div className="mt-3 border-t border-line pt-3">
              <p className="mb-2 text-[11px] font-bold uppercase tracking-wide text-muted">Spacing</p>
              <div className="grid grid-cols-2 gap-2.5">
                <label className="block space-y-1 text-xs font-medium text-ink">
                  <span>Before (pt)</span>
                  <input
                    type="number"
                    step="1"
                    min="0"
                    max="72"
                    value={spaceBeforeInput}
                    onChange={(e) => setSpaceBeforeInput(e.target.value)}
                    className="h-8 w-full rounded border border-line bg-canvas px-2 text-xs text-ink focus:border-accent focus:outline-none"
                  />
                </label>
                <label className="block space-y-1 text-xs font-medium text-ink">
                  <span>After (pt)</span>
                  <input
                    type="number"
                    step="1"
                    min="0"
                    max="72"
                    value={spaceAfterInput}
                    onChange={(e) => setSpaceAfterInput(e.target.value)}
                    className="h-8 w-full rounded border border-line bg-canvas px-2 text-xs text-ink focus:border-accent focus:outline-none"
                  />
                </label>
                <label className="block space-y-1 text-xs font-medium text-ink">
                  <span>Line spacing</span>
                  <select
                    value={lineSpacingMode}
                    onChange={(e) => {
                      const val = e.target.value;
                      setLineSpacingMode(val);
                      if (val !== "multiple") setLineSpacingAt(val);
                    }}
                    className="h-8 w-full rounded border border-line bg-canvas px-1.5 text-xs text-ink focus:border-accent focus:outline-none"
                  >
                    <option value="1">Single</option>
                    <option value="1.15">1.15 lines</option>
                    <option value="1.5">1.5 lines</option>
                    <option value="2">Double</option>
                    <option value="multiple">Multiple</option>
                  </select>
                </label>
                <label className="block space-y-1 text-xs font-medium text-ink">
                  <span>At</span>
                  <input
                    type="number"
                    step="0.05"
                    min="0.5"
                    max="5"
                    disabled={lineSpacingMode !== "multiple"}
                    value={lineSpacingAt}
                    onChange={(e) => setLineSpacingAt(e.target.value)}
                    className="h-8 w-full rounded border border-line bg-canvas px-2 text-xs text-ink focus:border-accent focus:outline-none disabled:opacity-50"
                  />
                </label>
              </div>
            </div>

            {/* Preview */}
            <div className="mt-3 border-t border-line pt-2.5">
              <p className="mb-1 text-[11px] font-bold uppercase tracking-wide text-muted">Preview</p>
              <div className="overflow-hidden rounded border border-line bg-canvas p-2 text-[10px] text-muted">
                <p className="truncate opacity-50">Previous Paragraph Previous Paragraph Previous Paragraph</p>
                <p
                  className="my-1 font-medium text-ink"
                  style={{
                    textAlign: alignInput,
                    marginLeft: `${(parseFloat(indentLeftInput) || 0) * 10 + (specialInput === "hanging" ? (parseFloat(specialByInput) || 1.27) * 10 : 0)}px`,
                    marginRight: `${(parseFloat(indentRightInput) || 0) * 10}px`,
                    textIndent:
                      specialInput === "first-line"
                        ? `${(parseFloat(specialByInput) || 1.27) * 10}px`
                        : specialInput === "hanging"
                          ? `-${(parseFloat(specialByInput) || 1.27) * 10}px`
                          : "0px",
                    marginTop: `${Math.min(12, parseFloat(spaceBeforeInput) || 0)}px`,
                    marginBottom: `${Math.min(12, parseFloat(spaceAfterInput) || 0)}px`,
                    lineHeight: parseFloat(lineSpacingAt) || 1.5,
                  }}
                >
                  Contoh paragraf aktif yang akan mengikuti pengaturan indentasi dan spasi baris.
                </p>
                <p className="truncate opacity-50">Following Paragraph Following Paragraph Following Paragraph</p>
              </div>
            </div>

            <div className="mt-3.5 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setIndentMenu(null)}
                className="rounded border border-line px-3 py-1.5 text-xs font-medium text-muted hover:text-ink"
              >
                Batal
              </button>
              <button
                type="button"
                onClick={() => {
                  const left = Math.max(0, parseFloat(indentLeftInput) || 0);
                  const right = Math.max(0, parseFloat(indentRightInput) || 0);
                  const by = Math.max(0, parseFloat(specialByInput) || 1.27);
                  const before = Math.max(0, parseFloat(spaceBeforeInput) || 0);
                  const after = Math.max(0, parseFloat(spaceAfterInput) || 0);
                  const ls = Math.max(0.5, parseFloat(lineSpacingAt) || 1.5);
                  const nodeType = editor?.isActive("heading") ? "heading" : "paragraph";
                  editor
                    ?.chain()
                    .focus()
                    .setTextAlign(alignInput)
                    .updateAttributes(nodeType, {
                      indentLeft: left,
                      indentRight: right,
                      specialIndent: specialInput,
                      specialBy: by,
                      spaceBefore: before,
                      spaceAfter: after,
                      lineSpacing: ls,
                    })
                    .run();
                  setActiveParaIndent({ left, right });
                  setIndentMenu(null);
                }}
                className="rounded bg-ink px-4 py-1.5 text-xs font-semibold text-white hover:bg-accent"
              >
                OK
              </button>
            </div>
          </div>
        </>
      ) : null}

      {/* Horizontal Ruler */}
      <WorkspaceRuler
        paperWidthPx={paper.widthPx}
        marginLeftCm={margins.left}
        marginRightCm={margins.right}
        indentLeftCm={activeParaIndent.left}
        indentRightCm={activeParaIndent.right}
        onChangeMargin={onChangeMargin}
      />

      {/* Editor Canvas — continuous scroll with visual paper-sheet page breaks */}
      <div
        ref={scrollRef}
        onScroll={recalcPages}
        className="flex-1 overflow-y-auto bg-canvas scroll-smooth"
        style={fontFamily ? { fontFamily } : undefined}
      >
        <div
          ref={sheetRef}
          className="relative mx-auto my-6 bg-paper shadow-[0_0_0_1px_var(--line),0_8px_24px_-12px_rgb(32_58_50/0.25)]"
          style={{
            maxWidth: `${paper.widthPx}px`,
            minHeight: `${paper.heightPx}px`,
            paddingTop: `${Math.round(margins.top * 37.8)}px`,
            paddingRight: `${Math.round(margins.right * 37.8)}px`,
            paddingBottom: `${Math.round(margins.bottom * 37.8)}px`,
            paddingLeft: `${Math.round(margins.left * 37.8)}px`,
          }}
        >
          {/* Garis Batas Halaman & Nomor Halaman Visual */}
          {Array.from({ length: pageInfo.total }, (_, idx) => {
            const pageNum = idx + 1;
            const boundaryTop = (idx + 1) * paper.heightPx;
            const isTop = pageNumberPosition.startsWith("top");
            const numTopPx = isTop
              ? idx * paper.heightPx + 14
              : boundaryTop - 10;
            const alignCls = pageNumberPosition.endsWith("right")
              ? "right-6 text-right"
              : pageNumberPosition.endsWith("left")
                ? "left-6 text-left"
                : "left-1/2 -translate-x-1/2 text-center";
            return (
              <div key={pageNum} aria-hidden="true" className="pointer-events-none">
                {idx < pageInfo.total - 1 ? (
                  <div
                    className="absolute inset-x-0 z-10 border-b border-dashed border-line/80"
                    style={{ top: `${boundaryTop}px` }}
                  />
                ) : null}
                {pageNumberPosition !== "none" ? (
                  <span
                    className={`absolute z-10 rounded bg-paper/95 px-1.5 font-serif text-[11px] font-medium tabular-nums text-muted ${alignCls}`}
                    style={{ top: `${numTopPx}px` }}
                  >
                    Hal. {pageNum}
                  </span>
                ) : null}
              </div>
            );
          })}

          {fullScrollSections && fullScrollSections.length > 0 ? (
            <div>
              {fullScrollSections.map((sec, idx) => {
                const isNewChapter = idx === 0 || fullScrollSections[idx - 1].chapterNumber !== sec.chapterNumber;
                const isActive = sec.subId === activeSubId;
                return (
                  <section
                    key={sec.subId}
                    id={`section-${sec.subId}`}
                    onClick={() => {
                      if (!isActive && onSelectSubchapter) {
                        onSelectSubchapter(sec.subId);
                      }
                    }}
                    className={`${isNewChapter && idx > 0 ? "mt-12 border-t-2 border-dashed border-line pt-10" : "mb-8"} ${
                      isActive
                        ? "border-l-2 border-accent pl-3"
                        : "cursor-pointer rounded border-l-2 border-transparent pl-3 transition-colors hover:border-line"
                    }`}
                  >
                    {isNewChapter ? (
                      <h2 className="mb-8 text-center text-base font-bold uppercase leading-relaxed tracking-wide text-ink sm:text-lg">
                        BAB {toRomanNumeral(sec.chapterNumber)}<br />{normalizeChapterTitle(sec.chapterTitle).toUpperCase()}
                      </h2>
                    ) : null}
                    <div className="mb-3 flex items-center justify-between gap-2">
                      <h3 className="text-sm font-bold text-ink sm:text-base">
                        {sec.subId} {sec.subTitle}
                      </h3>
                      {sec.isLocked ? (
                        <span className="inline-flex items-center gap-1 rounded border border-amber-200 bg-amber-50 px-2 py-0.5 text-[11px] font-medium text-amber-800">
                          <Lock className="h-3 w-3" /> Terkunci
                        </span>
                      ) : isActive ? (
                        <span className="rounded bg-accent-soft px-2 py-0.5 text-[11px] font-semibold text-accent">
                          Aktif
                        </span>
                      ) : null}
                    </div>
                    {isActive ? (
                      <>
                        {locked ? (
                          <p className="mb-3 flex items-center gap-2 rounded-md border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-800">
                            <Lock className="h-3.5 w-3.5" /> Bagian ini terkunci. Buka kunci lewat daftar isi untuk mengedit.
                          </p>
                        ) : null}
                        <EditorContent editor={editor} />
                      </>
                    ) : (
                      <div
                        className="font-serif text-[17px] leading-[1.85] text-ink [&_ol]:list-decimal [&_ol]:pl-6 [&_p]:my-2 [&_table]:my-3 [&_table]:w-full [&_table]:border-collapse [&_td]:h-8 [&_td]:border [&_td]:border-line [&_td]:px-2 [&_td]:py-1 [&_th]:h-8 [&_th]:border [&_th]:border-line [&_th]:bg-accent-soft [&_th]:px-2 [&_th]:py-1 [&_th]:text-left [&_ul]:list-disc [&_ul]:pl-6"
                        dangerouslySetInnerHTML={{ __html: sec.html }}
                      />
                    )}
                  </section>
                );
              })}
            </div>
          ) : (
            <>
              {header}
              <EditorContent editor={editor} />
            </>
          )}
        </div>
      </div>

      {/* Word-style Status Bar */}
      <div className="flex h-7 shrink-0 items-center justify-between border-t border-line bg-paper px-4 text-[11px] text-muted">
        <div className="flex items-center gap-3">
          <span>Halaman {pageInfo.current} dari {pageInfo.total}</span>
          <span aria-hidden="true">·</span>
          <span>{pageInfo.words} kata</span>
        </div>
        <span>Kertas: {paper.label}</span>
      </div>
    </div>
  );
});
