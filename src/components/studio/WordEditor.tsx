"use client";

import { forwardRef, useEffect, useImperativeHandle, useRef, useState } from "react";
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
} from "lucide-react";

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

interface WordEditorProps {
  locked: boolean;
  placeholder?: string;
  fontFamily?: string;
  paperSize?: string;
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
  { locked, placeholder = "Mulai tulis konten bab di sini…", fontFamily, paperSize, onDirty, onSelectionChange, onImportCsvClick, header },
  ref
) {
  const paper = getPaperDimensions(paperSize);
  const scrollRef = useRef<HTMLDivElement>(null);
  const sheetRef = useRef<HTMLDivElement>(null);
  const [pageInfo, setPageInfo] = useState({ current: 1, total: 1, words: 0 });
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

      {/* Editor Canvas — continuous scroll with visual paper-sheet page breaks */}
      <div
        ref={scrollRef}
        onScroll={recalcPages}
        className="flex-1 overflow-y-auto bg-canvas scroll-smooth"
        style={fontFamily ? { fontFamily } : undefined}
      >
        <div
          ref={sheetRef}
          className="mx-auto my-6 bg-paper px-10 py-12 shadow-[0_0_0_1px_var(--line),0_8px_24px_-12px_rgb(32_58_50/0.25)] sm:px-16 lg:px-20"
          style={{
            maxWidth: `${paper.widthPx}px`,
            minHeight: `${paper.heightPx}px`,
            backgroundImage: `repeating-linear-gradient(to bottom, transparent 0px, transparent ${paper.heightPx - 2}px, var(--line) ${paper.heightPx - 2}px, var(--canvas) ${paper.heightPx}px, var(--canvas) ${paper.heightPx + 18}px, var(--line) ${paper.heightPx + 18}px, var(--line) ${paper.heightPx + 20}px)`,
            backgroundSize: `100% ${paper.heightPx + 20}px`,
          }}
        >
          {header}
          <EditorContent editor={editor} />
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
