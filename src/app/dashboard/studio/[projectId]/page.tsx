"use client";

import { Suspense } from "react";
import { useState, useEffect } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import {
  ArrowLeft,
  Bold,
  Italic,
  Underline,
  AlignLeft,
  AlignCenter,
  AlignRight,
  List,
  ListOrdered,
  Download,
  Save,
  Sparkles,
  Menu,
  X,
  ChevronDown,
  Plus,
  FileText,
  BookOpen,
  Settings,
  Loader2,
  MoreHorizontal,
  Check,
  Clock,
} from "lucide-react";

interface Chapter {
  id: string;
  title: string;
  number: string;
  subchapters: { id: string; title: string }[];
}

const chapters: Chapter[] = [
  {
    id: "bab1",
    number: "BAB I",
    title: "PENDAHULUAN",
    subchapters: [
      { id: "1.1", title: "Latar Belakang" },
      { id: "1.2", title: "Rumusan Masalah" },
      { id: "1.3", title: "Tujuan Penelitian" },
      { id: "1.4", title: "Manfaat Penelitian" },
    ],
  },
  {
    id: "bab2",
    number: "BAB II",
    title: "TINJAUAN PUSTAKA",
    subchapters: [
      { id: "2.1", title: "Penelitian Terdahulu" },
      { id: "2.2", title: "Landasan Teori" },
      { id: "2.3", title: "Kerangka Pemikiran" },
    ],
  },
  {
    id: "bab3",
    number: "BAB III",
    title: "METODE PENELITIAN",
    subchapters: [
      { id: "3.1", title: "Jenis Penelitian" },
      { id: "3.2", title: "Subjek Penelitian" },
      { id: "3.3", title: "Teknik Pengumpulan Data" },
      { id: "3.4", title: "Analisis Data" },
    ],
  },
  {
    id: "bab4",
    number: "BAB IV",
    title: "HASIL DAN PEMBAHASAN",
    subchapters: [
      { id: "4.1", title: "Deskripsi Data" },
      { id: "4.2", title: "Analisis Statistik" },
      { id: "4.3", title: "Pembahasan" },
    ],
  },
  {
    id: "bab5",
    number: "BAB V",
    title: "KESIMPULAN DAN SARAN",
    subchapters: [
      { id: "5.1", title: "Kesimpulan" },
      { id: "5.2", title: "Saran" },
    ],
  },
];

