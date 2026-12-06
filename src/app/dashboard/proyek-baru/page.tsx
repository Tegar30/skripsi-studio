"use client";

import { Suspense, useEffect, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import {
  Plus, BookOpen, Layout, FileText, Search, Upload,
  ArrowUp, ArrowDown, Trash2, Sparkles, X, Loader2,
} from "lucide-react";
import Modal from "@/components/ui/Modal";
import { createClient, authFetch } from "@/lib/supabase";

// --- Types ---
type SubChapter = { id: string; title: string };
type Chapter = { id: string; title: string; subChapters: SubChapter[] };
type UploadInfo = { name: string; size: number };
type ReferenceMetadata = {
  title: string;
  authors: string[];
  year: number | null;
  sourceType: "journal" | "book" | "regulation" | "web";
  fileName: string;
};
type RefFile = UploadInfo & { file: File; extractedText: string; metadata: ReferenceMetadata };
type StageKey = "pra_proposal" | "proposal" | "full";

const STAGES: { id: StageKey; label: string; desc: string }[] = [
  { id: "pra_proposal", label: "Pra-proposal (Bab I saja)", desc: "Fokus pada latar belakang, rumusan masalah, dan tujuan." },
  { id: "proposal", label: "Proposal (Bab I-III)", desc: "Hingga tinjauan pustaka dan metode penelitian." },
  { id: "full", label: "Skripsi Penuh (Bab I-V)", desc: "Seluruh bab dari pendahuluan hingga penutup." },
];
const TYPES = ["Skripsi (S1)", "Ubah Skripsi ke Artikel"];
const METHODS = [
  "Kualitatif", "Kuantitatif", "Kuantitatif - Data Sekunder", "Studi Pustaka",
  "PTK", "R&D", "Mixed Method", "Hukum Normatif", "Hukum Empiris", "Eksperimen / Rekayasa",
];
const CITATIONS = ["APA 7th", "Harvard", "IEEE", "Vancouver", "MLA 9th", "Chicago", "Chicago Fullnote", "Turabian"];

const DEFAULT_CHAPTERS: Chapter[] = [
  { id: "1", title: "BAB I: PENDAHULUAN", subChapters: [{ id: "1.1", title: "Latar Belakang" }, { id: "1.2", title: "Rumusan Masalah" }, { id: "1.3", title: "Tujuan Penelitian" }] },
  { id: "2", title: "BAB II: TINJAUAN PUSTAKA", subChapters: [{ id: "2.1", title: "Landasan Teori" }, { id: "2.2", title: "Penelitian Terdahulu" }] },
  { id: "3", title: "BAB III: METODE PENELITIAN", subChapters: [{ id: "3.1", title: "Desain Penelitian" }, { id: "3.2", title: "Teknik Pengumpulan Data" }] },
  { id: "4", title: "BAB IV: HASIL DAN PEMBAHASAN", subChapters: [{ id: "4.1", title: "Hasil Penelitian" }, { id: "4.2", title: "Pembahasan" }] },
  { id: "5", title: "BAB V: PENUTUP", subChapters: [{ id: "5.1", title: "Kesimpulan" }, { id: "5.2", title: "Saran" }] },
];
const freshChapters = () => JSON.parse(JSON.stringify(DEFAULT_CHAPTERS)) as Chapter[];

function buildChapterTemplates(chapters: Chapter[]) {
  return Object.fromEntries(
    chapters.map((chapter, index) => [
      String(index + 1),
      {
        title: chapter.title,
        subchapters: chapter.subChapters.map((sub) => `${sub.id} ${sub.title}`.trim()),
      },
    ])
  );
}

async function saveReferenceToDb(
  supabase: ReturnType<typeof createClient>,
  userId: string,
  projectId: string,
  ref: RefFile
): Promise<boolean> {
  let fileUrl: string | undefined;
  try {
    const safeName = ref.file.name.replace(/[^a-zA-Z0-9._-]+/g, "-");
    const path = `${userId}/${projectId}/${crypto.randomUUID()}-${safeName}`;
    const { error } = await supabase.storage.from("reference-docs").upload(path, ref.file, {
      contentType: ref.file.type,
      upsert: false,
    });
    if (!error) fileUrl = path;
  } catch {
    fileUrl = undefined;
  }

  const res = await authFetch("/api/references", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      projectId,
      fileUrl,
      extractedText: ref.extractedText,
      metadata: {
        ...ref.metadata,
        year: ref.metadata.year ?? new Date().getFullYear(),
      },
    }),
  });
  return res.ok;
}

// --- Shared UI (module scope agar tidak dibuat ulang saat render) ---
const labelCls = "block text-xs text-gray-400 font-medium";
const valueCls = "block font-bold text-gray-800";
const btnCls = "shrink-0 px-3 py-1.5 text-xs font-bold text-blue-600 bg-blue-50 rounded-lg group-hover:bg-blue-100 transition-colors";
const inputCls = "w-full p-3 bg-gray-50 rounded-xl border-none focus:ring-2 focus:ring-blue-500 font-medium";
const optCls = (active: boolean) =>
  `w-full p-4 rounded-xl border-2 text-left font-bold transition-all ${active ? "border-blue-600 bg-blue-50 text-blue-700" : "border-gray-100 hover:border-gray-200 text-gray-600"}`;

