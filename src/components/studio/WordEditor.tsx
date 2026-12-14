"use client";

import {
  forwardRef,
  useEffect,
  useImperativeHandle,
  useRef,
  useState,
} from "react";
import { useEditor, EditorContent } from "@tiptap/react";
import { academicTextToHtml } from "@/lib/rich-text";
import StarterKit from "@tiptap/starter-kit";
import TextAlign from "@tiptap/extension-text-align";
import Placeholder from "@tiptap/extension-placeholder";
import {
  TextStyle,
  Color,
  FontFamily,
  FontSize,
} from "@tiptap/extension-text-style";
import Subscript from "@tiptap/extension-subscript";
import Superscript from "@tiptap/extension-superscript";
import { FONT_BODY_OPTIONS, FONT_SIZE_OPTIONS } from "@/lib/preferences";
import { TableRow } from "@tiptap/extension-table-row";
import { TableCell } from "@tiptap/extension-table-cell";
import { TableHeader } from "@tiptap/extension-table-header";
import {
  Bold,
  Italic,
  Underline as UnderlineIcon,
  Strikethrough,
  Highlighter,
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
  Plus,
  Minus,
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
  Image as ImageIcon,
  BarChart3,
  Search,
  SeparatorHorizontal,
  Captions,
} from "lucide-react";
import { WorkspaceRuler } from "./WorkspaceRuler";
import { normalizeChapterTitle, toRomanNumeral } from "@/lib/project-store";
import { findNextMatch, findPrevMatch } from "@/lib/p2p3-pure";
import {
  AcademicImage,
  AcademicTable,
  buildChartDataUrl,
  BULLET_STYLES,
  CASE_OPTIONS,
  HIGHLIGHT_COLORS,
  isMarkdownTableText,
  makeCaseTransformer,
  NUMBERING_STYLES,
  ParagraphIndent,
  sanitizePastedHtmlTable,
  StyledBulletList,
  StyledOrderedList,
  TextHighlight,
  tsvToHtmlTable,
  type CaseMode,
  type SpecialIndent,
} from "./word-editor-extensions";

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
  landscape?: boolean;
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
  header?: React.ReactNode;
}

function getPaperDimensions(paperSize?: string): {
  label: string;
  widthPx: number;
  heightPx: number;
} {
  const name = (paperSize || "A4").toLowerCase();
  if (name.includes("f4") || name.includes("folio")) {
    return { label: "F4 / Folio", widthPx: 813, heightPx: 1247 };
  }
  if (name.includes("letter")) {
    return { label: "Letter", widthPx: 816, heightPx: 1056 };
  }
  return { label: "A4", widthPx: 794, heightPx: 1123 };
}

/** Preview sheet follows the active subchapter orientation, like DOCX sections. */
export function sheetDimensions(
  paper: { widthPx: number; heightPx: number },
  landscape: boolean
): { widthPx: number; heightPx: number } {
  return landscape
    ? { widthPx: paper.heightPx, heightPx: paper.widthPx }
    : { widthPx: paper.widthPx, heightPx: paper.heightPx };
}

const toolBtn =
  "flex h-11 min-w-11 shrink-0 items-center justify-center rounded px-1.5 text-muted hover:bg-accent-soft hover:text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent focus-visible:ring-offset-2 disabled:opacity-40 sm:h-7 sm:min-w-7";
const toolBtnActive = "bg-accent-soft text-ink font-semibold";

/** Concatenate text nodes with a newline and remember each node's PM position. */
export function collectSearchText(editor: {
  state: {
    doc: {
      descendants: (
        cb: (node: { isText: boolean; text?: string }, pos: number) => void
      ) => void;
    };
  };
}): { text: string; map: Array<{ flatStart: number; pmPos: number }> } {
  const chunks: string[] = [];
  const map: Array<{ flatStart: number; pmPos: number }> = [];
  let length = 0;
  editor.state.doc.descendants((node, pos) => {
    if (node.isText && node.text) {
      map.push({ flatStart: length, pmPos: pos });
      chunks.push(node.text);
      length += node.text.length;
      chunks.push("\n");
      length += 1;
    }
  });
  return { text: chunks.join(""), map };
}

export function toPmRange(
  flatIndex: number,
  map: Array<{ flatStart: number; pmPos: number }>,
  length = 0
): { from: number; to: number } | null {
  let current: { flatStart: number; pmPos: number } | null = null;
  for (const entry of map) {
    if (entry.flatStart <= flatIndex) current = entry;
    else break;
  }
  if (!current) return null;
  const offset = flatIndex - current.flatStart;
  return {
    from: current.pmPos + offset,
    to: current.pmPos + offset + length,
  };
}

/** Map a PM position back to flat text offset so next/prev resume correctly. */
export function searchFromPos(
  _text: string,
  map: Array<{ flatStart: number; pmPos: number }>,
  pmPos: number
): number {
  let best = 0;
  for (const entry of map) {
    if (entry.pmPos <= pmPos) best = entry.flatStart + (pmPos - entry.pmPos);
    else break;
  }
  return Math.max(0, best);
}

