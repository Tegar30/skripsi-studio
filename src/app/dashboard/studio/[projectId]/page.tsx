"use client";

import { Suspense, useState, useEffect } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import {
  ArrowLeft, Download, Save, Sparkles, Menu, X,
  Plus, FileText, BookOpen, Settings, Loader2, Check, Clock,
  Bold, Italic, Underline, AlignLeft, AlignCenter, AlignRight,
  List, ListOrdered, Upload, Trash2,
} from "lucide-react";
import * as XLSX from "xlsx";
import { loadProject, saveProject, loadChapterContent, saveChapterContent, getDefaultChapters, toRomanNumeral, mergeChapterContent, extractSubchapterContent } from "@/lib/project-store";
import { exportProjectToDocx } from "@/lib/exportDocx";
import { createClient, authFetch } from "@/lib/supabase";
import type { Project, Chapter } from "@/lib/types";
import { ChapterTree } from "@/components/structure/ChapterTree";

type ReferenceItem = {
  id: string;
  file_url: string;
  metadata: {
    title?: string;
    authors?: string[];
    year?: number;
    sourceType?: string;
    fileName?: string;
  };
  is_verified: boolean;
  created_at: string;
};

type ReferenceSourceType = "journal" | "book" | "regulation" | "web";

function EditorContent() {
  const params = useParams();
  const projectId = params.projectId as string;

  const [project, setProject] = useState<Project | null>(null);
  const [chapters, setChapters] = useState<Chapter[]>(getDefaultChapters());
  const [activeChapterId, setActiveChapterId] = useState("1.1");
  const [content, setContent] = useState("");
  const [loading, setLoading] = useState(true);
  const [leftOpen, setLeftOpen] = useState(false);
  const [rightOpen, setRightOpen] = useState(false);
  const [saved, setSaved] = useState(true);
  const [saveTime, setSaveTime] = useState("");
  const [aiPrompt, setAiPrompt] = useState("");
  const [aiLoading, setAiLoading] = useState(false);
  const [aiResult, setAiResult] = useState("");
  const [exporting, setExporting] = useState(false);
  const [references, setReferences] = useState<ReferenceItem[]>([]);
  const [referenceBusy, setReferenceBusy] = useState(false);
  const [referenceError, setReferenceError] = useState("");
  const [referenceType, setReferenceType] = useState<ReferenceSourceType>("journal");

  const refreshReferences = async () => {
    try {
      const res = await authFetch(`/api/references?projectId=${encodeURIComponent(projectId)}`);
      const data = await res.json();
      if (!res.ok) return [];
      const list = (data.references || []) as ReferenceItem[];
      setReferences(list);
      return list;
    } catch {
      return [];
    }
  };

  useEffect(() => {
    async function init() {
      setLoading(true);
      const [proj] = await Promise.all([loadProject(projectId), refreshReferences()]);
      if (proj) {
        setProject(proj);
        if (proj.chapters && proj.chapters.length > 0) setChapters(proj.chapters);
      }
      const savedContent = await loadChapterContent(projectId, "1.1");
      const initialChapter = proj?.chapters?.find((ch) => ch.subchapters.some((s) => s.id === "1.1"));
      setContent(savedContent || (initialChapter ? extractSubchapterContent(initialChapter, "1.1") : ""));
      setLoading(false);
    }
    init();
  }, [projectId]);

  const activeChapter = chapters.find((ch) => ch.subchapters.some((s) => s.id === activeChapterId));
  const activeSubchapter = activeChapter?.subchapters.find((s) => s.id === activeChapterId);

  const handleSave = async () => {
    await saveChapterContent(projectId, activeChapterId, content);
    if (project && activeChapter) {
      const localContents: Record<string, string> = {};
      await Promise.all(
        activeChapter.subchapters.map(async (sub) => {
          localContents[sub.id] = await loadChapterContent(projectId, sub.id);
        })
      );

      const updatedChapters = chapters.map((ch) => {
        if (ch.id === activeChapter.id) {
          return { ...ch, content: mergeChapterContent(ch, activeChapterId, content, localContents) };
        }
        return ch;
      });
      await saveProject({ ...project, chapters: updatedChapters });
    }
    setSaved(true);
    setSaveTime(new Date().toLocaleTimeString("id-ID", { hour: "2-digit", minute: "2-digit" }));
  };

  const handleContentChange = (value: string) => { setContent(value); setSaved(false); };

  const handleExport = async () => {
    if (!project) return;
    setExporting(true);
    try {
      const merged = await Promise.all(chapters.map(async (ch) => {
        const subContents = await Promise.all(ch.subchapters.map(async (sub) => {
          const c = await loadChapterContent(projectId, sub.id);
          return `### ${sub.title}\n${c}`;
        }));
        return { ...ch, content: subContents.join("\n\n") };
      }));
      await exportProjectToDocx(project, merged);
    } finally { setExporting(false); }
  };

  const handleChapterClick = async (subId: string) => {
    if (content) await saveChapterContent(projectId, activeChapterId, content);
    setActiveChapterId(subId);
    setLeftOpen(false);
    const c = await loadChapterContent(projectId, subId);
    setContent(c);
    setSaved(true);
  };

  const handleAiGenerate = async () => {
    if (!aiPrompt.trim()) return;
    setAiLoading(true);
    setAiResult("");
    try {
      const res = await authFetch("/api/ai/generate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          chapterTitle: activeChapter ? `BAB ${toRomanNumeral(activeChapter.chapter_number)}` : "BAB I",
          subchapterTitle: activeSubchapter?.title || "Latar Belakang",
          prompt: aiPrompt,
          guideline: project?.guideline || {},
        }),
      });
      const data = await res.json();
      setAiResult(res.ok ? (data.text || "") : `Error: ${data.error || "Gagal menghasilkan teks"}`);
    } catch (err) {
      console.error(err);
      setAiResult("Error: Tidak dapat terhubung ke layanan AI.");
    } finally { setAiLoading(false); }
  };

  const handleReferenceUpload = async (file?: File) => {
    if (!file) return;
    setReferenceBusy(true);
    setReferenceError("");
    try {
      const fd = new FormData();
      fd.append("file", file);
      const extractRes = await authFetch("/api/references/extract", { method: "POST", body: fd });
      const extracted = await extractRes.json();
      const extractedText = String(extracted.extractedText || "");
      if (!extractRes.ok || !extractedText) {
        throw new Error(extracted.error || "Gagal mengekstrak referensi");
      }

      const suggested = extracted.suggestedMetadata ?? {};
      const supabase = createClient();
      const { data: auth } = await supabase.auth.getUser();
      let fileUrl: string | undefined;
      if (auth.user) {
        const safeName = file.name.replace(/[^a-zA-Z0-9._-]+/g, "-");
        const path = `${auth.user.id}/${projectId}/${crypto.randomUUID()}-${safeName}`;
        const { error } = await supabase.storage.from("reference-docs").upload(path, file, {
          contentType: file.type,
          upsert: false,
        });
        if (!error) fileUrl = path;
      }

      const res = await authFetch("/api/references", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          projectId,
          fileUrl,
          extractedText,
          metadata: {
            title: String(suggested.title || file.name.replace(/\.[^.]+$/, "")).slice(0, 300),
            authors: Array.isArray(suggested.authors) ? suggested.authors.map(String).slice(0, 20) : [],
            year: typeof suggested.year === "number" ? suggested.year : new Date().getFullYear(),
            sourceType: referenceType,
            fileName: file.name,
          },
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Gagal menyimpan referensi");
      await refreshReferences();
    } catch (error) {
      setReferenceError((error as Error).message);
    } finally {
      setReferenceBusy(false);
    }
  };

  const handleReferenceDelete = async (id: string) => {
    if (!confirm("Hapus referensi ini?")) return;
    setReferenceBusy(true);
    setReferenceError("");
    try {
      const res = await authFetch(
        `/api/references?id=${encodeURIComponent(id)}&projectId=${encodeURIComponent(projectId)}`,
        { method: "DELETE" }
      );
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Gagal menghapus referensi");
      await refreshReferences();
    } catch (error) {
      setReferenceError((error as Error).message);
    } finally {
      setReferenceBusy(false);
    }
  };

  const insertAiResult = () => {
    if (aiResult && !aiResult.startsWith("Error:")) {
      setContent((prev) => prev + "\n\n" + aiResult);
      setSaved(false);
      setAiResult("");
      setAiPrompt("");
    }
  };

  if (loading) {
    return (
      <div className="flex min-h-dvh items-center justify-center gap-3 bg-canvas text-sm text-muted">
        <Loader2 className="h-4 w-4 animate-spin" /> Memuat proyek...
      </div>
    );
  }

  return (
    <div className="flex h-dvh flex-col overflow-hidden bg-canvas">
      {/* Top bar */}
      <header className="flex min-h-14 shrink-0 items-center justify-between gap-3 border-b border-line bg-paper px-4 sm:px-5">
        <div className="flex min-w-0 items-center gap-2">
          <button
            onClick={() => setLeftOpen(!leftOpen)}
            className="flex h-9 w-9 shrink-0 items-center justify-center rounded-md text-muted hover:bg-accent-soft hover:text-ink lg:hidden"
            aria-label="Navigasi bab"
          >
            {leftOpen ? <X className="h-4 w-4" /> : <Menu className="h-4 w-4" />}
          </button>
          <Link href="/dashboard" className="flex h-9 w-9 shrink-0 items-center justify-center rounded-md text-muted hover:bg-accent-soft hover:text-ink" aria-label="Kembali ke dasbor">
            <ArrowLeft className="h-4 w-4" />
          </Link>
          <div className="hidden h-5 w-px shrink-0 bg-line sm:block" />
          <div className="min-w-0">
            <h1 className="truncate text-sm font-semibold text-ink sm:text-base">{project?.title || "Proyek"}</h1>
            <p className="hidden text-xs text-muted sm:block">
              {activeChapter ? `BAB ${toRomanNumeral(activeChapter.chapter_number)}` : "BAB I"} · {activeSubchapter?.title || "Latar Belakang"}
            </p>
          </div>
        </div>

        <div className="flex shrink-0 items-center gap-2">
          <span className={`hidden items-center gap-1.5 text-xs md:inline-flex ${saved ? "text-accent" : "text-amber-700"}`}>
            {saved ? <Check className="h-3.5 w-3.5" /> : <Clock className="h-3.5 w-3.5" />}
            {saved ? (saveTime ? `Tersimpan ${saveTime}` : "Tersimpan") : "Belum disimpan"}
          </span>
          <button onClick={handleSave} className="inline-flex min-h-9 items-center gap-1.5 rounded-md border border-line bg-paper px-3 text-sm font-medium text-ink hover:border-accent hover:text-accent">
            <Save className="h-4 w-4" />
            <span className="hidden sm:inline">Simpan</span>
          </button>
          <button onClick={handleExport} disabled={exporting} className="inline-flex min-h-9 items-center gap-1.5 rounded-md bg-ink px-3 text-sm font-semibold text-white hover:bg-accent disabled:opacity-50 sm:px-4">
            {exporting ? <Loader2 className="h-4 w-4 animate-spin" /> : <Download className="h-4 w-4" />}
            <span className="hidden sm:inline">Ekspor DOCX</span>
          </button>
          <button
            onClick={() => setRightOpen(!rightOpen)}
            className="flex h-9 w-9 items-center justify-center rounded-md text-muted hover:bg-accent-soft hover:text-ink xl:hidden"
            aria-label="Asisten AI"
          >
            <Sparkles className="h-4 w-4" />
          </button>
        </div>
      </header>

      {/* Workspace */}
      <div className="relative flex min-h-0 flex-1">
        {/* Left sidebar */}
        <aside className={`absolute inset-y-0 left-0 z-20 flex w-64 flex-col border-r border-line bg-paper transition-transform duration-200 lg:relative lg:translate-x-0 ${leftOpen ? "translate-x-0" : "-translate-x-full"}`}>
          <div className="flex h-11 shrink-0 items-center justify-between border-b border-line px-4">
            <h2 className="text-xs font-semibold uppercase tracking-wider text-muted">Daftar isi</h2>
            <button onClick={() => setLeftOpen(false)} className="rounded p-1 text-muted hover:text-ink lg:hidden" aria-label="Tutup navigasi">
              <X className="h-4 w-4" />
            </button>
          </div>
          <nav className="flex-1 overflow-y-auto p-3" aria-label="Daftar bab">
            <ChapterTree
              chapters={chapters}
              activeChapterId={activeChapterId}
              onChange={(next) => {
                setChapters(next);
                if (project) saveProject({ ...project, chapters: next });
              }}
              onSelect={handleChapterClick}
            />
          </nav>
          <div className="shrink-0 border-t border-line p-3 space-y-0.5">
            <button className="flex w-full items-center gap-2 rounded-md px-3 py-2 text-sm text-muted hover:bg-accent-soft hover:text-ink">
              <Plus className="h-4 w-4" /> Tambah Bab
            </button>
            <button className="flex w-full items-center gap-2 rounded-md px-3 py-2 text-sm text-muted hover:bg-accent-soft hover:text-ink">
              <Settings className="h-4 w-4" /> Pengaturan Pedoman
            </button>
          </div>
        </aside>

        {leftOpen ? (
          <div className="absolute inset-0 z-10 bg-ink/30 lg:hidden" onClick={() => setLeftOpen(false)} aria-hidden="true" />
        ) : null}

        {/* Center editor */}
        <main className="flex min-w-0 flex-1 flex-col overflow-hidden">
          {/* Toolbar */}
          <div className="flex h-11 shrink-0 items-center gap-0.5 overflow-x-auto border-b border-line bg-paper px-3">
            {[Bold, Italic, Underline].map((Icon, i) => (
              <button key={i} className="flex h-7 w-7 shrink-0 items-center justify-center rounded text-muted hover:bg-accent-soft hover:text-ink" aria-label={["Tebal", "Miring", "Garis bawah"][i]}>
                <Icon className="h-3.5 w-3.5" />
              </button>
            ))}
            <div className="mx-1.5 h-4 w-px shrink-0 bg-line" />
            {[AlignLeft, AlignCenter, AlignRight].map((Icon, i) => (
              <button key={i} className="flex h-7 w-7 shrink-0 items-center justify-center rounded text-muted hover:bg-accent-soft hover:text-ink" aria-label={["Rata kiri", "Rata tengah", "Rata kanan"][i]}>
                <Icon className="h-3.5 w-3.5" />
              </button>
            ))}
            <div className="mx-1.5 h-4 w-px shrink-0 bg-line" />
            {[List, ListOrdered].map((Icon, i) => (
              <button key={i} className="flex h-7 w-7 shrink-0 items-center justify-center rounded text-muted hover:bg-accent-soft hover:text-ink" aria-label={["Daftar poin", "Daftar bernomor"][i]}>
                <Icon className="h-3.5 w-3.5" />
              </button>
            ))}
            <button
              onClick={() => document.getElementById("excel-import")?.click()}
              className="flex h-7 w-7 shrink-0 items-center justify-center rounded text-muted hover:bg-accent-soft hover:text-ink" aria-label="Import Excel/CSV"
            >
              <FileText className="h-3.5 w-3.5" />
            </button>
            <input
              id="excel-import"
              type="file"
              accept=".xlsx,.xls,.csv"
              className="sr-only"
              onChange={(e) => {
                const file = e.target.files?.[0];
                if (file) {
                  const reader = new FileReader();
                  reader.onload = (e: any) => {
                    const data = new Uint8Array(e.target.result);
                    const workbook = XLSX.read(data, { type: "array" });
                    const firstSheetName = workbook.SheetNames[0];
                    const rowObject: any[] = XLSX.utils.sheet_to_json(workbook.Sheets[firstSheetName]);
                    // Process row data and populate chapter content
                    if (rowObject.length > 0) {
                      const firstRow = rowObject[0];
                      // Simple: set content from first row values joined with newlines
                      setContent(String(firstRow ? Object.values(firstRow).join(" ") : ""));
                      setSaved(false);
                    }
                  };
                  reader.readAsArrayBuffer(file);
                }
              }}
            />
            <div className="mx-1.5 h-4 w-px shrink-0 bg-line" />
            <span className="shrink-0 rounded px-2 py-1 text-xs font-medium text-muted">Times New Roman · 12pt</span>
          </div>

          {/* Writing area */}
          <div className="flex-1 overflow-y-auto bg-canvas">
            <div className="mx-auto min-h-full max-w-[760px] bg-paper px-8 py-10 shadow-[0_0_0_1px_var(--line)] sm:px-12 sm:py-12 lg:px-16">
              {activeChapter ? (
                <h2 className="mb-8 text-center text-base font-bold uppercase leading-relaxed tracking-wide text-ink sm:text-lg">
                  BAB {toRomanNumeral(activeChapter.chapter_number)}<br />{activeChapter.title}
                </h2>
              ) : null}
              {activeSubchapter ? (
                <h3 className="mb-4 text-sm font-bold text-ink sm:text-base">
                  {activeSubchapter.id} {activeSubchapter.title}
                </h3>
              ) : null}
              <textarea
                value={content}
                onChange={(e) => handleContentChange(e.target.value)}
                className="min-h-[55vh] w-full resize-none bg-transparent font-serif text-[15px] leading-8 text-ink outline-none placeholder:text-muted/40 sm:text-base"
                placeholder="Mulai tulis konten bab di sini..."
                spellCheck={false}
                aria-label="Konten sub-bab"
              />
            </div>
          </div>
        </main>

        {/* Right sidebar - AI */}
        <aside className={`absolute inset-y-0 right-0 z-20 flex w-[300px] flex-col border-l border-line bg-paper transition-transform duration-200 xl:relative xl:translate-x-0 ${rightOpen ? "translate-x-0" : "translate-x-full"}`}>
          <div className="flex h-11 shrink-0 items-center justify-between border-b border-line px-4">
            <h2 className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-muted">
              <Sparkles className="h-3.5 w-3.5 text-accent" /> Asisten AI
            </h2>
            <button onClick={() => setRightOpen(false)} className="rounded p-1 text-muted hover:text-ink xl:hidden" aria-label="Tutup asisten AI">
              <X className="h-4 w-4" />
            </button>
          </div>
          <div className="flex-1 space-y-5 overflow-y-auto p-4">
            <div className="rounded-lg bg-accent-soft p-4">
              <h3 className="text-sm font-semibold text-ink">Tulis dengan AI</h3>
              <p className="mt-1 text-xs leading-5 text-muted">Instruksikan AI untuk menghasilkan teks akademik sesuai pedoman kampus Anda.</p>
            </div>

            <div className="space-y-2 border-t border-line pt-4">
              <div className="flex items-center justify-between">
                <h4 className="text-xs font-semibold text-muted">Referensi terverifikasi</h4>
                <span className="text-xs tabular-nums text-muted">{references.length}</span>
              </div>
              <select
                aria-label="Tipe sumber referensi"
                value={referenceType}
                onChange={(e) => setReferenceType(e.target.value as ReferenceSourceType)}
                className="min-h-9 w-full rounded-md border border-line bg-paper px-2 text-xs text-ink focus:border-accent focus:outline-none"
              >
                <option value="journal">Jurnal</option>
                <option value="book">Buku</option>
                <option value="regulation">Peraturan</option>
                <option value="web">Web</option>
              </select>
              <label className="flex min-h-10 cursor-pointer items-center justify-center gap-2 rounded-md border border-dashed border-line bg-paper px-3 text-xs font-semibold text-muted hover:border-accent hover:text-accent">
                {referenceBusy ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Upload className="h-3.5 w-3.5" />}
                Unggah PDF/DOCX
                <input
                  type="file"
                  accept=".pdf,.docx"
                  className="sr-only"
                  disabled={referenceBusy}
                  onChange={(e) => {
                    const file = e.target.files?.[0];
                    e.target.value = "";
                    handleReferenceUpload(file);
                  }}
                />
              </label>
              {referenceError ? (
                <p role="alert" className="rounded-md border border-red-200 bg-red-50 px-2.5 py-2 text-xs leading-5 text-red-800">
                  {referenceError}
                </p>
              ) : null}
              {references.length > 0 ? (
                <ul className="space-y-1.5">
                  {references.map((ref) => (
                    <li key={ref.id} className="flex items-start gap-2 rounded-md bg-canvas px-2.5 py-2">
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-xs font-medium text-ink">{ref.metadata?.title || "Tanpa judul"}</p>
                        <p className="text-[11px] text-muted">
                          {[ref.metadata?.authors?.[0], ref.metadata?.year, ref.metadata?.sourceType].filter(Boolean).join(" · ") || "Metadata minim"}
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => handleReferenceDelete(ref.id)}
                        disabled={referenceBusy}
                        aria-label={`Hapus referensi ${ref.metadata?.title || ref.id}`}
                        className="shrink-0 rounded p-1 text-muted hover:bg-red-50 hover:text-red-700 disabled:opacity-40"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="text-xs leading-5 text-muted">Belum ada referensi tersimpan. AI akan memakai penanda butuh referensi.</p>
              )}
            </div>
            <div className="space-y-2">
              <label htmlFor="ai-prompt" className="block text-xs font-semibold text-muted">Instruksi penulisan</label>
              <textarea
                id="ai-prompt"
                value={aiPrompt}
                onChange={(e) => setAiPrompt(e.target.value)}
                placeholder="Contoh: Tulis latar belakang tentang pentingnya teknologi dalam pendidikan..."
                className="h-28 w-full resize-none rounded-md border border-line bg-paper px-3 py-2.5 text-sm leading-6 text-ink placeholder:text-muted/50 focus:border-accent focus:outline-none focus:ring-2 focus:ring-accent/15"
              />
              <button
                onClick={handleAiGenerate}
                disabled={aiLoading || !aiPrompt.trim()}
                className="inline-flex min-h-10 w-full items-center justify-center gap-2 rounded-md bg-ink text-sm font-semibold text-white hover:bg-accent disabled:opacity-40"
              >
                {aiLoading ? <><Loader2 className="h-4 w-4 animate-spin" /> Menghasilkan...</> : <><Sparkles className="h-4 w-4" /> Hasilkan teks</>}
              </button>
            </div>
            {aiResult ? (
              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-semibold text-muted">Hasil</span>
                  {!aiResult.startsWith("Error:") ? (
                    <button onClick={insertAiResult} className="text-xs font-semibold text-accent underline decoration-line underline-offset-2 hover:decoration-accent">
                      Sisipkan ke dokumen
                    </button>
                  ) : null}
                </div>
                <div className={`rounded-md border p-3 text-sm leading-relaxed ${aiResult.startsWith("Error:") ? "border-red-200 bg-red-50 text-red-800" : "border-line bg-canvas text-ink"}`}>
                  {aiResult}
                </div>
              </div>
            ) : null}
            <div className="border-t border-line pt-4">
              <h4 className="text-xs font-semibold text-muted">Panduan cepat</h4>
              <ul className="mt-3 space-y-2.5">
                {[
                  { icon: FileText, text: "Gaya bahasa akademik formal" },
                  { icon: BookOpen, text: "Kutipan sesuai pedoman kampus" },
                  { icon: Sparkles, text: "Paragraf koheren dan padat" },
                ].map((item, i) => (
                  <li key={i} className="flex items-center gap-2.5 text-xs text-muted">
                    <item.icon className="h-3.5 w-3.5 shrink-0 text-accent/60" />
                    {item.text}
                  </li>
                ))}
              </ul>
            </div>
          </div>
        </aside>

        {rightOpen ? (
          <div className="absolute inset-0 z-10 bg-ink/30 xl:hidden" onClick={() => setRightOpen(false)} aria-hidden="true" />
        ) : null}
      </div>
    </div>
  );
}

export default function EditorPage() {
  return (
    <Suspense fallback={<div className="flex min-h-dvh items-center justify-center gap-3 bg-canvas text-sm text-muted"><Loader2 className="h-4 w-4 animate-spin" /> Memuat editor...</div>}>
      <EditorContent />
    </Suspense>
  );
}