function Row({ label, value, action, onClick }: { label: string; value: string; action: string; onClick: () => void }) {
  return (
    <button type="button" onClick={onClick} className="w-full flex items-center justify-between gap-4 py-3 text-left group">
      <span className="space-y-0.5">
        <span className={labelCls}>{label}</span>
        <span className={valueCls}>{value}</span>
      </span>
      <span className={btnCls}>{action}</span>
    </button>
  );
}

function NewProjectForm() {
  const router = useRouter();
  const params = useSearchParams();
  const supabase = createClient();

  // --- Main State ---
  const [title, setTitle] = useState("");
  const [type, setType] = useState(TYPES[0]);
  const [method, setMethod] = useState("Kuantitatif");
  const [stage, setStage] = useState<StageKey>("full");
  const [studentName, setStudentName] = useState("");
  const [studentNim, setStudentNim] = useState("");
  const [universityName, setUniversityName] = useState("");
  const [major, setMajor] = useState("");
  const [faculty, setFaculty] = useState("");
  const [campusLogo, setCampusLogo] = useState<string | null>(null);
  const [citationStyle, setCitationStyle] = useState("APA 7th");
  const [minYear, setMinYear] = useState(2015);
  const [refOrigin, setRefOrigin] = useState("Campuran");
  const [refSource, setRefSource] = useState("Umum");
  const [language, setLanguage] = useState("Indonesia");
  const [internetSearch, setInternetSearch] = useState(true);
  const [chapters, setChapters] = useState<Chapter[]>(freshChapters);
  const [customChapter, setCustomChapter] = useState(false);
  const [guidelineText, setGuidelineText] = useState("");
  const [initialDataText, setInitialDataText] = useState("");
  const [initialDataFile, setInitialDataFile] = useState<UploadInfo | null>(null);
  const [refFiles, setRefFiles] = useState<RefFile[]>([]);

  // --- UI State ---
  const [modal, setModal] = useState<string | null>(null);
  const [searchMethod, setSearchMethod] = useState("");
  const [activeChapter, setActiveChapter] = useState(0);
  const [busy, setBusy] = useState<string | null>(null);
  const [notice, setNotice] = useState("");
  const close = () => setModal(null);

  // Prefill dari brainstorming + nama akun login.
  useEffect(() => {
    const t = params.get("title");
    const m = params.get("method");
    if (t) setTitle(t);
    if (m && METHODS.includes(m)) setMethod(m);
    supabase.auth.getUser().then(({ data }) => {
      const name = data.user?.user_metadata?.full_name || data.user?.user_metadata?.name;
      if (name) setStudentName((prev) => prev || name);
    }).catch(() => {});
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Prefill profil akademik + gaya sitasi dari /api/account/settings.
  useEffect(() => {
    const loadDefaults = async () => {
      try {
        const res = await authFetch("/api/account/settings");
        if (res.ok) {
          const data = await res.json();
          if (data.settings) {
            const s = data.settings;
            if (s.full_name) setStudentName((prev) => prev || s.full_name);
            if (s.nim) setStudentNim((prev) => prev || s.nim);
            if (s.university_name) setUniversityName((prev) => prev || s.university_name);
            if (s.faculty) setFaculty((prev) => prev || s.faculty);
            if (s.major) setMajor((prev) => prev || s.major);
            if (s.citation_style) setCitationStyle(s.citation_style);
          }
        }
      } catch { /* abaikan, gunakan nilai default */ }
    };
    loadDefaults();
  }, []);

  const flash = (msg: string) => { setNotice(msg); setTimeout(() => setNotice(""), 4000); };

  // --- File helpers ---
  const readFile = (file: File, maxMB: number): Promise<string> => {
    if (file.size > maxMB * 1024 * 1024) return Promise.reject(new Error(`Ukuran file melebihi ${maxMB} MB`));
    return new Promise((resolve, reject) => {
      const r = new FileReader();
      r.onload = () => resolve(r.result as string);
      r.onerror = () => reject(new Error("Gagal membaca file"));
      r.readAsDataURL(file);
    });
  };

  const onLogo = async (f?: File) => {
    if (!f) return;
    if (!/image\/(png|jpeg)/.test(f.type)) return flash("Logo harus PNG atau JPG.");
    try { setCampusLogo(await readFile(f, 2)); } catch (e) { flash((e as Error).message); }
  };

  const extractFile = async (f: File): Promise<{ extractedText: string; suggestedMetadata?: Partial<ReferenceMetadata> }> => {
    const fd = new FormData();
    fd.append("file", f);
    const res = await authFetch("/api/references/extract", { method: "POST", body: fd });
    const json = await res.json();
    const extractedText = String(json.extractedText || "");
    if (!res.ok || !extractedText) throw new Error(json.error || "Gagal mengekstrak file");
    return { extractedText, suggestedMetadata: json.suggestedMetadata };
  };

  const onGuideline = async (f?: File) => {
    if (!f) return;
    if (f.size > 15 * 1024 * 1024) return flash("Pedoman maksimal 15 MB.");
    setBusy("pedoman");
    try {
      const extracted = await extractFile(f);
      setGuidelineText(extracted.extractedText);
      setCustomChapter(true);
      flash(`Pedoman "${f.name}" berhasil diekstrak.`);
    } catch (e) { flash((e as Error).message); } finally { setBusy(null); }
  };

  const onInitialFile = async (f?: File) => {
    if (!f) return;
    if (f.size > 10 * 1024 * 1024) return flash("File data awal maksimal 10 MB.");
    try {
      setBusy("dataAwal");
      await extractFile(f); // validasi format & isi lewat API
      setInitialDataFile({ name: f.name, size: f.size });
    } catch (e) { flash((e as Error).message); } finally { setBusy(null); }
  };

  const onRefFiles = async (list: FileList | null) => {
    if (!list) return;
    setBusy("artikel");
    try {
      let count = refFiles.length;
      for (const f of Array.from(list)) {
        if (count >= 20) { flash("Maksimal 20 file referensi."); break; }
        if (f.size > 15 * 1024 * 1024) { flash(`"${f.name}" melebihi 15 MB.`); continue; }
        const extracted = await extractFile(f);
        const suggested = extracted.suggestedMetadata ?? {};
        const sourceType = ["journal", "book", "regulation", "web"].includes(String(suggested.sourceType))
          ? (suggested.sourceType as ReferenceMetadata["sourceType"])
          : "journal";
        setRefFiles((prev) => [...prev, {
          name: f.name,
          size: f.size,
          file: f,
          extractedText: extracted.extractedText,
          metadata: {
            title: String(suggested.title || f.name.replace(/\.[^.]+$/, "")).slice(0, 300),
            authors: Array.isArray(suggested.authors) ? suggested.authors.map(String).slice(0, 20) : [],
            year: typeof suggested.year === "number" ? suggested.year : null,
            sourceType,
            fileName: f.name,
          },
        }]);
        count += 1;
      }
    } catch (e) { flash((e as Error).message); } finally { setBusy(null); }
  };

  // --- Chapter helpers ---
  const patchChapter = (fn: (ch: Chapter) => void) => {
    setChapters((prev) => {
      const next = [...prev];
      const ch = { ...next[activeChapter], subChapters: [...next[activeChapter].subChapters] };
      fn(ch);
      next[activeChapter] = ch;
      return next;
    });
  };
  const addSub = () => patchChapter((ch) => ch.subChapters.push({ id: `${ch.id}.${ch.subChapters.length + 1}`, title: "" }));
  const removeSub = (i: number) => patchChapter((ch) => { ch.subChapters.splice(i, 1); });
  const moveSub = (i: number, dir: -1 | 1) => patchChapter((ch) => {
    const j = i + dir;
    if (j < 0 || j >= ch.subChapters.length) return;
    [ch.subChapters[i], ch.subChapters[j]] = [ch.subChapters[j], ch.subChapters[i]];
  });
  const addChapter = () => {
    const n = chapters.length + 1;
    setChapters([...chapters, { id: String(n), title: `BAB ${n}`, subChapters: [{ id: `${n}.1`, title: "" }] }]);
    setActiveChapter(n - 1);
  };
  const resetChapter = () => patchChapter((ch) => {
    const def = DEFAULT_CHAPTERS[activeChapter];
    ch.subChapters = def ? JSON.parse(JSON.stringify(def.subChapters)) : [];
  });

  const suggestAI = async () => {
    const ch = chapters[activeChapter];
    setBusy("ai");
    try {
      const res = await authFetch("/api/ai/generate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          chapterTitle: ch.title,
          subchapterTitle: "Saran struktur sub-bab",
          prompt: `Berikan 5 saran judul sub-bab untuk ${ch.title} pada skripsi berjudul "${title || "penelitian"}" dengan metode ${method}. Jawab hanya daftar, satu judul per baris, tanpa penomoran.`,
          guideline: guidelineText ? { pedoman: guidelineText.slice(0, 4000) } : {},
        }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || "AI gagal merespons");
      const lines = String(json.text || "").split("\n").map((l: string) => l.replace(/^[-*\d.\s]+/, "").trim()).filter(Boolean);
      if (!lines.length) throw new Error("AI tidak memberi saran");
      patchChapter((c) => {
        lines.forEach((title: string, i: number) => c.subChapters.push({ id: `${c.id}.${c.subChapters.length + i + 1}`, title }));
      });
    } catch (e) { flash((e as Error).message); } finally { setBusy(null); }
  };

  // --- Save ---
  const handleSave = async () => {
    if (!title.trim()) return flash("Judul penelitian wajib diisi.");
    if (!method) return flash("Metode penelitian wajib dipilih.");
    setBusy("save");

    const payload = {
      title, type, method, stage, studentName, studentNim, universityName, major, faculty,
      campusLogo, citationStyle, minYear, refOrigin, refSource, language, internetSearch,
      chapters, customChapter, guidelineText, initialDataText, initialDataFile,
      refFiles: refFiles.map(({ name, size }) => ({ name, size })),
      updated_at: new Date().toISOString(),
    };
    let projectId = crypto.randomUUID();

    try {
      const { data: auth } = await supabase.auth.getUser();
      if (auth.user) {
        let guidelineId: string | null = null;
        if (guidelineText.trim()) {
          const { data: guidelineRow } = await supabase
            .from("writing_guidelines")
            .insert({
              user_id: auth.user.id,
              campus_name: universityName.trim() || title.trim() || "Pedoman Proyek",
              is_public_template: false,
              typography: {},
              page_setup: {},
              numbering_rules: {},
              chapter_templates: buildChapterTemplates(chapters),
            })
            .select("id")
            .single();
          guidelineId = guidelineRow?.id ?? null;
        }

        const { data: row, error } = await supabase.from("projects").insert({
          user_id: auth.user.id,
          guideline_id: guidelineId,
          title,
          research_type: type.includes("Artikel") ? "Artikel Ilmiah" : "Skripsi S1",
          method,
          stage,
          custom_outline: customChapter ? chapters : null,
          student_name: studentName,
          student_nim: studentNim,
          university_name: universityName,
          major,
          faculty,
          logo_url: campusLogo,
          citation_style: citationStyle,
          initial_data_text: initialDataText,
          ref_settings: { minYear, refOrigin, refSource, language, internetSearch },
        }).select("id").single();
        if (error) throw error;
        projectId = row.id;
        // ponytail: tabel chapters dibatasi nomor 1-6; outline penuh tetap di custom_outline.
        await supabase.from("chapters").insert(
          chapters.slice(0, 6).map((ch, i) => ({
            project_id: projectId,
            chapter_number: i + 1,
            title: ch.title,
            subchapters: ch.subChapters,
          }))
        );

        if (refFiles.length > 0) {
          const results = await Promise.allSettled(
            refFiles.map((ref) => saveReferenceToDb(supabase, auth.user.id, projectId, ref))
          );
          const failed = results.filter((result) => result.status === "rejected" || result.value === false).length;
          if (failed > 0) flash(`${failed} referensi gagal disimpan ke database.`);
        }
      }
    } catch {
      flash("Supabase tidak tersedia. Proyek disimpan lokal di perangkat ini.");
    }

    try {
      localStorage.setItem(`project_${projectId}`, JSON.stringify({ id: projectId, ...payload }));
      const list = JSON.parse(localStorage.getItem("skripsi_projects") || "[]");
      list.unshift({ id: projectId, title, method, stage, updated_at: payload.updated_at });
      localStorage.setItem("skripsi_projects", JSON.stringify(list));
    } catch { /* localStorage penuh/di-blok: lanjut ke studio */ }

    setBusy(null);
    router.push(`/dashboard/studio/${projectId}`);
  };

  // --- Shared UI ---
  const rowCls = "w-full flex items-center justify-between gap-4 py-3 text-left group";
  const valueCls = "font-bold text-gray-800";
  const labelCls = "text-xs text-gray-400 font-medium";
  const btnCls = "shrink-0 px-3 py-1.5 text-xs font-bold text-blue-600 bg-blue-50 rounded-lg group-hover:bg-blue-100 transition-colors";
  const inputCls = "w-full p-3 bg-gray-50 rounded-xl border-none focus:ring-2 focus:ring-blue-500 font-medium";
  const optCls = (active: boolean) =>
    `w-full p-4 rounded-xl border-2 text-left font-bold transition-all ${active ? "border-blue-600 bg-blue-50 text-blue-700" : "border-gray-100 hover:border-gray-200 text-gray-600"}`;

  const Row = ({ label, value, action, onClick }: { label: string; value: string; action: string; onClick: () => void }) => (
    <button type="button" className={rowCls} onClick={onClick}>
      <span className="space-y-0.5">
        <span className={`block ${labelCls}`}>{label}</span>
        <span className={`block ${valueCls}`}>{value}</span>
      </span>
      <span className={btnCls}>{action}</span>
    </button>
  );

  return (
    <div className="max-w-4xl mx-auto px-4 py-8 pb-32 space-y-8">
      {notice && (
        <div role="status" className="fixed top-4 left-1/2 -translate-x-1/2 z-[60] max-w-[92vw] bg-gray-900 text-white text-sm font-medium px-4 py-3 rounded-xl shadow-lg">
          {notice}
        </div>
      )}

      {/* Header */}
      <div className="space-y-1">
        <h1 className="text-2xl font-bold text-gray-900">Buat Proyek Baru</h1>
        <p className="text-gray-500">Isi data singkat di bawah. Klik tiap bagian untuk memilih detailnya.</p>
        <Link href="/dashboard/pedoman" className="inline-block text-blue-600 font-medium hover:underline">
          Pakai pedoman kampus dari katalog
        </Link>
      </div>

      {/* Bagian 1 */}
      <section className="space-y-4">
        <h2 className="text-xs font-bold text-gray-400 uppercase tracking-widest">Bagian 1 dari 4: Judul dan penelitian</h2>

        <div className="p-5 bg-white rounded-2xl shadow-sm border border-gray-100 space-y-3">
          <div className="flex justify-between items-center gap-2">
            <label htmlFor="judul" className="text-sm font-semibold text-gray-700">Judul penelitian</label>
            <Link href="/dashboard/brainstorming" className="text-xs text-blue-600 font-medium">Belum punya judul?</Link>
          </div>
          <textarea
            id="judul"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="Ketik judul penelitian Anda di sini..."
            className="w-full p-4 bg-gray-50 border-none rounded-xl focus:ring-2 focus:ring-blue-500 min-h-[100px] resize-none"
          />
        </div>

        <div className="px-5 py-2 bg-white rounded-2xl shadow-sm border border-gray-100 divide-y divide-gray-100">
          <Row label="Jenis penelitian" value={type} action="Ubah" onClick={() => setModal("jenis")} />
          <Row label="Metode penelitian" value={method} action="Pilih" onClick={() => setModal("metode")} />
          <Row label="Tahap pengerjaan" value={STAGES.find((s) => s.id === stage)!.label} action="Ubah" onClick={() => setModal("tahap")} />
        </div>

        <div className="p-5 bg-white rounded-2xl shadow-sm border border-gray-100">
          <Row
            label="Pedoman dan struktur bab kustom"
            value={customChapter ? `Struktur kustom (${chapters.length} Bab)` : "Struktur standar 5 Bab"}
            action="Atur Bab & Pedoman"
            onClick={() => setModal("pedoman")}
          />
        </div>
      </section>

      {/* Bagian 2 */}
      <section className="space-y-4">
        <h2 className="text-xs font-bold text-gray-400 uppercase tracking-widest">Bagian 2 dari 4: Identitas dan kampus</h2>
        <div className="p-6 bg-white rounded-2xl shadow-sm border border-gray-100 grid grid-cols-1 md:grid-cols-2 gap-4">
          {([
            ["Nama lengkap", studentName, setStudentName, "nama"],
            ["NIM", studentNim, setStudentNim, "nim"],
            ["Nama kampus", universityName, setUniversityName, "kampus"],
            ["Jurusan / Program studi", major, setMajor, "jurusan"],
            ["Fakultas", faculty, setFaculty, "fakultas"],
          ] as const).map(([label, value, setter, id]) => (
            <div key={id} className="space-y-1.5">
              <label htmlFor={id} className="text-xs font-bold text-gray-400 uppercase">{label}</label>
              <input id={id} type="text" value={value} onChange={(e) => setter(e.target.value)} className={inputCls} placeholder={`Masukkan ${label.toLowerCase()}`} />
            </div>
          ))}
          <div className="space-y-1.5">
            <label htmlFor="logo" className="text-xs font-bold text-gray-400 uppercase">Logo kampus (PNG/JPG, maks 2 MB)</label>
            <div className="flex items-center gap-3">
              <label className="flex-1 flex items-center justify-center gap-2 p-3 bg-gray-50 rounded-xl border-2 border-dashed border-gray-200 text-gray-500 hover:bg-gray-100 transition-colors cursor-pointer">
                <Upload size={18} />
                <span className="text-sm font-medium">{campusLogo ? "Ganti logo" : "Unggah logo"}</span>
                <input id="logo" type="file" accept="image/png,image/jpeg" className="sr-only" onChange={(e) => onLogo(e.target.files?.[0])} />
              </label>
              <div className="w-12 h-12 shrink-0 bg-gray-100 rounded-lg flex items-center justify-center overflow-hidden border border-gray-200">
                {campusLogo ? <img src={campusLogo} alt="Logo kampus" className="w-full h-full object-contain" /> : <BookOpen size={24} className="text-gray-400" />}
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Bagian 3 */}
      <section className="space-y-4">
        <h2 className="text-xs font-bold text-gray-400 uppercase tracking-widest">Bagian 3 dari 4: Referensi dan sitasi</h2>
        <div className="px-5 py-2 bg-white rounded-2xl shadow-sm border border-gray-100 divide-y divide-gray-100">
          <Row label="Gaya sitasi aktif" value={citationStyle} action="Ganti" onClick={() => setModal("sitasi")} />
          <Row label="Pengaturan lanjutan referensi dan penulisan" value={`Min. ${minYear} · ${refSource} · ${language}`} action="Atur" onClick={() => setModal("lanjutan")} />
        </div>
        <div className="p-5 bg-white rounded-2xl shadow-sm border border-gray-100 space-y-3">
          <p className="text-sm font-semibold text-gray-700">Data awal dan sumber wajib</p>
          <div className="flex flex-col sm:flex-row gap-3">
            <button onClick={() => setModal("dataAwal")} className="flex-1 p-4 bg-gray-50 rounded-xl flex flex-col items-center gap-2 hover:bg-gray-100 transition-colors">
              <Plus className="text-blue-600" />
              <span className="text-sm font-bold text-gray-800">Tambah Data Awal / File</span>
              {(initialDataText || initialDataFile) && <span className="text-xs text-blue-600 font-medium">Sudah diisi</span>}
            </button>
            <button onClick={() => setModal("artikel")} className="flex-1 p-4 bg-gray-50 rounded-xl flex flex-col items-center gap-2 hover:bg-gray-100 transition-colors">
              <Layout className="text-blue-600" />
              <span className="text-sm font-bold text-gray-800">Unggah Artikel / Buku ({refFiles.length}/20)</span>
            </button>
          </div>
        </div>
      </section>

      {/* Bagian 4 */}
      <section className="space-y-4">
        <h2 className="text-xs font-bold text-gray-400 uppercase tracking-widest">Bagian 4 dari 4: Tinjau dan buat</h2>
        <div className="p-6 bg-blue-50 rounded-2xl border border-blue-100 grid grid-cols-2 md:grid-cols-3 gap-y-4 gap-x-6">
          <div className="col-span-2 md:col-span-3">
            <p className="text-xs text-blue-400 font-bold uppercase mb-1">Judul</p>
            <p className="font-bold text-blue-900 line-clamp-2">{title || "(Judul belum diisi)"}</p>
          </div>
          {([
            ["Metode", method],
            ["Tahap", STAGES.find((s) => s.id === stage)!.label],
            ["Identitas kampus", universityName || studentNim || "-"],
            ["Gaya sitasi", citationStyle],
            ["Bab aktif", `${customChapter ? chapters.length : 5} Bab`],
          ] as const).map(([label, value]) => (
            <div key={label}>
              <p className="text-xs text-blue-400 font-bold uppercase mb-1">{label}</p>
              <p className="font-bold text-blue-800">{value}</p>
            </div>
          ))}
        </div>
        <button
          onClick={() => setModal("pratinjau")}
          className="w-full p-4 bg-white rounded-2xl border border-gray-200 text-gray-700 font-bold hover:bg-gray-50 transition-colors flex items-center justify-center gap-2"
        >
          <FileText size={20} />
          Lihat Pratinjau Sampul
        </button>
      </section>

      {/* Tombol aksi melayang */}
      <button
        onClick={handleSave}
        disabled={busy === "save"}
        className="fixed bottom-6 right-6 z-40 bg-blue-600 text-white rounded-xl shadow-lg hover:bg-blue-700 px-6 py-4 font-bold flex items-center gap-2 transition-transform active:scale-95 disabled:opacity-60"
      >
        {busy === "save" ? <Loader2 size={20} className="animate-spin" /> : <Plus size={20} />}
        <span>{busy === "save" ? "Menyimpan..." : "Buat proyek"}</span>
      </button>

      {/* --- MODALS --- */}

      <Modal isOpen={modal === "jenis"} onClose={close} title="Jenis Penelitian">
        <div className="space-y-3">
          {TYPES.map((opt) => (
            <button key={opt} onClick={() => { setType(opt); close(); }} className={optCls(type === opt)}>{opt}</button>
          ))}
        </div>
      </Modal>

      <Modal isOpen={modal === "metode"} onClose={close} title="Metode Penelitian">
        <div className="space-y-4">
          <div className="relative">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" size={18} />
            <input
              type="search"
              aria-label="Cari metode"
              placeholder="Cari metode..."
              value={searchMethod}
              onChange={(e) => setSearchMethod(e.target.value)}
              className="w-full pl-10 pr-4 py-3 bg-gray-50 rounded-xl border-none focus:ring-2 focus:ring-blue-500"
            />
          </div>
          <div className="space-y-2">
            {METHODS.filter((m) => m.toLowerCase().includes(searchMethod.toLowerCase())).map((opt) => (
              <button key={opt} onClick={() => { setMethod(opt); setSearchMethod(""); close(); }} className={optCls(method === opt)}>{opt}</button>
            ))}
          </div>
        </div>
      </Modal>

      <Modal isOpen={modal === "tahap"} onClose={close} title="Tahap Pengerjaan">
        <div className="space-y-3">
          {STAGES.map((opt) => (
            <button key={opt.id} onClick={() => { setStage(opt.id); close(); }} className={optCls(stage === opt.id)}>
              <span className="block">{opt.label}</span>
              <span className="block text-xs font-medium text-gray-500 mt-1">{opt.desc}</span>
            </button>
          ))}
        </div>
      </Modal>

      <Modal isOpen={modal === "pedoman"} onClose={close} title="Struktur Bab & Pedoman" actionLabel="Simpan">
        <div className="space-y-6">
          <label className="p-4 bg-gray-50 rounded-xl border-2 border-dashed border-gray-200 flex flex-col items-center gap-2 cursor-pointer hover:bg-gray-100 transition-colors">
            {busy === "pedoman" ? <Loader2 className="animate-spin text-blue-600" /> : <Upload className="text-gray-400" />}
            <span className="text-sm font-bold text-gray-600 text-center">Unggah pedoman kampus (.pdf / .docx, maks 15MB)</span>
            <span className="text-xs text-gray-400 text-center">{guidelineText ? "Pedoman berhasil diekstrak. Unggah lagi untuk mengganti." : "Struktur bab akan disarankan dari isi pedoman."}</span>
            <input type="file" accept=".pdf,.docx" className="sr-only" onChange={(e) => onGuideline(e.target.files?.[0])} />
          </label>

          <div className="flex items-center justify-between gap-4">
            <label htmlFor="toggle-custom" className="text-sm font-bold text-gray-700">Aktifkan struktur bab kustom</label>
            <button
              id="toggle-custom"
              role="switch"
              aria-checked={customChapter}
              onClick={() => setCustomChapter(!customChapter)}
              className={`shrink-0 w-12 h-6 rounded-full transition-colors relative ${customChapter ? "bg-blue-600" : "bg-gray-200"}`}
            >
              <span className={`absolute top-1 w-4 h-4 bg-white rounded-full transition-all ${customChapter ? "left-7" : "left-1"}`} />
            </button>
          </div>

          <div className="flex overflow-x-auto gap-2 pb-1">
            {chapters.map((ch, idx) => (
              <button
                key={ch.id}
                onClick={() => setActiveChapter(idx)}
                className={`shrink-0 px-4 py-2 rounded-lg text-sm font-bold transition-colors ${activeChapter === idx ? "bg-gray-900 text-white" : "bg-gray-100 text-gray-600 hover:bg-gray-200"}`}
              >
                Bab {idx + 1}
              </button>
            ))}
            <button onClick={addChapter} aria-label="Tambah bab" className="shrink-0 px-3 py-2 rounded-lg bg-gray-100 text-gray-500 hover:bg-gray-200 transition-colors">
              <Plus size={18} />
            </button>
          </div>

          <div className="space-y-3">
            <p className="text-xs font-bold text-gray-400 uppercase">{chapters[activeChapter].title}</p>
            {chapters[activeChapter].subChapters.map((sub, i) => (
              <div key={`${sub.id}-${i}`} className="flex gap-2 items-center">
                <span className="text-xs font-bold text-gray-400 w-8 shrink-0">{sub.id}</span>
                <input
                  type="text"
                  aria-label={`Judul sub-bab ${sub.id}`}
                  value={sub.title}
                  onChange={(e) => patchChapter((ch) => { ch.subChapters[i] = { ...ch.subChapters[i], title: e.target.value }; })}
                  className="flex-1 min-w-0 p-2 bg-gray-50 rounded-lg border-none text-sm font-medium focus:ring-1 focus:ring-blue-500"
                  placeholder="Judul sub-bab"
                />
                <div className="flex shrink-0">
                  <button onClick={() => moveSub(i, -1)} disabled={i === 0} aria-label="Geser ke atas" className="p-2 text-gray-400 hover:text-gray-700 disabled:opacity-30"><ArrowUp size={16} /></button>
                  <button onClick={() => moveSub(i, 1)} disabled={i === chapters[activeChapter].subChapters.length - 1} aria-label="Geser ke bawah" className="p-2 text-gray-400 hover:text-gray-700 disabled:opacity-30"><ArrowDown size={16} /></button>
                  <button onClick={() => removeSub(i)} aria-label="Hapus sub-bab" className="p-2 text-red-400 hover:text-red-600"><Trash2 size={16} /></button>
                </div>
              </div>
            ))}
            <div className="flex flex-col sm:flex-row gap-2">
              <button onClick={addSub} className="flex-1 p-2.5 bg-gray-50 text-gray-600 text-sm font-bold rounded-lg hover:bg-gray-100 transition-colors flex items-center justify-center gap-2">
                <Plus size={16} /> Tambah sub-bab
              </button>
              <button
                onClick={suggestAI}
                disabled={busy === "ai"}
                className="px-4 py-2.5 bg-green-600 text-white text-sm font-bold rounded-lg hover:bg-green-700 transition-colors flex items-center justify-center gap-2 disabled:opacity-60"
              >
                {busy === "ai" ? <Loader2 size={16} className="animate-spin" /> : <Sparkles size={16} />} Sarankan AI
              </button>
            </div>
            <button onClick={resetChapter} className="w-full p-2 text-gray-400 text-xs font-bold hover:text-gray-600 transition-colors">
              Reset bab
            </button>
          </div>
        </div>
      </Modal>

      <Modal isOpen={modal === "sitasi"} onClose={close} title="Gaya Sitasi">
        <div className="space-y-2">
          {CITATIONS.map((opt) => (
            <button key={opt} onClick={() => { setCitationStyle(opt); close(); }} className={optCls(citationStyle === opt)}>{opt}</button>
          ))}
        </div>
      </Modal>

      <Modal isOpen={modal === "lanjutan"} onClose={close} title="Pengaturan Lanjutan" actionLabel="Simpan">
        <div className="space-y-4">
          {([
            ["Tahun terbit minimum", minYear, (v: string) => setMinYear(Number(v)), [2025, 2024, 2023, 2022, 2021, 2020, 2018, 2015, 2010].map((y) => [String(y), String(y)])],
            ["Asal referensi", refOrigin, setRefOrigin, [["Campuran", "Campuran (Dalam & Luar negeri)"], ["Dalam negeri", "Dalam negeri"], ["Luar negeri", "Luar negeri"]]],
            ["Sumber referensi", refSource, setRefSource, [["Umum", "Umum"], ["Terindeks Sinta", "Terindeks Sinta"], ["Terindeks Scopus", "Terindeks Scopus"]]],
            ["Bahasa penulisan", language, setLanguage, [["Indonesia", "Bahasa Indonesia"], ["Inggris", "Bahasa Inggris"]]],
          ] as const).map(([label, value, setter, options], i) => (
            <div key={label} className="space-y-1.5">
              <label htmlFor={`adv-${i}`} className="text-xs font-bold text-gray-400 uppercase">{label}</label>
              <select id={`adv-${i}`} value={value} onChange={(e) => setter(e.target.value)} className={`${inputCls} font-bold`}>
                {options.map(([v, text]) => <option key={v} value={v}>{text}</option>)}
              </select>
            </div>
          ))}
          <div className="flex items-center justify-between gap-4">
            <label htmlFor="toggle-internet" className="text-sm font-bold text-gray-700">Cari data fenomena di internet</label>
            <button
              id="toggle-internet"
              role="switch"
              aria-checked={internetSearch}
              onClick={() => setInternetSearch(!internetSearch)}
              className={`shrink-0 w-12 h-6 rounded-full transition-colors relative ${internetSearch ? "bg-blue-600" : "bg-gray-200"}`}
            >
              <span className={`absolute top-1 w-4 h-4 bg-white rounded-full transition-all ${internetSearch ? "left-7" : "left-1"}`} />
            </button>
          </div>
          <button
            onClick={() => { setMinYear(2015); setRefOrigin("Campuran"); setRefSource("Umum"); setLanguage("Indonesia"); setInternetSearch(true); }}
            className="w-full p-3 text-xs font-bold text-red-500 hover:bg-red-50 rounded-xl transition-colors"
          >
            Kembalikan ke bawaan
          </button>
        </div>
      </Modal>

      <Modal isOpen={modal === "dataAwal"} onClose={close} title="Data Awal Penelitian" actionLabel="Simpan">
        <div className="space-y-4">
          <div className="space-y-1.5">
            <label htmlFor="observasi" className="text-xs font-bold text-gray-400 uppercase">Catatan observasi awal</label>
            <textarea
              id="observasi"
              value={initialDataText}
              onChange={(e) => setInitialDataText(e.target.value)}
              placeholder="Tulis hasil observasi, wawancara, atau data awal lainnya..."
              className="w-full p-4 bg-gray-50 border-none rounded-xl focus:ring-2 focus:ring-blue-500 min-h-[140px] resize-none"
            />
          </div>
          <label className="p-4 bg-gray-50 rounded-xl border-2 border-dashed border-gray-200 flex flex-col items-center gap-2 cursor-pointer hover:bg-gray-100 transition-colors">
            {busy === "dataAwal" ? <Loader2 className="animate-spin text-blue-600" /> : <Upload className="text-gray-400" />}
            <span className="text-sm font-bold text-gray-600 text-center">Unggah file pendukung (PDF/DOCX, maks 10 MB)</span>
            {initialDataFile && <span className="text-xs text-blue-600 font-medium">{initialDataFile.name}</span>}
            <input type="file" accept=".pdf,.docx" className="sr-only" onChange={(e) => onInitialFile(e.target.files?.[0])} />
          </label>
        </div>
      </Modal>

      <Modal isOpen={modal === "artikel"} onClose={close} title={`Artikel / Buku (${refFiles.length}/20)`} actionLabel="Simpan">
        <div className="space-y-4">
          <label className="p-4 bg-gray-50 rounded-xl border-2 border-dashed border-gray-200 flex flex-col items-center gap-2 cursor-pointer hover:bg-gray-100 transition-colors">
            {busy === "artikel" ? <Loader2 className="animate-spin text-blue-600" /> : <Upload className="text-gray-400" />}
            <span className="text-sm font-bold text-gray-600 text-center">Unggah referensi (PDF/DOCX, maks 15 MB per file)</span>
            <input type="file" accept=".pdf,.docx" multiple className="sr-only" onChange={(e) => onRefFiles(e.target.files)} />
          </label>
          {refFiles.length > 0 && (
            <ul className="space-y-2">
              {refFiles.map((f, i) => (
                <li key={`${f.name}-${i}`} className="flex items-center gap-3 p-3 bg-gray-50 rounded-xl">
                  <FileText size={18} className="text-blue-600 shrink-0" />
                  <span className="flex-1 min-w-0 text-sm font-medium text-gray-700 truncate">{f.name}</span>
                  <button onClick={() => setRefFiles((prev) => prev.filter((_, j) => j !== i))} aria-label={`Hapus ${f.name}`} className="p-1.5 text-red-400 hover:text-red-600">
                    <X size={16} />
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
      </Modal>

      <Modal isOpen={modal === "pratinjau"} onClose={close} title="Pratinjau Sampul">
        <div className="aspect-[1/1.414] w-full bg-white border border-gray-200 shadow-lg p-6 sm:p-10 flex flex-col items-center text-center font-serif text-gray-900">
          <h2 className="text-xl sm:text-2xl font-bold uppercase">{type.includes("Artikel") ? "ARTIKEL ILMIAH" : "SKRIPSI"}</h2>
          <p className="mt-8 text-sm sm:text-base font-bold leading-relaxed uppercase">{title || "JUDUL PENELITIAN ANDA"}</p>
          <div className="my-auto py-6">
            <div className="w-24 h-24 sm:w-32 sm:h-32 mx-auto flex items-center justify-center">
              {campusLogo ? <img src={campusLogo} alt="Logo kampus" className="w-full h-full object-contain" /> : <BookOpen size={72} className="text-gray-300" />}
            </div>
          </div>
          <div className="space-y-1">
            <p className="text-sm sm:text-base font-bold uppercase">{studentName || "NAMA MAHASISWA"}</p>
            <p className="text-sm sm:text-base font-bold">{studentNim || "NIM"}</p>
          </div>
          <div className="mt-8 space-y-1 uppercase font-bold text-sm sm:text-base">
            <p>{major ? `PROGRAM STUDI ${major}` : "PROGRAM STUDI"}</p>
            <p>{faculty ? `FAKULTAS ${faculty}` : "FAKULTAS"}</p>
            <p>{universityName || "NAMA UNIVERSITAS"}</p>
            <p>2026/2027</p>
          </div>
        </div>
      </Modal>
    </div>
  );
}

export default function NewProjectPage() {
  return (
    <Suspense fallback={<div className="max-w-4xl mx-auto p-8 text-gray-400">Memuat formulir...</div>}>
      <NewProjectForm />
    </Suspense>
  );
}