export const WordEditor = forwardRef<WordEditorHandle, WordEditorProps>(
  function WordEditor(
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
      header,
    },
    ref
  ) {
    const paper = getPaperDimensions(paperSize);
    const scrollRef = useRef<HTMLDivElement>(null);
    const sheetRef = useRef<HTMLDivElement>(null);
    const recalcTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
    useEffect(() => {
      return () => {
        if (recalcTimerRef.current) clearTimeout(recalcTimerRef.current);
      };
    }, []);
    // ponytail: skala margin kertas ke lebar kanvas agar simetris di layar sempit; desktop tetap 1:1.
    const [canvasW, setCanvasW] = useState(0);
    useEffect(() => {
      const el = scrollRef.current;
      if (!el) return;
      const ro = new ResizeObserver(([e]) => setCanvasW(e.contentRect.width));
      ro.observe(el);
      return () => ro.disconnect();
    }, []);
    // Preview kertas mengikuti orientasi sub-bab aktif, sama seperti section DOCX.
    const activeLandscape =
      fullScrollSections?.find((sec) => sec.subId === activeSubId)?.landscape ??
      false;
    const sheetDims = sheetDimensions(paper, activeLandscape);
    const fitScale = canvasW > 0 ? Math.min(1, canvasW / sheetDims.widthPx) : 1;
    const pageHeightPx = sheetDims.heightPx * fitScale;
    const [pageInfo, setPageInfo] = useState({
      current: 1,
      total: 1,
      words: 0,
    });
    const [zoom, setZoom] = useState(100);
    const [tablePicker, setTablePicker] = useState<{
      x: number;
      y: number;
    } | null>(null);
    const [tableHover, setTableHover] = useState<{ r: number; c: number }>({
      r: 3,
      c: 3,
    });
    const [highlightMenu, setHighlightMenu] = useState<{
      x: number;
      y: number;
    } | null>(null);
    const [chartOpen, setChartOpen] = useState(false);
    const [chartTitle, setChartTitle] = useState("Distribusi Data Penelitian");
    const [chartKind, setChartKind] = useState<"bar" | "line">("bar");
    const [chartData, setChartData] = useState(
      "2022, 42\n2023, 68\n2024, 85\n2025, 94"
    );
    const [findOpen, setFindOpen] = useState(false);
    const [findQuery, setFindQuery] = useState("");
    const [replaceQuery, setReplaceQuery] = useState("");
    const imageInputRef = useRef<HTMLInputElement>(null);
    const editorInstanceRef = useRef<ReturnType<typeof useEditor>>(null);
    const [indentMenu, setIndentMenu] = useState<{
      x: number;
      y: number;
    } | null>(null);
    const [indentLeftInput, setIndentLeftInput] = useState("0");
    const [indentRightInput, setIndentRightInput] = useState("0");
    const [specialInput, setSpecialInput] = useState<SpecialIndent>("none");
    const [specialByInput, setSpecialByInput] = useState("1.27");
    const [alignInput, setAlignInput] = useState<
      "left" | "center" | "right" | "justify"
    >("left");
    const [spaceBeforeInput, setSpaceBeforeInput] = useState("0");
    const [spaceAfterInput, setSpaceAfterInput] = useState("0");
    const [lineSpacingMode, setLineSpacingMode] = useState<string>("1.5");
    const [lineSpacingAt, setLineSpacingAt] = useState("1.5");
    const [activeParaIndent, setActiveParaIndent] = useState<{
      left: number;
      right: number;
    }>({ left: 0, right: 0 });
    const editor = useEditor({
      immediatelyRender: false,
      shouldRerenderOnTransaction: false,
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
        TextHighlight,
        AcademicImage,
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
        AcademicTable.configure({
          resizable: true,
        }),
        TableRow,
        TableHeader,
        TableCell,
      ],
      editorProps: {
        attributes: {
          class:
            "min-h-[120px] w-full bg-transparent font-serif text-[17px] leading-[1.85] text-ink outline-none [&_h2]:mb-4 [&_h2]:text-center [&_h2]:text-base [&_h2]:font-bold [&_h3]:mb-3 [&_h3]:text-sm [&_h3]:font-bold [&_h4]:mb-2 [&_h4]:text-sm [&_h4]:font-semibold [&_ol]:list-decimal [&_ol]:pl-6 [&_p]:my-2 [&_p]:text-justify [&_table]:my-3 [&_table]:w-full [&_table]:border-collapse [&_td]:border [&_td]:border-line [&_td]:px-2 [&_td]:py-1 [&_td.selectedCell]:bg-accent-soft/70 [&_th]:border [&_th]:border-line [&_th]:bg-accent-soft [&_th]:px-2 [&_th]:py-1 [&_th]:text-left [&_th]:font-semibold [&_th.selectedCell]:bg-accent-soft [&_ul]:list-disc [&_ul]:pl-6 [&_.tableWrapper]:overflow-x-auto [&_table[data-landscape]]:min-w-[820px]",
          role: "textbox",
          "aria-multiline": "true",
          "aria-label": "Konten sub-bab",
        },
        handlePaste: (_view, event) => {
          if (locked) return true;
          const ed = editorInstanceRef.current;
          if (!ed) return false;
          const html = event.clipboardData?.getData("text/html") || "";
          if (/<table[\s>]/i.test(html)) {
            const cleanTable = sanitizePastedHtmlTable(html);
            if (cleanTable) {
              event.preventDefault();
              ed.chain().focus().insertContent(cleanTable).run();
              return true;
            }
            return false;
          }
          const plain = event.clipboardData?.getData("text/plain");
          if (!plain) return false;
          if (isMarkdownTableText(plain)) {
            event.preventDefault();
            ed.chain().focus().insertContent(academicTextToHtml(plain)).run();
            return true;
          }
          const tsvHtml = tsvToHtmlTable(plain);
          if (tsvHtml) {
            event.preventDefault();
            ed.chain().focus().insertContent(tsvHtml).run();
            return true;
          }
          event.preventDefault();
          if (plain.includes("\n")) {
            ed.chain().focus().insertContent(academicTextToHtml(plain)).run();
          } else {
            ed.chain().focus().insertContent(plain).run();
          }
          return true;
        },
      },
      onUpdate: () => {
        onDirty();
      },
      onSelectionUpdate: ({ editor: ed }) => {
        const { from, to } = ed.state.selection;
        const text =
          from !== to ? ed.state.doc.textBetween(from, to, "\n").trim() : "";
        onSelectionChange(text);
        const attrs = ed.getAttributes("paragraph");
        setActiveParaIndent({
          left: Number(attrs.indentLeft) || 0,
          right: Number(attrs.indentRight) || 0,
        });
      },
    });

    useEffect(() => {
      editorInstanceRef.current = editor;
      if (editor) {
        editor.setEditable(!locked);
      }
    }, [editor, locked]);

    const recalcPages = () => {
      const scroller = scrollRef.current;
      const sheet = sheetRef.current;
      if (!scroller || !sheet) return;
      const totalHeight = Math.max(sheet.scrollHeight, sheetDims.heightPx);
      const total = Math.max(1, Math.ceil(totalHeight / sheetDims.heightPx));
      const current = Math.min(
        total,
        Math.max(
          1,
          Math.floor(
            (scroller.scrollTop + sheetDims.heightPx * 0.35) /
              sheetDims.heightPx
          ) + 1
        )
      );
      const activeText = editor?.getText() ?? "";
      const countWords = (s: string) =>
        s.trim() ? s.trim().split(/\s+/).length : 0;
      let words = countWords(activeText);
      if (fullScrollSections && fullScrollSections.length > 0) {
        words = fullScrollSections.reduce((sum, sec) => {
          if (sec.subId === activeSubId) return sum + countWords(activeText);
          const plainSec = sec.html.replace(/<[^>]+>/g, " ");
          return sum + countWords(plainSec);
        }, 0);
      }
      setPageInfo({ current, total, words });
    };

    useEffect(() => {
      if (recalcTimerRef.current) clearTimeout(recalcTimerRef.current);
      recalcTimerRef.current = setTimeout(() => {
        recalcPages();
      }, 300);
      // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [sheetDims.heightPx, editor?.state.doc]);

    const pendingHtmlRef = useRef<string | null>(null);

    useEffect(() => {
      if (!editor || pendingHtmlRef.current === null) return;
      const html = pendingHtmlRef.current;
      pendingHtmlRef.current = null;
      editor.commands.setContent(html, { emitUpdate: false });
    }, [editor]);

    useImperativeHandle(
      ref,
      () => ({
        getHtml: () => editor?.getHTML() ?? pendingHtmlRef.current ?? "",
        setHtml: (html: string) => {
          if (!editor) {
            pendingHtmlRef.current = html || "";
            return;
          }
          pendingHtmlRef.current = null;
          editor.commands.setContent(html || "", { emitUpdate: false });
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
      const isBlock =
        clean.length > 25 ||
        clean.includes("\\frac") ||
        clean.includes("\\sum");
      editor
        .chain()
        .focus()
        .insertContent(isBlock ? `<p>$$${clean}$$</p>` : `$${clean}$`)
        .run();
      setEqOpen(false);
    };

    const inTable = editor?.isActive("table") ?? false;
    const inImage = editor?.isActive("academicImage") ?? false;
    const imageAttrs = inImage ? editor?.getAttributes("academicImage") : null;
    const currentImgWidth =
      parseInt(String(imageAttrs?.width || "75%"), 10) || 75;
    const currentImgAlign = String(imageAttrs?.align || "center");

    const [caseMenu, setCaseMenu] = useState<{ x: number; y: number } | null>(
      null
    );
    const [listMenu, setListMenu] = useState<{
      kind: "ordered" | "bullet";
      x: number;
      y: number;
    } | null>(null);

    const applyOrderedStyle = (listStyleType: string) => {
      setListMenu(null);
      if (!editor || locked) return;
      if (!editor.isActive("orderedList")) {
        editor
          .chain()
          .focus()
          .toggleOrderedList()
          .updateAttributes("orderedList", { listStyleType })
          .run();
      } else {
        editor
          .chain()
          .focus()
          .updateAttributes("orderedList", { listStyleType })
          .run();
      }
    };

    const applyBulletStyle = (listStyleType: string) => {
      setListMenu(null);
      if (!editor || locked) return;
      if (!editor.isActive("bulletList")) {
        editor
          .chain()
          .focus()
          .toggleBulletList()
          .updateAttributes("bulletList", { listStyleType })
          .run();
      } else {
        editor
          .chain()
          .focus()
          .updateAttributes("bulletList", { listStyleType })
          .run();
      }
    };

    const applyCase = (mode: CaseMode) => {
      setCaseMenu(null);
      if (!editor || locked) return;
      const { from, to, empty } = editor.state.selection;
      if (empty) return;
      const { doc, schema } = editor.state;
      const pieces: Array<{
        s: number;
        e: number;
        text: string;
        marks: readonly import("@tiptap/pm/model").Mark[];
      }> = [];
      doc.nodesBetween(from, to, (node, pos) => {
        if (node.isText && node.text) {
          const s = Math.max(from, pos);
          const e = Math.min(to, pos + node.nodeSize);
          pieces.push({
            s,
            e,
            text: node.text.slice(s - pos, e - pos),
            marks: node.marks,
          });
        }
      });
      const transform = makeCaseTransformer(mode);
      const changed = pieces.map((p) => ({ ...p, next: transform(p.text) }));
      const tr = editor.state.tr;
      for (const p of [...changed].reverse()) {
        if (p.next !== p.text)
          tr.replaceWith(p.s, p.e, schema.text(p.next, p.marks));
      }
      editor.view.dispatch(tr);
      editor.commands.focus();
    };

    const currentFont =
      (
        editor?.getAttributes("textStyle").fontFamily as string | undefined
      )?.replace(/["']/g, "") ?? "";
    const currentSize = String(
      parseFloat(
        (editor?.getAttributes("textStyle").fontSize as string | undefined) ??
          ""
      ) || ""
    );
    const currentColor =
      (editor?.getAttributes("textStyle").color as string | undefined) ?? "";

    const stepFontSize = (delta: 1 | -1) => {
      if (!editor || locked) return;
      const cur = parseFloat(currentSize) || 12;
      const idx = FONT_SIZE_OPTIONS.findIndex((pt) => pt >= cur);
      const baseIdx = idx === -1 ? FONT_SIZE_OPTIONS.length - 1 : idx;
      const nextIdx = Math.max(
        0,
        Math.min(FONT_SIZE_OPTIONS.length - 1, baseIdx + delta)
      );
      editor
        .chain()
        .focus()
        .setFontSize(`${FONT_SIZE_OPTIONS[nextIdx]}pt`)
        .run();
    };

    return (
      <div className="flex min-h-0 flex-1 flex-col overflow-hidden">
        {/* Word-style Compact 2-Row Ribbon Toolbar */}
        <div className="flex shrink-0 flex-nowrap items-stretch gap-x-2.5 gap-y-1.5 overflow-x-auto border-b border-line bg-paper px-3 pt-1.5 pb-1 sm:flex-wrap sm:overflow-x-visible">
          {/* Grup 1: Riwayat & Sisipkan - Priority buttons visible on mobile */}
          <div className="flex flex-col justify-between gap-1 border-r border-line pr-2.5">
            <div className="flex items-center gap-0.5">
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
            </div>
            <div className="flex items-center gap-0.5">
              <button
                type="button"
                disabled={locked || !editor}
                onClick={(e) => {
                  const r = e.currentTarget.getBoundingClientRect();
                  setTableHover({ r: 3, c: 3 });
                  setTablePicker((prev) =>
                    prev ? null : { x: r.left, y: r.bottom + 4 }
                  );
                }}
                className={`${toolBtn} ${tablePicker ? toolBtnActive : ""}`}
                aria-label="Sisipkan Tabel"
                aria-haspopup="dialog"
                aria-expanded={tablePicker !== null}
                title="Sisipkan Tabel (Pilih ukuran grid)"
              >
                <TableIcon className="h-3.5 w-3.5" />
              </button>
              <button
                type="button"
                disabled={locked || !editor}
                onClick={() => imageInputRef.current?.click()}
                className={toolBtn}
                aria-label="Sisipkan Gambar"
                title="Sisipkan Gambar (PNG/JPG/WebP)"
              >
                <ImageIcon className="h-3.5 w-3.5" />
              </button>
              <button
                type="button"
                disabled={locked || !editor}
                onClick={() => setChartOpen(true)}
                className={`${toolBtn} hidden sm:flex`}
                aria-label="Sisipkan Grafik (Chart)"
                title="Sisipkan Grafik (Chart)"
              >
                <BarChart3 className="h-3.5 w-3.5" />
              </button>
              <input
                ref={imageInputRef}
                type="file"
                accept="image/png,image/jpeg,image/webp"
                className="sr-only"
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  e.target.value = "";
                  if (!file || !editor || locked) return;
                  const reader = new FileReader();
                  reader.onload = () => {
                    const src =
                      typeof reader.result === "string" ? reader.result : "";
                    if (src) {
                      editor
                        .chain()
                        .focus()
                        .insertContent({
                          type: "academicImage",
                          attrs: { src, alt: file.name, width: "75%" },
                        })
                        .run();
                    }
                  };
                  reader.readAsDataURL(file);
                }}
              />
              <button
                type="button"
                disabled={locked || !editor}
                onClick={insertEquation}
                className={`${toolBtn} hidden md:flex`}
                aria-label="Sisipkan Rumus Matematika"
                title="Sisipkan Rumus Matematika (Word Equation)"
              >
                <Sigma className="h-3.5 w-3.5" />
              </button>
              <button
                type="button"
                disabled={locked || !editor}
                onClick={() =>
                  editor?.chain().focus().setHorizontalRule().run()
                }
                className={`${toolBtn} hidden lg:flex`}
                aria-label="Sisipkan Pemisah Halaman (Page Break)"
                title="Sisipkan Pemisah Halaman (Page Break)"
              >
                <SeparatorHorizontal className="h-3.5 w-3.5" />
              </button>
              <button
                type="button"
                disabled={!editor}
                onClick={() => setFindOpen((v) => !v)}
                className={`${toolBtn} ${findOpen ? toolBtnActive : ""} hidden sm:flex`}
                aria-label="Cari dan Ganti Teks"
                title="Cari & Ganti (Find & Replace)"
              >
                <Search className="h-3.5 w-3.5" />
              </button>
            </div>
            <span className="text-center text-[10px] leading-none text-muted hidden sm:block">
              Sisipkan
            </span>
          </div>

          {/* Grup 2: Font (2 baris ala MS Word) */}
          <div className="flex flex-col justify-between gap-1 border-r border-line pr-2.5">
            <div className="flex items-center gap-1">
              <select
                aria-label="Jenis font"
                disabled={locked || !editor}
                value={currentFont}
                onChange={(e) => {
                  if (!editor) return;
                  if (e.target.value)
                    editor.chain().focus().setFontFamily(e.target.value).run();
                  else editor.chain().focus().unsetFontFamily().run();
                }}
                className="h-11 w-32 shrink-0 rounded border border-line bg-canvas px-1.5 text-xs text-ink focus-visible:border-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/20 disabled:opacity-40 sm:h-7"
              >
                <option value="">Font bawaan</option>
                {FONT_BODY_OPTIONS.map((f) => (
                  <option key={f} value={f}>
                    {f}
                  </option>
                ))}
              </select>
              <select
                aria-label="Ukuran font"
                disabled={locked || !editor}
                value={currentSize}
                onChange={(e) => {
                  if (!editor) return;
                  if (e.target.value)
                    editor
                      .chain()
                      .focus()
                      .setFontSize(`${e.target.value}pt`)
                      .run();
                  else editor.chain().focus().unsetFontSize().run();
                }}
                className="h-11 w-16 shrink-0 rounded border border-line bg-canvas px-1.5 text-xs text-ink focus-visible:border-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/20 disabled:opacity-40 sm:h-7"
              >
                <option value="">Pt</option>
                {FONT_SIZE_OPTIONS.map((pt) => (
                  <option key={pt} value={String(pt)}>
                    {pt}
                  </option>
                ))}
              </select>
              <button
                type="button"
                disabled={locked || !editor}
                onClick={() => stepFontSize(1)}
                className={toolBtn}
                aria-label="Perbesar ukuran font"
                title="Perbesar Ukuran Font"
              >
                <span className="text-xs font-semibold leading-none">
                  A<sup className="text-[9px]">^</sup>
                </span>
              </button>
              <button
                type="button"
                disabled={locked || !editor}
                onClick={() => stepFontSize(-1)}
                className={toolBtn}
                aria-label="Perkecil ukuran font"
                title="Perkecil Ukuran Font"
              >
                <span className="text-xs font-semibold leading-none">
                  A<sup className="text-[9px]">v</sup>
                </span>
              </button>
              <button
                type="button"
                disabled={locked || !editor}
                onClick={(e) => {
                  const r = e.currentTarget.getBoundingClientRect();
                  setCaseMenu((prev) =>
                    prev ? null : { x: r.left, y: r.bottom + 4 }
                  );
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
                title="Hapus format teks (Clear Formatting)"
              >
                <RemoveFormatting className="h-3.5 w-3.5" />
              </button>
            </div>
            <div className="flex items-center gap-0.5">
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
                onClick={() => editor?.chain().focus().toggleStrike().run()}
                className={`${toolBtn} ${editor?.isActive("strike") ? toolBtnActive : ""}`}
                aria-label="Coret (Strikethrough)"
                title="Coret (Strikethrough)"
              >
                <Strikethrough className="h-3.5 w-3.5" />
              </button>
              <span className="mx-0.5 h-4 w-px bg-line" aria-hidden="true" />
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
                onClick={() =>
                  editor?.chain().focus().toggleSuperscript().run()
                }
                className={`${toolBtn} ${editor?.isActive("superscript") ? toolBtnActive : ""}`}
                aria-label="Superscript (x²)"
                title="Superscript (x²)"
              >
                <SupIcon className="h-3.5 w-3.5" />
              </button>
              <button
                type="button"
                disabled={locked || !editor}
                onClick={(e) => {
                  const r = e.currentTarget.getBoundingClientRect();
                  setHighlightMenu((prev) =>
                    prev ? null : { x: r.left, y: r.bottom + 4 }
                  );
                }}
                className={`${toolBtn} ${editor?.isActive("textHighlight") ? toolBtnActive : ""}`}
                aria-label="Stabilo Teks (Highlight)"
                title="Stabilo Teks (Text Highlight)"
              >
                <Highlighter className="h-3.5 w-3.5" />
              </button>
              <label
                className={`${toolBtn} relative cursor-pointer ${locked ? "pointer-events-none opacity-40" : ""}`}
                title="Warna font"
              >
                <span className="flex flex-col items-center text-xs font-bold leading-none text-ink">
                  A
                  <span
                    className="mt-0.5 h-1 w-3.5 rounded-sm"
                    style={{ backgroundColor: currentColor || "#000000" }}
                  />
                </span>
                <input
                  type="color"
                  aria-label="Warna font"
                  value={
                    /^#[0-9a-fA-F]{6}$/.test(currentColor)
                      ? currentColor
                      : "#000000"
                  }
                  onChange={(e) =>
                    editor?.chain().focus().setColor(e.target.value).run()
                  }
                  className="absolute inset-0 h-full w-full cursor-pointer opacity-0"
                />
              </label>
            </div>
            <span className="text-center text-[10px] leading-none text-muted">
              Font
            </span>
          </div>

          {/* Grup 3: Paragraf (2 baris ala MS Word) */}
          <div className="flex flex-col justify-between gap-1">
            <div className="flex items-center gap-0.5">
              <div className="inline-flex shrink-0 items-center">
                <button
                  type="button"
                  disabled={locked || !editor}
                  onClick={() =>
                    editor?.chain().focus().toggleBulletList().run()
                  }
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
                      prev?.kind === "bullet"
                        ? null
                        : { kind: "bullet", x: r.left, y: r.bottom + 4 }
                    );
                  }}
                  className="flex h-7 w-3.5 shrink-0 items-center justify-center rounded-r text-muted hover:bg-accent-soft hover:text-ink disabled:opacity-40"
                  aria-label="Pilih gaya bullet"
                  title="Pilih gaya bullet (•, ○, ▪)"
                >
                  <ChevronDown className="h-3 w-3" />
                </button>
              </div>
              <div className="inline-flex shrink-0 items-center">
                <button
                  type="button"
                  disabled={locked || !editor}
                  onClick={() =>
                    editor?.chain().focus().toggleOrderedList().run()
                  }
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
                      prev?.kind === "ordered"
                        ? null
                        : { kind: "ordered", x: r.left, y: r.bottom + 4 }
                    );
                  }}
                  className="flex h-7 w-3.5 shrink-0 items-center justify-center rounded-r text-muted hover:bg-accent-soft hover:text-ink disabled:opacity-40"
                  aria-label="Pilih gaya penomoran"
                  title="Pilih gaya penomoran (1., a., A., i.)"
                >
                  <ChevronDown className="h-3 w-3" />
                </button>
              </div>
              <button
                type="button"
                disabled={locked || !editor?.can().sinkListItem("listItem")}
                onClick={() =>
                  editor?.chain().focus().sinkListItem("listItem").run()
                }
                className={toolBtn}
                aria-label="Tambah indentasi daftar (Tab)"
                title="Tambah indentasi daftar (Sub-poin)"
              >
                <IndentIncrease className="h-3.5 w-3.5" />
              </button>
              <button
                type="button"
                disabled={locked || !editor?.can().liftListItem("listItem")}
                onClick={() =>
                  editor?.chain().focus().liftListItem("listItem").run()
                }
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
                  setSpecialInput(
                    (attrs.specialIndent as SpecialIndent) || "none"
                  );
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
                  setIndentMenu((prev) =>
                    prev ? null : { x: r.left, y: r.bottom + 4 }
                  );
                }}
                className={`inline-flex h-7 shrink-0 items-center gap-1 rounded px-2 text-xs font-medium text-muted hover:bg-accent-soft hover:text-ink disabled:opacity-40 ${indentMenu ? toolBtnActive : ""}`}
                aria-label="Pengaturan Paragraf: Indents & Spacing"
                title="Paragraf (Indents & Spacing)"
              >
                <SlidersHorizontal className="h-3.5 w-3.5" />
                <span>Paragraf</span>
              </button>
            </div>
            <div className="flex items-center gap-0.5">
              <button
                type="button"
                disabled={locked || !editor}
                onClick={() =>
                  editor?.chain().focus().setTextAlign("left").run()
                }
                className={`${toolBtn} ${editor?.isActive({ textAlign: "left" }) ? toolBtnActive : ""}`}
                aria-label="Rata Kiri"
                title="Rata Kiri"
              >
                <AlignLeft className="h-3.5 w-3.5" />
              </button>
              <button
                type="button"
                disabled={locked || !editor}
                onClick={() =>
                  editor?.chain().focus().setTextAlign("center").run()
                }
                className={`${toolBtn} ${editor?.isActive({ textAlign: "center" }) ? toolBtnActive : ""}`}
                aria-label="Rata Tengah"
                title="Rata Tengah"
              >
                <AlignCenter className="h-3.5 w-3.5" />
              </button>
              <button
                type="button"
                disabled={locked || !editor}
                onClick={() =>
                  editor?.chain().focus().setTextAlign("right").run()
                }
                className={`${toolBtn} ${editor?.isActive({ textAlign: "right" }) ? toolBtnActive : ""}`}
                aria-label="Rata Kanan"
                title="Rata Kanan"
              >
                <AlignRight className="h-3.5 w-3.5" />
              </button>
              <button
                type="button"
                disabled={locked || !editor}
                onClick={() =>
                  editor?.chain().focus().setTextAlign("justify").run()
                }
                className={`${toolBtn} ${editor?.isActive({ textAlign: "justify" }) ? toolBtnActive : ""}`}
                aria-label="Rata Kiri-Kanan (Justify)"
                title="Rata Kiri-Kanan"
              >
                <AlignJustify className="h-3.5 w-3.5" />
              </button>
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
                  else if (v === "h2")
                    editor.chain().focus().toggleHeading({ level: 2 }).run();
                  else if (v === "h3")
                    editor.chain().focus().toggleHeading({ level: 3 }).run();
                  else if (v === "h4")
                    editor.chain().focus().toggleHeading({ level: 4 }).run();
                }}
                className="ml-1 h-7 rounded border border-line bg-canvas px-1.5 text-xs text-ink focus-visible:border-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/20 disabled:opacity-40"
              >
                <option value="p">Paragraf</option>
                <option value="h2">Sub-bab (H2)</option>
                <option value="h3">Sub-sub-bab (H3)</option>
                <option value="h4">Heading 4</option>
              </select>
            </div>
            <span className="text-center text-[10px] leading-none text-muted">
              Paragraf
            </span>
          </div>
        </div>

        {/* Bar Kontekstual Alat Gambar / Shape / Grafik (muncul saat objek diklik) */}
        {inImage ? (
          <div className="flex shrink-0 flex-wrap items-center gap-1.5 border-b border-line bg-accent-soft/50 px-3 py-1 text-xs">
            <span className="mr-1 font-bold text-accent">Alat Objek:</span>
            <button
              type="button"
              disabled={locked}
              onClick={() =>
                editor
                  ?.chain()
                  .focus()
                  .updateAttributes("academicImage", {
                    width: `${Math.max(15, currentImgWidth - 5)}%`,
                  })
                  .run()
              }
              className="rounded bg-paper px-1.5 py-0.5 font-medium text-ink hover:bg-accent-soft"
              title="Perkecil 5%"
            >
              -
            </button>
            <span className="min-w-9 text-center font-semibold tabular-nums text-ink">
              {currentImgWidth}%
            </span>
            <button
              type="button"
              disabled={locked}
              onClick={() =>
                editor
                  ?.chain()
                  .focus()
                  .updateAttributes("academicImage", {
                    width: `${Math.min(100, currentImgWidth + 5)}%`,
                  })
                  .run()
              }
              className="rounded bg-paper px-1.5 py-0.5 font-medium text-ink hover:bg-accent-soft"
              title="Perbesar 5%"
            >
              +
            </button>
            {([25, 50, 75, 100] as const).map((pct) => (
              <button
                key={pct}
                type="button"
                disabled={locked}
                onClick={() =>
                  editor
                    ?.chain()
                    .focus()
                    .updateAttributes("academicImage", { width: `${pct}%` })
                    .run()
                }
                className={`rounded px-2 py-0.5 font-medium ${currentImgWidth === pct ? "bg-ink text-white" : "bg-paper text-ink hover:bg-accent-soft"}`}
              >
                {pct}%
              </button>
            ))}
            <span className="mx-1 h-3.5 w-px bg-line" aria-hidden="true" />
            {(
              [
                { id: "left", label: "Kiri" },
                { id: "center", label: "Tengah" },
                { id: "right", label: "Kanan" },
              ] as const
            ).map((pos) => (
              <button
                key={pos.id}
                type="button"
                disabled={locked}
                onClick={() =>
                  editor
                    ?.chain()
                    .focus()
                    .updateAttributes("academicImage", { align: pos.id })
                    .run()
                }
                className={`rounded px-2 py-0.5 font-medium ${currentImgAlign === pos.id ? "bg-ink text-white" : "bg-paper text-ink hover:bg-accent-soft"}`}
              >
                {pos.label}
              </button>
            ))}
            <button
              type="button"
              disabled={locked}
              onClick={() => {
                const pos = editor?.state.selection.to ?? 0;
                editor
                  ?.chain()
                  .focus()
                  .insertContentAt(
                    pos,
                    `<p data-align="center" style="text-align:center"><strong>Gambar 1.1</strong> Keterangan gambar di sini</p>`
                  )
                  .run();
              }}
              className="inline-flex items-center gap-1 rounded bg-paper px-2 py-0.5 font-medium text-ink hover:bg-accent-soft"
              title="Sisipkan keterangan gambar di bawah objek"
            >
              <Captions className="h-3 w-3" /> + Keterangan
            </button>
            <button
              type="button"
              disabled={locked}
              onClick={() => editor?.chain().focus().deleteSelection().run()}
              className="ml-auto inline-flex items-center gap-1 rounded bg-red-50 px-2 py-0.5 font-medium text-red-700 hover:bg-red-100"
            >
              <Trash2 className="h-3 w-3" /> Hapus Objek
            </button>
          </div>
        ) : null}

        {/* Bar Kontekstual Alat Tabel (muncul otomatis saat kursor di dalam tabel) */}
        {inTable ? (
          <div className="flex shrink-0 flex-wrap items-center gap-1 border-b border-line bg-accent-soft/50 px-3 py-1 text-xs">
            <span className="mr-1 font-bold text-accent">Alat Tabel:</span>
            <button
              type="button"
              disabled={locked}
              onClick={() => editor?.chain().focus().addRowAfter().run()}
              className="rounded bg-paper px-2 py-0.5 font-medium text-ink hover:bg-accent-soft"
            >
              + Baris
            </button>
            <button
              type="button"
              disabled={locked}
              onClick={() => editor?.chain().focus().deleteRow().run()}
              className="rounded bg-paper px-2 py-0.5 font-medium text-ink hover:bg-accent-soft"
            >
              - Baris
            </button>
            <button
              type="button"
              disabled={locked}
              onClick={() => editor?.chain().focus().addColumnAfter().run()}
              className="rounded bg-paper px-2 py-0.5 font-medium text-ink hover:bg-accent-soft"
            >
              + Kolom
            </button>
            <button
              type="button"
              disabled={locked}
              onClick={() => editor?.chain().focus().deleteColumn().run()}
              className="rounded bg-paper px-2 py-0.5 font-medium text-ink hover:bg-accent-soft"
            >
              - Kolom
            </button>
            <span className="mx-1 h-3.5 w-px bg-line" aria-hidden="true" />
            <button
              type="button"
              disabled={locked || !editor?.can().mergeCells()}
              onClick={() => editor?.chain().focus().mergeCells().run()}
              className="rounded bg-paper px-2 py-0.5 font-medium text-ink hover:bg-accent-soft disabled:opacity-40"
            >
              Gabung Sel
            </button>
            <button
              type="button"
              disabled={locked || !editor?.can().splitCell()}
              onClick={() => editor?.chain().focus().splitCell().run()}
              className="rounded bg-paper px-2 py-0.5 font-medium text-ink hover:bg-accent-soft disabled:opacity-40"
            >
              Pisah Sel
            </button>
            <button
              type="button"
              disabled={locked}
              onClick={() => {
                const tablePos = editor?.state.selection.$anchor.before(1) ?? 0;
                editor
                  ?.chain()
                  .focus()
                  .insertContentAt(
                    tablePos,
                    `<p data-align="center" style="text-align:center"><strong>Tabel 1.1</strong> Keterangan tabel di sini</p>`
                  )
                  .run();
              }}
              className="inline-flex items-center gap-1 rounded bg-paper px-2 py-0.5 font-medium text-ink hover:bg-accent-soft"
              title="Sisipkan keterangan tabel di atas tabel"
            >
              <Captions className="h-3 w-3" /> + Keterangan
            </button>
            <button
              type="button"
              disabled={locked}
              onClick={() => editor?.chain().focus().deleteTable().run()}
              className="ml-auto inline-flex items-center gap-1 rounded bg-red-50 px-2 py-0.5 font-medium text-red-700 hover:bg-red-100"
            >
              <Trash2 className="h-3 w-3" /> Hapus Tabel
            </button>
          </div>
        ) : null}

        {/* Bar Cari & Ganti (Find & Replace) */}
        {findOpen ? (
          <div className="flex shrink-0 flex-wrap items-center gap-2 border-b border-line bg-canvas px-3 py-1.5 text-xs">
            <span className="font-bold text-ink">Cari &amp; Ganti:</span>
            <input
              type="text"
              value={findQuery}
              onChange={(e) => setFindQuery(e.target.value)}
              placeholder="Kata yang dicari…"
              className="h-7 w-40 rounded border border-line bg-paper px-2 text-xs text-ink focus-visible:border-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/20"
            />
            <input
              type="text"
              value={replaceQuery}
              onChange={(e) => setReplaceQuery(e.target.value)}
              placeholder="Ganti dengan…"
              className="h-7 w-40 rounded border border-line bg-paper px-2 text-xs text-ink focus-visible:border-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/20"
            />
            <button
              type="button"
              disabled={locked || !findQuery}
              onClick={() => {
                if (!editor || !findQuery) return;
                const { text, map } = collectSearchText(editor);
                const from = editor.state.selection.to;
                const match = findNextMatch(
                  text,
                  findQuery,
                  searchFromPos(text, map, from)
                );
                if (!match) return;
                const pm = toPmRange(match.from, map, findQuery.length);
                if (pm) {
                  editor
                    .chain()
                    .focus()
                    .setTextSelection({ from: pm.from, to: pm.to })
                    .run();
                }
              }}
              className="h-7 rounded border border-line bg-paper px-2 font-semibold text-ink hover:border-accent hover:text-accent disabled:opacity-40"
            >
              Berikutnya
            </button>
            <button
              type="button"
              disabled={locked || !findQuery}
              onClick={() => {
                if (!editor || !findQuery) return;
                const { text, map } = collectSearchText(editor);
                const from = editor.state.selection.from;
                const match = findPrevMatch(
                  text,
                  findQuery,
                  searchFromPos(text, map, from)
                );
                if (!match) return;
                const pm = toPmRange(match.from, map, findQuery.length);
                if (pm) {
                  editor
                    .chain()
                    .focus()
                    .setTextSelection({ from: pm.from, to: pm.to })
                    .run();
                }
              }}
              className="h-7 rounded border border-line bg-paper px-2 font-semibold text-ink hover:border-accent hover:text-accent disabled:opacity-40"
            >
              Sebelumnya
            </button>
            <button
              type="button"
              disabled={locked || !findQuery}
              onClick={() => {
                if (!editor || !findQuery) return;
                const { doc, schema } = editor.state;
                const tr = editor.state.tr;
                const edits: Array<{ from: number; to: number }> = [];
                doc.descendants((node, pos) => {
                  if (node.isText && node.text) {
                    let idx = node.text.indexOf(findQuery);
                    while (idx !== -1) {
                      edits.push({
                        from: pos + idx,
                        to: pos + idx + findQuery.length,
                      });
                      idx = node.text.indexOf(
                        findQuery,
                        idx + findQuery.length
                      );
                    }
                  }
                });
                for (const e of [...edits].reverse()) {
                  tr.replaceWith(
                    e.from,
                    e.to,
                    replaceQuery ? schema.text(replaceQuery) : schema.text("")
                  );
                }
                if (edits.length > 0) {
                  editor.view.dispatch(tr);
                  editor.commands.focus();
                }
              }}
              className="h-7 rounded bg-ink px-3 font-semibold text-white hover:bg-accent disabled:opacity-40"
            >
              Ganti Semua
            </button>
            <button
              type="button"
              onClick={() => setFindOpen(false)}
              className="ml-auto rounded px-2 py-1 text-muted hover:text-ink"
            >
              Tutup
            </button>
          </div>
        ) : null}

        {chartOpen ? (
          <div
            role="dialog"
            aria-modal="true"
            aria-label="Sisipkan Grafik (Chart)"
            onKeyDown={(e) => {
              if (e.key === "Escape") setChartOpen(false);
            }}
            className="fixed inset-0 z-50 flex items-center justify-center bg-ink/40 p-4"
          >
            <div className="w-full max-w-md rounded-xl border border-line bg-paper p-5 shadow-pop">
              <h3 className="text-sm font-bold text-ink">
                Sisipkan Grafik (Chart)
              </h3>
              <p className="mt-1 text-xs text-muted">
                Masukkan judul dan data per baris dengan format Label, Nilai.
              </p>
              <div className="mt-3 space-y-3">
                <div className="grid grid-cols-2 gap-2.5">
                  <label className="block space-y-1 text-xs font-medium text-ink">
                    <span>Judul Grafik</span>
                    <input
                      type="text"
                      value={chartTitle}
                      onChange={(e) => setChartTitle(e.target.value)}
                      className="h-8 w-full rounded border border-line bg-canvas px-2 text-xs text-ink focus-visible:border-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/20"
                    />
                  </label>
                  <label className="block space-y-1 text-xs font-medium text-ink">
                    <span>Jenis Grafik</span>
                    <select
                      value={chartKind}
                      onChange={(e) =>
                        setChartKind(e.target.value as "bar" | "line")
                      }
                      className="h-8 w-full rounded border border-line bg-canvas px-2 text-xs text-ink focus-visible:border-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/20"
                    >
                      <option value="bar">Batang (Bar)</option>
                      <option value="line">Garis (Line)</option>
                    </select>
                  </label>
                </div>
                <label className="block space-y-1 text-xs font-medium text-ink">
                  <span>Data (Label, Nilai)</span>
                  <textarea
                    rows={4}
                    value={chartData}
                    onChange={(e) => setChartData(e.target.value)}
                    className="w-full rounded border border-line bg-canvas p-2 font-mono text-xs text-ink focus-visible:border-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/20"
                  />
                </label>
              </div>
              <div className="mt-4 flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setChartOpen(false)}
                  className="rounded border border-line px-3 py-1.5 text-xs font-medium text-muted hover:text-ink"
                >
                  Batal
                </button>
                <button
                  type="button"
                  onClick={() => {
                    const src = buildChartDataUrl(
                      chartTitle,
                      chartKind,
                      chartData
                    );
                    editor
                      ?.chain()
                      .focus()
                      .insertContent({
                        type: "academicImage",
                        attrs: { src, alt: chartTitle, width: "80%" },
                      })
                      .run();
                    setChartOpen(false);
                  }}
                  className="rounded bg-ink px-4 py-1.5 text-xs font-semibold text-white hover:bg-accent"
                >
                  Sisipkan Grafik
                </button>
              </div>
            </div>
          </div>
        ) : null}

        {tablePicker ? (
          <>
            <div
              className="fixed inset-0 z-40"
              onClick={() => setTablePicker(null)}
              aria-hidden="true"
            />
            <div
              role="dialog"
              aria-label="Sisipkan Tabel"
              className="fixed z-50 rounded-lg border border-line bg-paper p-3 shadow-pop"
              style={{ left: tablePicker.x, top: tablePicker.y }}
            >
              <p className="mb-2 text-xs font-semibold text-ink">
                Sisipkan Tabel {tableHover.r} × {tableHover.c}
              </p>
              <div className="grid grid-cols-6 gap-1">
                {Array.from({ length: 36 }, (_, idx) => {
                  const r = Math.floor(idx / 6) + 1;
                  const c = (idx % 6) + 1;
                  const active = r <= tableHover.r && c <= tableHover.c;
                  return (
                    <button
                      key={idx}
                      type="button"
                      onMouseEnter={() => setTableHover({ r, c })}
                      onClick={() => {
                        editor
                          ?.chain()
                          .focus()
                          .insertTable({
                            rows: r,
                            cols: c,
                            withHeaderRow: true,
                          })
                          .run();
                        setTablePicker(null);
                      }}
                      className={`h-4 w-4 rounded-xs border transition-colors ${
                        active
                          ? "border-accent bg-accent-soft"
                          : "border-line bg-canvas"
                      }`}
                      aria-label={`Sisipkan tabel ${r} baris kali ${c} kolom`}
                    />
                  );
                })}
              </div>
            </div>
          </>
        ) : null}

        {highlightMenu ? (
          <>
            <div
              className="fixed inset-0 z-40"
              onClick={() => setHighlightMenu(null)}
              aria-hidden="true"
            />
            <div
              role="menu"
              aria-label="Warna Stabilo"
              className="fixed z-50 flex items-center gap-1.5 rounded-lg border border-line bg-paper p-2 shadow-pop"
              style={{ left: highlightMenu.x, top: highlightMenu.y }}
            >
              {HIGHLIGHT_COLORS.map((c) => (
                <button
                  key={c.value}
                  type="button"
                  onClick={() => {
                    editor
                      ?.chain()
                      .focus()
                      .setMark("textHighlight", { color: c.value })
                      .run();
                    setHighlightMenu(null);
                  }}
                  className="h-6 w-6 rounded border border-line transition-transform hover:scale-110"
                  style={{ backgroundColor: c.value }}
                  title={`Stabilo ${c.label}`}
                  aria-label={`Stabilo ${c.label}`}
                />
              ))}
              <button
                type="button"
                onClick={() => {
                  editor?.chain().focus().unsetMark("textHighlight").run();
                  setHighlightMenu(null);
                }}
                className="rounded border border-line px-2 py-1 text-[11px] font-medium text-muted hover:text-ink"
              >
                Hapus
              </button>
            </div>
          </>
        ) : null}

        {caseMenu ? (
          <>
            <div
              className="fixed inset-0 z-40"
              onClick={() => setCaseMenu(null)}
              aria-hidden="true"
            />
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
            <div
              className="fixed inset-0 z-40"
              onClick={() => setListMenu(null)}
              aria-hidden="true"
            />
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
          <div
            role="dialog"
            aria-modal="true"
            aria-label="Sisipkan Rumus Matematika"
            onKeyDown={(e) => {
              if (e.key === "Escape") setEqOpen(false);
            }}
            className="fixed inset-0 z-50 flex items-center justify-center bg-ink/40 p-4"
          >
            <div className="w-full max-w-md rounded-xl border border-line bg-paper p-5 shadow-pop">
              <h3 className="text-sm font-semibold text-ink">
                Sisipkan Rumus Matematika
              </h3>
              <p className="mt-1 text-xs text-muted">
                Tulis rumus LaTeX/Unicode (otomatis menjadi Word Equation saat
                ekspor .docx).
              </p>
              <input
                type="text"
                value={eqInput}
                onChange={(e) => setEqInput(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter") {
                    e.preventDefault();
                    confirmEquation();
                  }
                  if (e.key === "Escape") setEqOpen(false);
                }}
                placeholder="Contoh: Y = a + bX atau \frac{n}{N}"
                className="mt-3 min-h-10 w-full rounded-md border border-line bg-canvas px-3 font-mono text-sm text-ink focus-visible:border-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/20"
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
            <div
              className="fixed inset-0 z-40"
              onClick={() => setIndentMenu(null)}
              aria-hidden="true"
            />
            <div
              role="dialog"
              aria-label="Pengaturan Paragraf: Indents and Spacing"
              className="fixed z-50 w-[360px] max-w-[94vw] rounded-lg border border-line bg-paper p-4 shadow-pop"
              style={{
                left: Math.min(indentMenu.x, window.innerWidth - 380),
                top: indentMenu.y,
              }}
            >
              <h4 className="border-b border-line pb-2 text-xs font-bold uppercase tracking-wider text-ink">
                Paragraf · Indents and Spacing
              </h4>

              {/* General */}
              <div className="mt-3">
                <p className="mb-1.5 text-[11px] font-bold uppercase tracking-wide text-muted">
                  General
                </p>
                <label className="flex items-center justify-between gap-3 text-xs font-medium text-ink">
                  <span>Alignment</span>
                  <select
                    value={alignInput}
                    onChange={(e) =>
                      setAlignInput(
                        e.target.value as
                          "left" | "center" | "right" | "justify"
                      )
                    }
                    className="h-8 w-44 rounded border border-line bg-canvas px-2 text-xs text-ink focus-visible:border-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/20"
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
                <p className="mb-2 text-[11px] font-bold uppercase tracking-wide text-muted">
                  Indentation
                </p>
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
                      className="h-8 w-full rounded border border-line bg-canvas px-2 text-xs text-ink focus-visible:border-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/20"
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
                      className="h-8 w-full rounded border border-line bg-canvas px-2 text-xs text-ink focus-visible:border-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/20"
                    />
                  </label>
                  <label className="block space-y-1 text-xs font-medium text-ink">
                    <span>Special</span>
                    <select
                      value={specialInput}
                      onChange={(e) =>
                        setSpecialInput(e.target.value as SpecialIndent)
                      }
                      className="h-8 w-full rounded border border-line bg-canvas px-1.5 text-xs text-ink focus-visible:border-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/20"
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
                      className="h-8 w-full rounded border border-line bg-canvas px-2 text-xs text-ink focus-visible:border-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/20 disabled:opacity-50"
                    />
                  </label>
                </div>
              </div>

              {/* Spacing */}
              <div className="mt-3 border-t border-line pt-3">
                <p className="mb-2 text-[11px] font-bold uppercase tracking-wide text-muted">
                  Spacing
                </p>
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
                      className="h-8 w-full rounded border border-line bg-canvas px-2 text-xs text-ink focus-visible:border-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/20"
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
                      className="h-8 w-full rounded border border-line bg-canvas px-2 text-xs text-ink focus-visible:border-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/20"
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
                      className="h-8 w-full rounded border border-line bg-canvas px-1.5 text-xs text-ink focus-visible:border-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/20"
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
                      className="h-8 w-full rounded border border-line bg-canvas px-2 text-xs text-ink focus-visible:border-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/20 disabled:opacity-50"
                    />
                  </label>
                </div>
              </div>

              {/* Preview */}
              <div className="mt-3 border-t border-line pt-2.5">
                <p className="mb-1 text-[11px] font-bold uppercase tracking-wide text-muted">
                  Preview
                </p>
                <div className="overflow-hidden rounded border border-line bg-canvas p-2 text-[10px] text-muted">
                  <p className="truncate opacity-50">
                    Previous Paragraph Previous Paragraph Previous Paragraph
                  </p>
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
                    Contoh paragraf aktif yang akan mengikuti pengaturan
                    indentasi dan spasi baris.
                  </p>
                  <p className="truncate opacity-50">
                    Following Paragraph Following Paragraph Following Paragraph
                  </p>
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
                    const right = Math.max(
                      0,
                      parseFloat(indentRightInput) || 0
                    );
                    const by = Math.max(0, parseFloat(specialByInput) || 1.27);
                    const before = Math.max(
                      0,
                      parseFloat(spaceBeforeInput) || 0
                    );
                    const after = Math.max(0, parseFloat(spaceAfterInput) || 0);
                    const ls = Math.max(0.5, parseFloat(lineSpacingAt) || 1.5);
                    const nodeType = editor?.isActive("heading")
                      ? "heading"
                      : "paragraph";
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
          paperWidthPx={sheetDims.widthPx}
          marginLeftCm={margins.left}
          marginRightCm={margins.right}
          indentLeftCm={activeParaIndent.left}
          indentRightCm={activeParaIndent.right}
          onChangeMargin={onChangeMargin}
        />

        {/* Editor Canvas — continuous scroll with visual paper-sheet page breaks */}
        <div
          ref={scrollRef}
          onScroll={() => {
            if (recalcTimerRef.current) clearTimeout(recalcTimerRef.current);
            recalcTimerRef.current = setTimeout(recalcPages, 150);
          }}
          className="flex-1 overflow-y-auto bg-canvas scroll-smooth [scrollbar-gutter:stable_both-edges]"
          style={fontFamily ? { fontFamily } : undefined}
        >
          <div
            ref={sheetRef}
            className="relative mx-auto my-6 w-full bg-paper shadow-[0_0_0_1px_var(--line),0_8px_24px_-12px_rgb(32_58_50/0.25)]"
            style={{
              maxWidth: `${sheetDims.widthPx}px`,
              minHeight: `${Math.round(pageHeightPx)}px`,
              paddingTop: `${Math.round(margins.top * 37.8 * fitScale)}px`,
              paddingRight: `${Math.round(margins.right * 37.8 * fitScale)}px`,
              paddingBottom: `${Math.round(margins.bottom * 37.8 * fitScale)}px`,
              paddingLeft: `${Math.round(margins.left * 37.8 * fitScale)}px`,
              zoom: zoom !== 100 ? `${zoom}%` : undefined,
            }}
          >
            {/* Garis Batas Halaman & Nomor Halaman Visual */}
            {Array.from({ length: pageInfo.total }, (_, idx) => {
              const pageNum = idx + 1;
              const boundaryTop = (idx + 1) * pageHeightPx;
              const isTop = pageNumberPosition.startsWith("top");
              const numTopPx = isTop
                ? idx * pageHeightPx + 14
                : boundaryTop - 10;
              const alignCls = pageNumberPosition.endsWith("right")
                ? "right-6 text-right"
                : pageNumberPosition.endsWith("left")
                  ? "left-6 text-left"
                  : "left-1/2 -translate-x-1/2 text-center";
              return (
                <div
                  key={pageNum}
                  aria-hidden="true"
                  className="pointer-events-none"
                >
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
                  const isNewChapter =
                    idx === 0 ||
                    fullScrollSections[idx - 1].chapterNumber !==
                      sec.chapterNumber;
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
                          BAB {toRomanNumeral(sec.chapterNumber)}
                          <br />
                          {normalizeChapterTitle(
                            sec.chapterTitle
                          ).toUpperCase()}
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
                              <Lock className="h-3.5 w-3.5" /> Bagian ini
                              terkunci. Buka kunci lewat daftar isi untuk
                              mengedit.
                            </p>
                          ) : null}
                          <EditorContent editor={editor} />
                        </>
                      ) : (
                        <div
                          className="font-serif text-[17px] leading-[1.85] text-ink [&_ol]:list-decimal [&_ol]:pl-6 [&_p]:my-2 [&_table]:my-3 [&_table]:w-full [&_table]:border-collapse [&_td]:h-8 [&_td]:border [&_td]:border-line [&_td]:px-2 [&_td]:py-1 [&_th]:h-8 [&_th]:border [&_th]:border-line [&_th]:bg-accent-soft [&_th]:px-2 [&_th]:py-1 [&_th]:text-left [&_ul]:list-disc [&_ul]:pl-6 [&_.tableWrapper]:overflow-x-auto [&_table[data-landscape]]:min-w-[820px]"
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
        <div className="flex min-h-11 shrink-0 items-center justify-between border-t border-line bg-paper px-4 py-1 text-[11px] text-muted sm:h-7 sm:min-h-7 sm:py-0">
          <div className="flex items-center gap-3">
            <span>
              Halaman {pageInfo.current} dari {pageInfo.total}
            </span>
            <span aria-hidden="true">·</span>
            <span>{pageInfo.words} kata</span>
          </div>
          <div className="flex items-center gap-3">
            <span className="hidden sm:inline">Kertas: {paper.label}</span>
            <span className="hidden sm:inline" aria-hidden="true">
              ·
            </span>
            <div className="flex items-center gap-1">
              <button
                type="button"
                onClick={() => setZoom((z) => Math.max(75, z - 10))}
                className="inline-flex min-h-11 min-w-11 items-center justify-center rounded hover:bg-accent-soft hover:text-ink sm:min-h-6 sm:min-w-6"
                aria-label="Perkecil zoom"
                title="Perkecil"
              >
                <Minus className="h-3 w-3" />
              </button>
              <button
                type="button"
                onClick={() => setZoom(100)}
                className="inline-flex min-h-11 min-w-11 items-center justify-center text-center font-medium tabular-nums text-ink hover:text-accent sm:min-h-6 sm:min-w-9"
                title="Reset zoom ke 100%"
              >
                {zoom}%
              </button>
              <button
                type="button"
                onClick={() => setZoom((z) => Math.min(150, z + 10))}
                className="inline-flex min-h-11 min-w-11 items-center justify-center rounded hover:bg-accent-soft hover:text-ink sm:min-h-6 sm:min-w-6"
                aria-label="Perbesar zoom"
                title="Perbesar"
              >
                <Plus className="h-3 w-3" />
              </button>
            </div>
          </div>
        </div>
      </div>
    );
  }
);