function EditorContent() {
  const params = useParams();
  const projectId = params.projectId as string;

  const [projectTitle, setProjectTitle] = useState("Memuat proyek...");
  const [activeChapter, setActiveChapter] = useState("1.1");
  const [content, setContent] = useState("");
  const [leftSidebarOpen, setLeftSidebarOpen] = useState(false);
  const [rightSidebarOpen, setRightSidebarOpen] = useState(false);
  const [saved, setSaved] = useState(true);
  const [saveTime, setSaveTime] = useState<string>("");
  const [aiPrompt, setAiPrompt] = useState("");
  const [aiLoading, setAiLoading] = useState(false);
  const [aiResult, setAiResult] = useState("");
  const [expandedChapters, setExpandedChapters] = useState<Record<string, boolean>>({ bab1: true });

  useEffect(() => {
    const savedProjects = localStorage.getItem("skripsi_projects");
    if (savedProjects) {
      try {
        const projects = JSON.parse(savedProjects);
        const current = projects.find((p: { id: string }) => p.id === projectId);
        if (current) {
          setProjectTitle(current.title);
          const savedContent = localStorage.getItem(`content_${projectId}_1.1`);
          if (savedContent) setContent(savedContent);
          else {
            setContent(
              `Perkembangan teknologi informasi telah membawa perubahan signifikan dalam berbagai aspek kehidupan manusia. Di bidang pendidikan, pemanfaatan teknologi digital menjadi semakin relevan, terutama dalam mendukung proses pembelajaran jarak jauh.`

            );
          }
        }
      } catch (e) {
        console.error(e);
      }
    }
  }, [projectId]);

  const handleSave = () => {
    localStorage.setItem(`content_${projectId}_${activeChapter}`, content);
    setSaved(true);
    setSaveTime(new Date().toLocaleTimeString("id-ID", { hour: "2-digit", minute: "2-digit" }));
    setTimeout(() => setSaved(false), 3000);
  };

  const handleContentChange = (value: string) => {
    setContent(value);
    setSaved(false);
  };

  const handleAiGenerate = async () => {
    if (!aiPrompt.trim()) return;
    setAiLoading(true);
    setAiResult("");
    try {
      const res = await fetch("/api/ai/generate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          chapterTitle: "BAB I",
          subchapterTitle: "Latar Belakang",
          prompt: aiPrompt,
          guideline: {},
        }),
      });
      const data = await res.json();
      if (res.ok) {
        setAiResult(data.text || "");
      } else {
        setAiResult(`Error: ${data.error || "Gagal menghasilkan teks"}`);
      }
    } catch (err) {
      console.error(err);
      setAiResult("Error: Tidak dapat terhubung ke layanan AI.");
    } finally {
      setAiLoading(false);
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

  return (
    <div className="h-screen flex flex-col bg-gray-50 overflow-hidden">
      {/* Top Bar */}
      <header className="shrink-0 bg-white border-b border-gray-200 z-30">
        <div className="h-14 px-3 sm:px-4 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2 min-w-0">
            <button
              onClick={() => setLeftSidebarOpen(!leftSidebarOpen)}
              className="lg:hidden p-2 text-gray-600 hover:bg-gray-100 rounded-lg shrink-0"
              aria-label="Toggle chapter navigation"
            >
              {leftSidebarOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
            </button>

            <Link
              href="/dashboard"
              className="p-2 text-gray-500 hover:bg-gray-100 hover:text-gray-900 rounded-lg shrink-0"
              aria-label="Kembali ke dasbor"
            >
              <ArrowLeft className="w-5 h-5" />
            </Link>

            <div className="h-5 w-px bg-gray-200 hidden sm:block" />

            <div className="min-w-0 flex-1">
              <h1 className="text-sm sm:text-base font-semibold text-gray-900 truncate">{projectTitle}</h1>
              <p className="text-[11px] text-gray-500 hidden sm:block">Editor Skripsi · Bab I - Latar Belakang</p>
            </div>
          </div>

          <div className="flex items-center gap-1 sm:gap-2 shrink-0">
            <span className={`hidden md:inline-flex items-center gap-1.5 text-xs ${saved ? "text-emerald-600" : "text-amber-600"}`}>
              {saved ? <Check className="w-3.5 h-3.5" /> : <Clock className="w-3.5 h-3.5" />}
              {saved ? (saveTime ? `Tersimpan ${saveTime}` : "Tersimpan") : "Belum disimpan"}
            </span>

            <button
              onClick={handleSave}
              className="inline-flex items-center gap-2 px-3 py-2 text-sm font-medium text-gray-700 bg-white border border-gray-300 rounded-lg hover:bg-gray-50 transition-colors"
            >
              <Save className="w-4 h-4" />
              <span className="hidden sm:inline">Simpan</span>
            </button>

            <button
              className="inline-flex items-center gap-2 px-3 py-2 text-sm font-medium text-white bg-blue-600 rounded-lg hover:bg-blue-700 transition-colors"
            >
              <Download className="w-4 h-4" />
              <span className="hidden sm:inline">Ekspor DOCX</span>
            </button>

            <button
              onClick={() => setRightSidebarOpen(!rightSidebarOpen)}
              className="xl:hidden p-2 text-gray-600 hover:bg-gray-100 rounded-lg"
              aria-label="Toggle AI assistant"
            >
              <Sparkles className="w-5 h-5" />
            </button>
          </div>
        </div>
      </header>

      {/* Main Workspace */}
      <div className="flex flex-1 min-h-0 relative">
        {/* Left Sidebar - Chapter Navigation */}
        <aside
          className={`absolute lg:relative inset-y-0 left-0 z-20 w-72 bg-white border-r border-gray-200 flex flex-col transform transition-transform duration-200 ease-in-out ${
            leftSidebarOpen ? "translate-x-0" : "-translate-x-full lg:translate-x-0"
          }`}
        >
          <div className="h-12 px-4 flex items-center justify-between border-b border-gray-100 shrink-0">
            <h2 className="text-xs font-bold uppercase tracking-wider text-gray-500">Daftar Isi</h2>
            <button
              onClick={() => setLeftSidebarOpen(false)}
              className="lg:hidden p-1 text-gray-400 hover:text-gray-700 rounded"
              aria-label="Tutup navigasi"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          <div className="flex-1 overflow-y-auto p-3 space-y-1">
            {chapters.map((chapter) => (
              <div key={chapter.id}>
                <button
                  onClick={() => setExpandedChapters((prev) => ({ ...prev, [chapter.id]: !prev[chapter.id] }))}
                  className="w-full flex items-center justify-between px-3 py-2 text-left rounded-lg hover:bg-gray-50 text-sm font-semibold text-gray-800"
                >
                  <span className="flex items-center gap-2">
                    <ChevronDown
                      className={`w-3.5 h-3.5 text-gray-400 transition-transform ${expandedChapters[chapter.id] ? "" : "-rotate-90"}`}
                    />
                    <span className="truncate">{chapter.number} {chapter.title}</span>
                  </span>
                </button>

                {expandedChapters[chapter.id] && (
                  <div className="pl-5 space-y-0.5 mt-0.5">
                    {chapter.subchapters.map((sub) => (
                      <button
                        key={sub.id}
                        onClick={() => {
                          setActiveChapter(sub.id);
                          setLeftSidebarOpen(false);
                          const savedContent = localStorage.getItem(`content_${projectId}_${sub.id}`);
                          setContent(savedContent || "");
                        }}
                        className={`w-full text-left px-3 py-2 rounded-lg text-sm transition-colors ${
                          activeChapter === sub.id
                            ? "bg-blue-50 text-blue-700 font-medium border-l-2 border-blue-600"
                            : "text-gray-600 hover:bg-gray-50 hover:text-gray-900"
                        }`}
                      >
                        {sub.id} {sub.title}
                      </button>
                    ))}
                  </div>
                )}
              </div>
            ))}
          </div>

          <div className="p-3 border-t border-gray-100 shrink-0">
            <button className="w-full flex items-center gap-2 px-3 py-2 text-sm text-gray-600 hover:bg-gray-50 rounded-lg">
              <Plus className="w-4 h-4" /> Tambah Bab
            </button>
            <button className="w-full flex items-center gap-2 px-3 py-2 text-sm text-gray-600 hover:bg-gray-50 rounded-lg">
              <Settings className="w-4 h-4" /> Pengaturan Pedoman
            </button>
          </div>
        </aside>

        {/* Mobile overlay for left sidebar */}
        {leftSidebarOpen && (
          <div
            className="absolute inset-0 bg-black/30 z-10 lg:hidden"
            onClick={() => setLeftSidebarOpen(false)}
          />
        )}

        {/* Center - Editor */}
        <main className="flex-1 min-w-0 flex flex-col bg-gray-100 overflow-hidden">
          {/* Formatting Toolbar */}
          <div className="shrink-0 bg-white border-b border-gray-200 px-3 py-2 flex items-center gap-0.5 overflow-x-auto scrollbar-none">
            <div className="flex items-center gap-0.5 shrink-0">
              <button className="p-2 text-gray-600 hover:bg-gray-100 rounded" title="Bold"><Bold className="w-4 h-4" /></button>
              <button className="p-2 text-gray-600 hover:bg-gray-100 rounded" title="Italic"><Italic className="w-4 h-4" /></button>
              <button className="p-2 text-gray-600 hover:bg-gray-100 rounded" title="Underline"><Underline className="w-4 h-4" /></button>
            </div>
            <div className="w-px h-5 bg-gray-200 mx-2 shrink-0" />
            <div className="flex items-center gap-0.5 shrink-0">
              <button className="p-2 text-gray-600 hover:bg-gray-100 rounded" title="Align left"><AlignLeft className="w-4 h-4" /></button>
              <button className="p-2 text-gray-600 hover:bg-gray-100 rounded" title="Align center"><AlignCenter className="w-4 h-4" /></button>
              <button className="p-2 text-gray-600 hover:bg-gray-100 rounded" title="Align right"><AlignRight className="w-4 h-4" /></button>
            </div>
            <div className="w-px h-5 bg-gray-200 mx-2 shrink-0" />
            <div className="flex items-center gap-0.5 shrink-0">
              <button className="p-2 text-gray-600 hover:bg-gray-100 rounded" title="Bullet list"><List className="w-4 h-4" /></button>
              <button className="p-2 text-gray-600 hover:bg-gray-100 rounded" title="Numbered list"><ListOrdered className="w-4 h-4" /></button>
            </div>
            <div className="w-px h-5 bg-gray-200 mx-2 shrink-0" />
            <div className="flex items-center gap-0.5 shrink-0">
              <button className="p-2 text-gray-600 hover:bg-gray-100 rounded text-xs font-semibold">Times</button>
              <button className="p-2 text-gray-600 hover:bg-gray-100 rounded text-xs">12pt</button>
              <button className="p-2 text-gray-600 hover:bg-gray-100 rounded" title="More"><MoreHorizontal className="w-4 h-4" /></button>
            </div>
          </div>

          {/* Document Canvas */}
          <div className="flex-1 overflow-y-auto p-4 sm:p-8 lg:p-12">
            <div className="max-w-[210mm] mx-auto bg-white shadow-md border border-gray-200 min-h-full rounded-sm p-6 sm:p-12 lg:p-16">
              <h2 className="text-center text-base sm:text-lg font-bold uppercase tracking-wide text-gray-900 mb-8">
                BAB I<br />PENDAHULUAN
              </h2>
              <h3 className="text-sm sm:text-base font-bold text-gray-900 mb-4">
                {activeChapter} {chapters.find(c => c.subchapters.some(s => s.id === activeChapter))?.subchapters.find(s => s.id === activeChapter)?.title}
              </h3>
              <textarea
                value={content}
                onChange={(e) => handleContentChange(e.target.value)}
                className="w-full min-h-[60vh] text-sm sm:text-base leading-7 sm:leading-8 text-justify bg-transparent resize-none outline-none font-serif text-gray-900"
                placeholder="Mulai tulis konten bab di sini..."
                spellCheck={false}
              />
            </div>
          </div>
        </main>

        {/* Right Sidebar - AI Assistant */}
        <aside
          className={`absolute xl:relative inset-y-0 right-0 z-20 w-[340px] bg-white border-l border-gray-200 flex flex-col transform transition-transform duration-200 ease-in-out ${
            rightSidebarOpen ? "translate-x-0" : "translate-x-full xl:translate-x-0"
          }`}
        >
          <div className="h-12 px-4 flex items-center justify-between border-b border-gray-100 shrink-0">
            <h2 className="text-xs font-bold uppercase tracking-wider text-gray-500 flex items-center gap-2">
              <Sparkles className="w-4 h-4 text-amber-500" />
              Asisten AI
            </h2>
            <button
              onClick={() => setRightSidebarOpen(false)}
              className="xl:hidden p-1 text-gray-400 hover:text-gray-700 rounded"
              aria-label="Tutup asisten AI"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          <div className="flex-1 overflow-y-auto p-4 space-y-4">
            <div className="bg-gradient-to-br from-blue-50 to-indigo-50 p-4 rounded-lg border border-blue-100">
              <h3 className="text-sm font-semibold text-blue-900 mb-1">Tulis dengan AI</h3>
              <p className="text-xs text-blue-700">Berikan instruksi untuk menghasilkan teks akademik sesuai pedoman kampus.</p>
            </div>

            <div className="space-y-2">
              <label className="text-xs font-semibold text-gray-700">Instruksi Penulisan</label>
              <textarea
                value={aiPrompt}
                onChange={(e) => setAiPrompt(e.target.value)}
                placeholder="Contoh: Tulis paragraf latar belakang tentang pentingnya teknologi dalam pendidikan..."
                className="w-full h-28 p-3 text-sm border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 outline-none resize-none"
              />
              <button
                onClick={handleAiGenerate}
                disabled={aiLoading || !aiPrompt.trim()}
                className="w-full py-2.5 bg-blue-600 text-white text-sm font-medium rounded-lg hover:bg-blue-700 transition-colors flex items-center justify-center gap-2 disabled:opacity-50 disabled:cursor-not-allowed"
              >
                {aiLoading ? <><Loader2 className="w-4 h-4 animate-spin" /> Menghasilkan...</> : <><Sparkles className="w-4 h-4" /> Hasilkan Teks</>}
              </button>
            </div>

            {aiResult && (
              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <label className="text-xs font-semibold text-gray-700">Hasil</label>
                  {!aiResult.startsWith("Error:") && (
                    <button onClick={insertAiResult} className="text-xs text-blue-600 font-semibold hover:underline">
                      Sisipkan ke Dokumen
                    </button>
                  )}
                </div>
                <div className={`p-3 text-sm leading-relaxed rounded-lg border ${aiResult.startsWith("Error:") ? "bg-red-50 border-red-200 text-red-700" : "bg-gray-50 border-gray-200 text-gray-700"}`}>
                  {aiResult}
                </div>
              </div>
            )}

            <div className="pt-4 border-t border-gray-100 space-y-2">
              <h4 className="text-xs font-semibold text-gray-700">Panduan Cepat</h4>
              {[
                { icon: FileText, text: "Gaya bahasa akademik formal" },
                { icon: BookOpen, text: "Kutipan sesuai pedoman" },
                { icon: Sparkles, text: "Paragraf koheren & padat" },
              ].map((item, i) => (
                <div key={i} className="flex items-center gap-2 text-xs text-gray-600">
                  <item.icon className="w-3.5 h-3.5 text-gray-400 shrink-0" />
                  {item.text}
                </div>
              ))}
            </div>
          </div>
        </aside>

        {/* Mobile overlay for right sidebar */}
        {rightSidebarOpen && (
          <div
            className="absolute inset-0 bg-black/30 z-10 xl:hidden"
            onClick={() => setRightSidebarOpen(false)}
          />
        )}
      </div>
    </div>
  );
}

export default function EditorPage() {
  return (
    <Suspense fallback={<div className="flex min-h-screen items-center justify-center text-sm text-neutral-500">Memuat editor...</div>}>
      <EditorContent />
    </Suspense>
  );
}
