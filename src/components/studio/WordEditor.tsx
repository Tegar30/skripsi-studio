"use client";

import { forwardRef, useEffect, useImperativeHandle } from "react";
import { useEditor, EditorContent } from "@tiptap/react";
import StarterKit from "@tiptap/starter-kit";
import TextAlign from "@tiptap/extension-text-align";
import Placeholder from "@tiptap/extension-placeholder";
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
} from "lucide-react";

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
  onDirty: () => void;
  onSelectionChange: (selectedText: string) => void;
  onImportCsvClick: () => void;
}

const toolBtn =
  "flex h-7 min-w-7 items-center justify-center rounded px-1.5 text-muted hover:bg-accent-soft hover:text-ink disabled:opacity-40";
const toolBtnActive = "bg-accent-soft text-ink font-semibold";

export const WordEditor = forwardRef<WordEditorHandle, WordEditorProps>(function WordEditor(
  { locked, placeholder = "Mulai tulis konten bab di sini…", fontFamily, onDirty, onSelectionChange, onImportCsvClick },
  ref
) {
  const editor = useEditor({
    immediatelyRender: false,
    editable: !locked,
    extensions: [
      StarterKit.configure({
        heading: { levels: [2, 3, 4] },
      }),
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
          "min-h-[55vh] w-full max-w-[68ch] bg-transparent font-serif text-[17px] leading-[1.85] text-ink outline-none [&_h2]:mb-4 [&_h2]:text-center [&_h2]:text-base [&_h2]:font-bold [&_h3]:mb-3 [&_h3]:text-sm [&_h3]:font-bold [&_h4]:mb-2 [&_h4]:text-sm [&_h4]:font-semibold [&_ol]:list-decimal [&_ol]:pl-6 [&_p]:my-2 [&_table]:my-3 [&_table]:w-full [&_table]:border-collapse [&_td]:border [&_td]:border-line [&_td]:px-2 [&_td]:py-1 [&_th]:border [&_th]:border-line [&_th]:bg-accent-soft [&_th]:px-2 [&_th]:py-1 [&_th]:text-left [&_th]:font-semibold [&_ul]:list-disc [&_ul]:pl-6",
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

  const insertEquation = () => {
    if (!editor || locked) return;
    const expr = window.prompt("Masukkan rumus matematika (LaTeX/Unicode, contoh: y = ax + b atau \\frac{a}{b}):");
    if (!expr || !expr.trim()) return;
    const clean = expr.trim();
    const isBlock = clean.length > 25 || clean.includes("\\frac") || clean.includes("\\sum");
    editor.chain().focus().insertContent(isBlock ? `<p>$$${clean}$$</p>` : `$${clean}$`).run();
  };

  const inTable = editor?.isActive("table") ?? false;

  return (
    <div className="flex flex-1 flex-col overflow-hidden">
      {/* Word-style Ribbon Toolbar */}
      <div className="flex flex-wrap items-center gap-1 border-b border-line bg-paper px-3 py-1.5">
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

        <span className="mx-1 h-4 w-px bg-line" aria-hidden="true" />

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

        <button
          type="button"
          disabled={locked || !editor}
          onClick={() => editor?.chain().focus().toggleOrderedList().run()}
          className={`${toolBtn} ${editor?.isActive("orderedList") ? toolBtnActive : ""}`}
          aria-label="Daftar Angka (1, 2, 3)"
          title="Daftar Angka (1, 2, 3)"
        >
          <ListOrdered className="h-3.5 w-3.5" />
        </button>
        <button
          type="button"
          disabled={locked || !editor}
          onClick={() => editor?.chain().focus().toggleBulletList().run()}
          className={`${toolBtn} ${editor?.isActive("bulletList") ? toolBtnActive : ""}`}
          aria-label="Daftar Poin (Bullet)"
          title="Daftar Poin (Bullet)"
        >
          <List className="h-3.5 w-3.5" />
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

      {/* Editor Canvas */}
      <div style={fontFamily ? { fontFamily } : undefined}>
        <EditorContent editor={editor} />
      </div>
    </div>
  );
});
