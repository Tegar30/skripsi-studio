"use client";

import { Suspense, useEffect, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import {
  Plus,
  BookOpen,
  Layout,
  FileText,
  Search,
  Upload,
  X,
  Loader2,
  Sparkles,
} from "lucide-react";
import Modal from "@/components/ui/Modal";
import Select from "@/components/ui/Select";
import BlueprintDrawer from "@/components/studio/BlueprintDrawer";
import {
  consumeBrainstormHandoff,
  seedBlueprintFromHandoff,
  type BrainstormHandoffSource,
} from "@/lib/brainstorm-handoff";
import {
  evaluateBlueprintStatus,
  type ResearchBlueprint,
} from "@/lib/research-blueprint";
import { createClient, authFetch } from "@/lib/supabase";
import type { Chapter, StageKey, SubChapter } from "@/lib/types";

import { ChapterTree } from "@/components/structure/ChapterTree";
import {
  loadProject,
  normalizeChapterTitle,
  toRomanNumeral,
} from "@/lib/project-store";
import { buildUniversalChapters } from "@/lib/academic/universal-outline";
import {
  CampusCatalogBrowser,
  type CatalogDetailResponse,
} from "@/components/pedoman/CampusCatalogBrowser";

// --- Types ---
type UploadInfo = { name: string; size: number };
type ReferenceMetadata = {
  title: string;
  authors: string[];
  year: number | null;
  sourceType: "journal" | "book" | "regulation" | "web";
  fileName: string;
};
type RefFile = UploadInfo & {
  file: File;
  extractedText: string;
  metadata: ReferenceMetadata;
};

function toCanonicalChapters(drafts: Chapter[]): Chapter[] {
  return drafts.slice(0, 7).map((draft, index) => ({
    ...draft,
    id: `${index + 1}`,
    chapter_number: index + 1,
  }));
}

const STAGES: { id: StageKey; label: string; desc: string }[] = [
  {
    id: "pra_proposal",
    label: "Pra-proposal (Bab I saja)",
    desc: "Fokus pada latar belakang, rumusan masalah, dan tujuan.",
  },
  {
    id: "proposal",
    label: "Proposal (Bab I-III, Bab IV-V terkunci)",
    desc: "Seluruh bab dibuat dengan Bab IV dan V otomatis terkunci.",
  },
  {
    id: "full",
    label: "Skripsi Penuh (Semua Bab Terbuka)",
    desc: "Seluruh bab dari pendahuluan hingga penutup terbuka.",
  },
];
const TYPES = ["Skripsi (S1)", "Ubah Skripsi ke Artikel"];
const METHODS = [
  "Kualitatif",
  "Kuantitatif",
  "Kuantitatif Data Sekunder",
  "Studi Pustaka",
  "PTK",
  "R&D",
  "Mixed Method",
  "Hukum Normatif",
  "Hukum Empiris",
  "Eksperimen atau Rekayasa",
];
const CITATIONS = [
  "APA 7th",
  "Harvard",
  "IEEE",
  "Vancouver",
  "MLA 9th",
  "Chicago",
  "Chicago Fullnote",
  "Turabian",
];
const REF_SOURCES = ["Umum", "Terindeks Sinta", "Terindeks Scopus"] as const;

const freshChapters = () => buildUniversalChapters();

function buildChapterTemplates(chapters: Chapter[]) {
  return Object.fromEntries(
    chapters.map((chapter, index) => [
      String(index + 1),
      {
        title: chapter.title,
        subchapters: chapter.subchapters.map((sub) =>
          `${sub.id} ${sub.title}`.trim()
        ),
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
    const { error } = await supabase.storage
      .from("reference-docs")
      .upload(path, ref.file, {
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
const labelCls = "block text-sm font-semibold text-muted";
const valueCls = "block text-base font-bold text-ink";
const btnCls =
  "inline-flex min-h-9 shrink-0 items-center justify-center rounded-md border border-line bg-paper px-3.5 text-xs font-semibold text-ink transition-colors group-hover:border-accent group-hover:bg-accent-soft group-hover:text-accent";
const inputCls =
  "min-h-11 w-full rounded-md border border-line bg-paper px-3 text-sm text-ink placeholder:text-muted/60 hover:border-muted/50 focus-visible:border-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/20";
const areaCls = `${inputCls} min-h-24 resize-y py-2.5 leading-6`;
const cardCls = "rounded-lg border border-line bg-paper";
const optCls = (active: boolean) =>
  `w-full rounded-md border px-3.5 py-3 text-left text-sm font-medium transition-colors ${active ? "border-accent bg-accent-soft text-ink" : "border-line text-ink hover:border-accent/50 hover:bg-accent-soft/40"}`;

function Row({
  label,
  value,
  action,
  onClick,
}: {
  label: string;
  value: string;
  action: string;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="group flex w-full items-center justify-between gap-4 rounded-md px-1 py-3.5 text-left"
    >
      <span className="min-w-0 space-y-0.5">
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
  const editId = params.get("edit");
  const isEdit = Boolean(editId);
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
  const [manualLogo, setManualLogo] = useState(false);
  const [citationStyle, setCitationStyle] = useState("APA 7th");
  const [minYear, setMinYear] = useState(2015);
  const [refOrigin, setRefOrigin] = useState("Campuran");
  const [refSources, setRefSources] = useState<string[]>(["Umum"]);
  const [language, setLanguage] = useState("Indonesia");
  const [internetSearch, setInternetSearch] = useState(true);
  const [chapters, setChapters] = useState<Chapter[]>(freshChapters);
  const [useCampusGuideline, setUseCampusGuideline] = useState(false);
  const [customChapter, setCustomChapter] = useState(false);
  const [guidelineText, setGuidelineText] = useState("");
  const [pedomanSnapshot, setPedomanSnapshot] = useState<Record<
    string,
    unknown
  > | null>(null);
  const [selectedCatalogId, setSelectedCatalogId] = useState<string | null>(
    null
  );
  const [researchBlueprint, setResearchBlueprint] = useState<Record<
    string,
    unknown
  > | null>(null);
  const [handoffMeta, setHandoffMeta] = useState<{
    description?: string;
    topic?: string;
    field?: string;
    location?: string;
  } | null>(null);
  const [handoffSources, setHandoffSources] = useState<
    BrainstormHandoffSource[]
  >([]);
  const [blueprintOpen, setBlueprintOpen] = useState(false);
  const [blueprintDraftBusy, setBlueprintDraftBusy] = useState(false);
  const [initialDataText, setInitialDataText] = useState("");
  const [initialDataFile, setInitialDataFile] = useState<UploadInfo | null>(
    null
  );
  const [refFiles, setRefFiles] = useState<RefFile[]>([]);
  const [layoutPreferences, setLayoutPreferences] = useState<Record<
    string,
    unknown
  > | null>(null);
  const [writingStylePrompts, setWritingStylePrompts] = useState<Record<
    string,
    unknown
  > | null>(null);

  // --- UI State ---
  const [modal, setModal] = useState<string | null>(null);
  const [searchMethod, setSearchMethod] = useState("");
  const [logoQuery, setLogoQuery] = useState("");
  const [logoResults, setLogoResults] = useState<
    { slug: string; nama: string; singkatan: string; logoUrl: string }[]
  >([]);
  const [logoLoading, setLogoLoading] = useState(false);
  const [activeChapter, setActiveChapter] = useState(0);
  const [busy, setBusy] = useState<string | null>(null);
  const [notice, setNotice] = useState("");
  const [loadingProject, setLoadingProject] = useState(false);
  const close = () => setModal(null);

  useEffect(() => {
    if (modal !== "logo") return;
    let cancelled = false;
    const timer = setTimeout(async () => {
      setLogoLoading(true);
      try {
        const res = await authFetch(
          `/api/guidelines/catalog?logos=1&q=${encodeURIComponent(logoQuery.trim())}&limit=30`
        );
        if (res.ok && !cancelled) {
          const data = await res.json();
          setLogoResults(data.logos || []);
        }
      } finally {
        if (!cancelled) setLogoLoading(false);
      }
    }, 150);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [modal, logoQuery]);

  const flash = (msg: string) => {
    setNotice(msg);
    setTimeout(() => setNotice(""), 4000);
  };

  const applyStageToChapters = (
    list: Chapter[],
    nextStage: StageKey
  ): Chapter[] => {
    const base = list.length >= 2 ? list : freshChapters();
    if (nextStage === "pra_proposal") {
      return [{ ...base[0], id: "1", chapter_number: 1, is_locked: false }];
    }
    if (nextStage === "proposal") {
      return base.map((ch, idx) => ({
        ...ch,
        id: String(idx + 1),
        chapter_number: idx + 1,
        is_locked: idx + 1 >= 4,
      }));
    }
    return base.map((ch, idx) => ({
      ...ch,
      id: String(idx + 1),
      chapter_number: idx + 1,
      is_locked: false,
    }));
  };

  const applyCatalogSelection = (
    detail: CatalogDetailResponse,
    variantIndex = 0
  ) => {
    const { campus, pedoman } = detail;
    const varian = pedoman.varian[variantIndex] ?? pedoman.varian[0];
    setSelectedCatalogId(pedoman.id);
    setUseCampusGuideline(true);

    if (campus.slug !== "universal" && campus.nama) {
      setUniversityName((prev) => prev || campus.nama);
    }
    if (!manualLogo && campus.logoUrl) {
      setCampusLogo(campus.logoUrl);
    }

    const fmt = pedoman.format ?? {};
    const rawCit = (fmt.gaya_sitasi ?? "").toUpperCase();
    const matchedCit = CITATIONS.find((c) =>
      rawCit.includes(c.split(" ")[0].toUpperCase())
    );
    if (matchedCit) setCitationStyle(matchedCit);

    setLayoutPreferences((prev) => ({
      ...(prev ?? {}),
      font_body: fmt.huruf || "Times New Roman",
      size_body: fmt.ukuran_isi_pt || 12,
      size_chapter_title: fmt.ukuran_judul_bab_pt || 14,
      line_spacing: fmt.spasi_isi || 1.5,
      margin_left: fmt.margin_cm?.kiri ?? 4,
      margin_top: fmt.margin_cm?.atas ?? 4,
      margin_right: fmt.margin_cm?.kanan ?? 3,
      margin_bottom: fmt.margin_cm?.bawah ?? 3,
    }));

    if (varian?.bab?.length) {
      const mapped: Chapter[] = varian.bab.slice(0, 7).map((b, idx) => {
        const chNum = idx + 1;
        const subchapters: SubChapter[] = (b.subbab ?? []).map((s, sIdx) => ({
          id: `${chNum}.${sIdx + 1}`,
          title: s.judul,
          parent_id: null,
          level: 2,
          enabled: true,
          order: sIdx + 1,
          guidelineNote: s.penjelasan,
        }));
        return {
          id: String(chNum),
          chapter_number: chNum,
          title:
            normalizeChapterTitle(b.judul) || `BAB ${toRomanNumeral(chNum)}`,
          subchapters,
          content: "",
          is_locked: stage === "proposal" ? chNum >= 4 : false,
          guidelineNote: b.penjelasan,
        };
      });
      setChapters(applyStageToChapters(mapped, stage));
      setCustomChapter(true);
    }

    setPedomanSnapshot({
      slug: campus.slug,
      nama: campus.nama,
      singkatan: campus.singkatan,
      pedoman_id: pedoman.id,
      judul: pedoman.judul,
      varian: varian?.nama ?? null,
      format: fmt,
    });
    flash(`Pedoman "${campus.nama}" diterapkan.`);
  };

  // Prefill dari brainstorming + katalog + nama akun login.
  useEffect(() => {
    if (isEdit) return;
    const t = params.get("title");
    const m = params.get("method");
    const varX = params.get("varX");
    const varY = params.get("varY");
    const campusSlug = params.get("campus");
    const pedomanId = params.get("pedoman");
    const varianParam = Number(params.get("varian") ?? "0");

    const handoff = consumeBrainstormHandoff({ title: t, method: m });

    queueMicrotask(() => {
      if (handoff) {
        setTitle(handoff.title);
        if (handoff.method && METHODS.includes(handoff.method))
          setMethod(handoff.method);
        setHandoffMeta({
          description: handoff.description,
          topic: handoff.topic,
          field: handoff.field,
          location: handoff.location,
        });
        setHandoffSources(handoff.sources);
        setResearchBlueprint(
          seedBlueprintFromHandoff(handoff) as unknown as Record<
            string,
            unknown
          >
        );
        if (handoff.description || handoff.location) {
          setInitialDataText(
            (prev) =>
              prev ||
              [
                handoff.description,
                handoff.location ? `Lokasi/Objek: ${handoff.location}` : "",
              ]
                .filter(Boolean)
                .join("\n")
          );
        }
      } else {
        if (t) setTitle(t);
        if (m && METHODS.includes(m)) setMethod(m);
      }
      if (varX || varY) {
        setResearchBlueprint({ varX: varX || "", varY: varY || "" });
        setInitialDataText(
          (prev) =>
            prev ||
            [
              varX ? `Variabel X: ${varX}` : "",
              varY ? `Variabel Y: ${varY}` : "",
            ]
              .filter(Boolean)
              .join("\n")
        );
      }
    });

    if (campusSlug || pedomanId) {
      const sp = new URLSearchParams();
      if (pedomanId) sp.set("id", pedomanId);
      else if (campusSlug) sp.set("slug", campusSlug);
      authFetch(`/api/guidelines/catalog?${sp.toString()}`)
        .then((r) => (r.ok ? r.json() : null))
        .then((d: CatalogDetailResponse | null) => {
          if (d?.campus && d?.pedoman) {
            applyCatalogSelection(
              d,
              Number.isFinite(varianParam) ? varianParam : 0
            );
          }
        })
        .catch(() => {});
    }

    supabase.auth
      .getUser()
      .then(({ data }) => {
        const name =
          data.user?.user_metadata?.full_name || data.user?.user_metadata?.name;
        if (name) setStudentName((prev) => prev || name);
      })
      .catch(() => {});
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Prefill profil akademik + gaya sitasi dari /api/account/settings.
  useEffect(() => {
    if (isEdit) return;
    const loadDefaults = async () => {
      try {
        const res = await authFetch("/api/account/settings");
        if (res.ok) {
          const data = await res.json();
          if (data.settings) {
            const s = data.settings;
            if (s.full_name) setStudentName((prev) => prev || s.full_name);
            if (s.nim) setStudentNim((prev) => prev || s.nim);
            if (s.university_name)
              setUniversityName((prev) => prev || s.university_name);
            if (s.faculty) setFaculty((prev) => prev || s.faculty);
            if (s.major) setMajor((prev) => prev || s.major);
            if (s.citation_style) setCitationStyle(s.citation_style);
            if (s.layout_preferences)
              setLayoutPreferences(
                s.layout_preferences as Record<string, unknown>
              );
            if (s.writing_style_prompts)
              setWritingStylePrompts(
                s.writing_style_prompts as Record<string, unknown>
              );
          }
        }
      } catch {
        /* abaikan, gunakan nilai default */
      }
    };
    loadDefaults();
  }, [isEdit]);

  // Mode edit: muat seluruh data proyek ke form.
  useEffect(() => {
    if (!editId) return;
    let cancelled = false;
    (async () => {
      setLoadingProject(true);
      try {
        const proj = await loadProject(editId);
        if (!proj || cancelled) return;
        setTitle(proj.title || "");
        setType(proj.research_type?.includes("Artikel") ? TYPES[1] : TYPES[0]);
        setMethod(METHODS.includes(proj.method) ? proj.method : METHODS[0]);
        setStage(proj.stage);
        setStudentName(proj.student_name || "");
        setStudentNim(proj.student_nim || "");
        setUniversityName(proj.university_name || "");
        setMajor(proj.major || "");
        setFaculty(proj.faculty || "");
        setCampusLogo(proj.logo_url ?? null);
        setCitationStyle(proj.citation_style || "APA 7th");
        setInitialDataText(proj.data_awal ?? proj.initial_data_text ?? "");
        const rs = (proj.ref_settings ?? {}) as Record<string, unknown>;
        if (typeof rs.minYear === "number" && rs.minYear > 0)
          setMinYear(rs.minYear);
        if (typeof rs.refOrigin === "string") setRefOrigin(rs.refOrigin);
        if (
          Array.isArray(proj.sumber_referensi) &&
          proj.sumber_referensi.length > 0
        ) {
          setRefSources(proj.sumber_referensi);
        } else if (Array.isArray(rs.refSources) && rs.refSources.length > 0) {
          setRefSources(rs.refSources.map(String));
        } else if (typeof rs.refSource === "string") {
          setRefSources([rs.refSource]);
        }
        if (typeof rs.language === "string") setLanguage(rs.language);
        if (typeof rs.internetSearch === "boolean")
          setInternetSearch(rs.internetSearch);
        if (proj.pedoman_snapshot) {
          setPedomanSnapshot(proj.pedoman_snapshot);
          setUseCampusGuideline(true);
        }
        if (proj.research_blueprint)
          setResearchBlueprint(
            proj.research_blueprint as Record<string, unknown>
          );
        setLayoutPreferences(proj.layout_preferences ?? null);
        setWritingStylePrompts(proj.writing_style_prompts ?? null);
        const loaded =
          proj.chapters && proj.chapters.length > 0
            ? proj.chapters.map((ch) => ({
                ...ch,
                title: normalizeChapterTitle(ch.title),
              }))
            : freshChapters();
        setChapters(loaded);
        const isCustomLoaded =
          loaded.length !== 5 ||
          loaded.some(
            (ch) =>
              ch.subchapters.length > 0 &&
              ch.subchapters.some((s) => s.parent_id)
          );
        setCustomChapter(isCustomLoaded);
        if (isCustomLoaded) setUseCampusGuideline(true);
      } catch {
        /* biarkan form kosong */
      } finally {
        if (!cancelled) setLoadingProject(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [editId]);

  // --- File helpers ---
  const readFile = (file: File, maxMB: number): Promise<string> => {
    if (file.size > maxMB * 1024 * 1024)
      return Promise.reject(new Error(`Ukuran file melebihi ${maxMB} MB`));
    return new Promise((resolve, reject) => {
      const r = new FileReader();
      r.onload = () => resolve(r.result as string);
      r.onerror = () => reject(new Error("Gagal membaca file"));
      r.readAsDataURL(file);
    });
  };

  const onLogo = async (f?: File) => {
    if (!f) return;
    if (!/image\/(png|jpeg)/.test(f.type))
      return flash("Logo harus PNG atau JPG.");
    try {
      setManualLogo(true);
      setCampusLogo(await readFile(f, 2));
    } catch (e) {
      flash((e as Error).message);
    }
  };

  const extractFile = async (
    f: File
  ): Promise<{
    extractedText: string;
    suggestedMetadata?: Partial<ReferenceMetadata>;
  }> => {
    const fd = new FormData();
    fd.append("file", f);
    const res = await authFetch("/api/references/extract", {
      method: "POST",
      body: fd,
    });
    const json = await res.json();
    const extractedText = String(json.extractedText || "");
    if (!res.ok || !extractedText)
      throw new Error(json.error || "Gagal mengekstrak file");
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
    } catch (e) {
      flash((e as Error).message);
    } finally {
      setBusy(null);
    }
  };

  const onInitialFile = async (f?: File) => {
    if (!f) return;
    if (f.size > 10 * 1024 * 1024)
      return flash("File data awal maksimal 10 MB.");
    try {
      setBusy("dataAwal");
      const extracted = await extractFile(f); // validasi format & isi lewat API
      setInitialDataFile({ name: f.name, size: f.size });
      setInitialDataText((prev) =>
        prev.trim()
          ? `${prev.trim()}\n\n${extracted.extractedText}`
          : extracted.extractedText
      );
    } catch (e) {
      flash((e as Error).message);
    } finally {
      setBusy(null);
    }
  };

  const onRefFiles = async (list: FileList | null) => {
    if (!list) return;
    setBusy("artikel");
    try {
      let count = refFiles.length;
      for (const f of Array.from(list)) {
        if (count >= 20) {
          flash("Maksimal 20 file referensi.");
          break;
        }
        if (f.size > 15 * 1024 * 1024) {
          flash(`"${f.name}" melebihi 15 MB.`);
          continue;
        }
        const extracted = await extractFile(f);
        const suggested = extracted.suggestedMetadata ?? {};
        const sourceType = ["journal", "book", "regulation", "web"].includes(
          String(suggested.sourceType)
        )
          ? (suggested.sourceType as ReferenceMetadata["sourceType"])
          : "journal";
        setRefFiles((prev) => [
          ...prev,
          {
            name: f.name,
            size: f.size,
            file: f,
            extractedText: extracted.extractedText,
            metadata: {
              title: String(
                suggested.title || f.name.replace(/\.[^.]+$/, "")
              ).slice(0, 300),
              authors: Array.isArray(suggested.authors)
                ? suggested.authors.map(String).slice(0, 20)
                : [],
              year: typeof suggested.year === "number" ? suggested.year : null,
              sourceType,
              fileName: f.name,
            },
          },
        ]);
        count += 1;
      }
    } catch (e) {
      flash((e as Error).message);
    } finally {
      setBusy(null);
    }
  };

  // --- Chapter helpers ---
  const addChapter = () => {
    if (chapters.length >= 7) return flash("Maksimal 7 bab.");
    const n = chapters.length + 1;
    setChapters([
      ...chapters,
      {
        id: String(n),
        chapter_number: n,
        title: "BAB BARU",
        subchapters: [],
        content: "",
        is_locked: false,
      },
    ]);
    setCustomChapter(true);
    setActiveChapter(n - 1);
  };

  const toggleRefSource = (src: string) => {
    setRefSources((prev) => {
      if (prev.includes(src)) {
        return prev.length > 1 ? prev.filter((s) => s !== src) : prev;
      }
      return [...prev, src];
    });
  };

  // --- Save ---
  const handleSave = async () => {
    if (!title.trim()) return flash("Judul penelitian wajib diisi.");
    if (!method) return flash("Metode penelitian wajib dipilih.");
    setBusy("save");

    const activeSources = refSources.length > 0 ? refSources : ["Umum"];
    const effectiveChapters = chapters;
    const effectiveCustomChapter = customChapter;
    const effectivePedomanSnapshot = useCampusGuideline
      ? pedomanSnapshot
      : null;
    const effectiveGuidelineText = useCampusGuideline ? guidelineText : "";
    const payload = {
      title,
      type,
      method,
      stage,
      studentName,
      studentNim,
      universityName,
      major,
      faculty,
      campusLogo,
      citationStyle,
      minYear,
      refOrigin,
      refSource: activeSources[0],
      refSources: activeSources,
      language,
      internetSearch,
      chapters: effectiveChapters,
      customChapter: effectiveCustomChapter,
      guidelineText: effectiveGuidelineText,
      initialDataText,
      initialDataFile,
      pedoman_snapshot: effectivePedomanSnapshot,
      research_blueprint: researchBlueprint,
      layout_preferences: layoutPreferences,
      writing_style_prompts: writingStylePrompts,
      refFiles: refFiles.map(({ name, size }) => ({ name, size })),
      updated_at: new Date().toISOString(),
    };
    const canonicalChapters = toCanonicalChapters(effectiveChapters);
    let projectId = editId ?? crypto.randomUUID();
    const projectPayload = {
      title,
      research_type: type.includes("Artikel") ? "Artikel Ilmiah" : "Skripsi S1",
      method,
      stage,
      tahap_pengerjaan: stage,
      custom_outline: effectiveCustomChapter ? canonicalChapters : null,
      student_name: studentName,
      student_nim: studentNim,
      university_name: universityName,
      major,
      faculty,
      logo_url: campusLogo,
      citation_style: citationStyle,
      initial_data_text: initialDataText,
      data_awal: initialDataText,
      ref_settings: {
        minYear,
        refOrigin,
        refSource: activeSources[0],
        refSources: activeSources,
        language,
        internetSearch,
      },
      sumber_referensi: activeSources,
      pedoman_snapshot: effectivePedomanSnapshot,
      research_blueprint: researchBlueprint,
      layout_preferences: layoutPreferences,
      writing_style_prompts: writingStylePrompts,
      updated_at: payload.updated_at,
    };

    try {
      const { data: auth } = await supabase.auth.getUser();
      if (auth.user) {
        let guidelineId: string | null = null;
        if (!isEdit && effectiveGuidelineText.trim()) {
          const { data: guidelineRow } = await supabase
            .from("writing_guidelines")
            .insert({
              user_id: auth.user.id,
              campus_name:
                universityName.trim() || title.trim() || "Pedoman Proyek",
              is_public_template: false,
              typography: {},
              page_setup: {},
              numbering_rules: {},
              chapter_templates: buildChapterTemplates(effectiveChapters),
            })
            .select("id")
            .single();
          guidelineId = guidelineRow?.id ?? null;
        }

        const saveRes = await authFetch("/api/projects", {
          method: isEdit ? "PUT" : "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            id: isEdit ? projectId : undefined,
            project: { ...projectPayload, guideline_id: guidelineId },
            chapters: canonicalChapters,
          }),
        });
        if (!saveRes.ok) throw new Error("Gagal menyimpan ke server");
        const saveData = await saveRes.json();
        if (saveData.id) projectId = saveData.id;

        if (refFiles.length > 0) {
          const results = await Promise.allSettled(
            refFiles.map((ref) =>
              saveReferenceToDb(supabase, auth.user.id, projectId, ref)
            )
          );
          const failed = results.filter(
            (result) => result.status === "rejected" || result.value === false
          ).length;
          if (failed > 0)
            flash(`${failed} referensi gagal disimpan ke database.`);
        }

        if (!isEdit && handoffSources.length > 0) {
          await Promise.allSettled(
            handoffSources.slice(0, 10).map((src) =>
              authFetch("/api/references", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({
                  projectId,
                  metadata: {
                    title: src.title,
                    authors: src.authors,
                    year: src.year,
                    sourceType: "journal",
                    doi: src.doi,
                    url: src.url,
                  },
                  extractedText: src.snippet || "",
                }),
              })
            )
          );
        }
      }
    } catch {
      flash(
        "Supabase tidak tersedia. Perubahan disimpan lokal di perangkat ini."
      );
    }

    try {
      localStorage.setItem(
        `project_${projectId}`,
        JSON.stringify({ id: projectId, ...payload })
      );
      const list = JSON.parse(
        localStorage.getItem("skripsi_projects") || "[]"
      ) as Array<{ id: string }>;
      const entry = {
        id: projectId,
        title,
        method,
        stage,
        updated_at: payload.updated_at,
      };
      const idx = list.findIndex((p) => p.id === projectId);
      if (idx >= 0) list[idx] = entry;
      else list.unshift(entry);
      localStorage.setItem("skripsi_projects", JSON.stringify(list));
    } catch {
      /* localStorage penuh/di-blok: lanjut ke studio */
    }

    setBusy(null);
    router.push(`/dashboard/studio/${projectId}`);
  };

  if (loadingProject) {
    return (
      <div className="flex min-h-[40vh] items-center justify-center gap-2 text-sm text-muted">
        <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> Memuat
        proyek…
      </div>
    );
  }

  return (
    <div className="space-y-6 pb-8">
      {notice && (
        <div
          role="status"
          className="fixed left-1/2 top-4 z-[60] flex max-w-[92vw] -translate-x-1/2 items-center gap-2 rounded-lg border border-line bg-paper px-4 py-3 text-sm font-medium text-ink shadow-pop"
        >
          {notice}
        </div>
      )}

      {/* Header */}
      <header className="border-b border-line pb-5">
        <h1 className="text-balance text-3xl font-bold leading-tight tracking-[-0.03em] text-ink sm:text-4xl">
          {isEdit ? "Edit Proyek" : "Buat Proyek Baru"}
        </h1>
        <p className="mt-1.5 text-base text-muted">
          Isi data singkat di bawah. Klik tiap bagian untuk memilih detailnya.
          {isEdit ? " Perubahan diterapkan pada proyek yang sama." : ""}
        </p>
      </header>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        {/* Bagian 1 */}
        <section className="space-y-4 lg:col-span-7">
          <h2 className="text-base font-bold text-ink">
            1. Judul &amp; Penelitian
          </h2>

          <div className={`${cardCls} space-y-2.5 p-4`}>
            <div className="flex items-center justify-between gap-2">
              <label htmlFor="judul" className="text-sm font-bold text-ink">
                Judul Penelitian
              </label>
              <Link
                href="/dashboard/brainstorming"
                className="text-xs font-bold text-accent hover:underline"
              >
                Belum Punya Judul?
              </Link>
            </div>
            <textarea
              id="judul"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="Ketik judul penelitian Anda di sini…"
              className={`${areaCls} min-h-[96px]`}
            />
          </div>

          <div className={`${cardCls} divide-y divide-line px-4`}>
            <Row
              label="Jenis Penelitian"
              value={type}
              action="Ubah"
              onClick={() => setModal("jenis")}
            />
            <Row
              label="Metode Penelitian"
              value={method}
              action="Pilih"
              onClick={() => setModal("metode")}
            />
            <Row
              label="Tahap Pengerjaan"
              value={STAGES.find((s) => s.id === stage)!.label}
              action="Ubah"
              onClick={() => setModal("tahap")}
            />
            <Row
              label="Format Penulisan"
              value={
                customChapter
                  ? `Struktur Kustom (${chapters.length} Bab)`
                  : "Struktur Standar 5 Bab"
              }
              action="Atur Format"
              onClick={() => setModal("pedoman")}
            />
          </div>
        </section>

        {/* Bagian 2 */}
        <section className="space-y-4 lg:col-span-5">
          <h2 className="text-base font-bold text-ink">
            2. Identitas &amp; Kampus
          </h2>
          <div
            className={`${cardCls} grid grid-cols-1 gap-3.5 p-4 sm:grid-cols-2 lg:grid-cols-1`}
          >
            {(
              [
                ["Nama Lengkap", studentName, setStudentName, "nama"],
                ["NIM", studentNim, setStudentNim, "nim"],
                ["Nama Kampus", universityName, setUniversityName, "kampus"],
                ["Jurusan / Program Studi", major, setMajor, "jurusan"],
                ["Fakultas", faculty, setFaculty, "fakultas"],
              ] as const
            ).map(([label, value, setter, id]) => (
              <div key={id} className="space-y-1">
                <label
                  htmlFor={id}
                  className="block text-sm font-semibold text-ink"
                >
                  {label}
                </label>
                <input
                  id={id}
                  type="text"
                  value={value}
                  onChange={(e) => setter(e.target.value)}
                  className={inputCls}
                  placeholder={`Masukkan ${label.toLowerCase()}…`}
                />
              </div>
            ))}
            <div className="space-y-1.5 sm:col-span-2 lg:col-span-1">
              <label
                htmlFor="logo"
                className="block text-sm font-semibold text-ink"
              >
                Logo Kampus (PNG/JPG, maks 2 MB)
              </label>
              <div className="flex flex-wrap items-center gap-2">
                <label className="flex min-h-11 flex-1 cursor-pointer items-center justify-center gap-2 rounded-md border border-dashed border-line bg-canvas px-3 text-sm font-semibold text-muted transition-colors hover:border-accent hover:text-accent">
                  <Upload size={18} aria-hidden="true" />
                  <span>{campusLogo ? "Ganti Logo" : "Unggah Logo"}</span>
                  <input
                    id="logo"
                    type="file"
                    accept="image/png,image/jpeg"
                    className="sr-only"
                    onChange={(e) => onLogo(e.target.files?.[0])}
                  />
                </label>
                <button
                  type="button"
                  onClick={() => setModal("logo")}
                  className="inline-flex min-h-11 shrink-0 items-center gap-1.5 rounded-md border border-line bg-paper px-3 text-xs font-bold text-ink hover:border-accent hover:text-accent"
                >
                  <Search className="h-3.5 w-3.5" aria-hidden="true" />
                  Cari Logo
                </button>
                <div className="flex h-11 w-11 shrink-0 items-center justify-center overflow-hidden rounded-md border border-line bg-canvas">
                  {campusLogo ? (
                    // eslint-disable-next-line @next/next/no-img-element -- pratinjau logo kampus
                    <img
                      src={campusLogo}
                      alt="Logo kampus"
                      width={44}
                      height={44}
                      className="h-full w-full object-contain"
                    />
                  ) : (
                    <BookOpen
                      size={20}
                      className="text-muted"
                      aria-hidden="true"
                    />
                  )}
                </div>
              </div>
            </div>
          </div>
        </section>
      </div>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        {/* Bagian 3 */}
        <section className="space-y-4 lg:col-span-7">
          <h2 className="text-base font-bold text-ink">
            3. Referensi &amp; Sitasi
          </h2>
          <div className={`${cardCls} divide-y divide-line px-4`}>
            <Row
              label="Gaya Sitasi Aktif"
              value={citationStyle}
              action="Ganti"
              onClick={() => setModal("sitasi")}
            />
            <Row
              label="Pengaturan Lanjutan Referensi & Penulisan"
              value={`Min. ${minYear} · ${refSources.join(", ")} · ${language}`}
              action="Atur"
              onClick={() => setModal("lanjutan")}
            />
          </div>
          <div className={`${cardCls} space-y-3 p-4`}>
            <div className="flex flex-wrap items-start justify-between gap-2">
              <div>
                <div className="flex items-center gap-2">
                  <p className="text-sm font-bold text-ink">
                    Research Blueprint
                  </p>
                  {(() => {
                    const st = evaluateBlueprintStatus(
                      researchBlueprint,
                      method
                    );
                    return (
                      <span
                        className={`rounded-full px-2 py-0.5 text-[11px] font-semibold ${
                          st.status === "lengkap"
                            ? "bg-emerald-500/15 text-emerald-700 dark:text-emerald-300"
                            : "bg-amber-500/15 text-amber-700 dark:text-amber-300"
                        }`}
                      >
                        {st.status === "lengkap"
                          ? `Lengkap (${st.filledCount}/${st.totalRequired})`
                          : `Belum Diisi (${st.filledCount}/${st.totalRequired})`}
                      </span>
                    );
                  })()}
                </div>
                <p className="mt-0.5 text-xs text-muted">
                  Mengunci rumusan masalah, variabel/fokus, dan metode agar
                  penulisan Bab I–V selalu konsisten.
                  {handoffSources.length > 0 &&
                    ` (${handoffSources.length} referensi awal dari Brainstorming siap disimpan)`}
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  disabled={blueprintDraftBusy || !title.trim()}
                  onClick={async () => {
                    setBlueprintDraftBusy(true);
                    try {
                      const res = await authFetch("/api/ai/blueprint", {
                        method: "POST",
                        headers: { "Content-Type": "application/json" },
                        body: JSON.stringify({
                          action: "draft",
                          title,
                          method,
                          description: handoffMeta?.description,
                          topic: handoffMeta?.topic,
                          field: handoffMeta?.field,
                          location: handoffMeta?.location,
                          initialDataText,
                        }),
                      });
                      const data = await res.json();
                      if (res.ok && data.blueprint) {
                        setResearchBlueprint(
                          data.blueprint as Record<string, unknown>
                        );
                        flash("Draf Research Blueprint berhasil dibuat AI.");
                      } else {
                        flash(data.error || "Gagal membuat draf Blueprint.");
                      }
                    } catch {
                      flash(
                        "Tidak dapat menghubungi layanan AI untuk draf Blueprint."
                      );
                    } finally {
                      setBlueprintDraftBusy(false);
                    }
                  }}
                  className="inline-flex min-h-9 items-center gap-1.5 rounded-md border border-accent/40 bg-paper px-3 text-xs font-semibold text-accent hover:border-accent disabled:opacity-50"
                >
                  {blueprintDraftBusy ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <Sparkles className="h-3.5 w-3.5" />
                  )}
                  Buat Draft Blueprint dengan AI
                </button>
                <button
                  type="button"
                  onClick={() => setBlueprintOpen(true)}
                  className="inline-flex min-h-9 items-center gap-1.5 rounded-md border border-line bg-paper px-3 text-xs font-semibold text-ink hover:border-accent hover:text-accent"
                >
                  <BookOpen className="h-3.5 w-3.5" />
                  Edit Blueprint
                </button>
              </div>
            </div>
          </div>

          <div className={`${cardCls} space-y-3 p-4`}>
            <div>
              <p className="text-sm font-bold text-ink">
                Data atau Sumber Awal
              </p>
              <p className="mt-0.5 text-xs text-muted">
                Opsional. Digunakan untuk membangun konteks BAB I, khususnya
                pada bagian latar belakang penelitian.
              </p>
            </div>
            <div className="flex flex-col gap-3 sm:flex-row">
              <button
                type="button"
                onClick={() => setModal("dataAwal")}
                className="flex flex-1 flex-col items-center gap-1.5 rounded-md border border-dashed border-line bg-canvas p-3.5 text-center transition-colors hover:border-accent hover:text-accent"
              >
                <Plus className="h-5 w-5 text-accent" aria-hidden="true" />
                <span className="text-sm font-bold text-ink">
                  Tambah Data Awal atau File
                </span>
                {(initialDataText || initialDataFile) && (
                  <span className="text-xs font-semibold text-accent">
                    Sudah Diisi
                  </span>
                )}
              </button>
              <button
                type="button"
                onClick={() => setModal("artikel")}
                className="flex flex-1 flex-col items-center gap-1.5 rounded-md border border-dashed border-line bg-canvas p-3.5 text-center transition-colors hover:border-accent hover:text-accent"
              >
                <Layout className="h-5 w-5 text-accent" aria-hidden="true" />
                <span className="text-sm font-bold text-ink">
                  Unggah Artikel atau Buku ({refFiles.length}/20)
                </span>
              </button>
            </div>
          </div>
        </section>

        {/* Bagian 4 */}
        <section className="space-y-4 lg:col-span-5">
          <h2 className="text-base font-bold text-ink">
            4. Data Awal &amp; Pengaturan
          </h2>
          <div className="grid grid-cols-2 gap-x-5 gap-y-3.5 rounded-lg border border-accent/25 bg-accent-soft p-4">
            <div className="col-span-2">
              <p className="mb-0.5 text-xs font-semibold text-muted">Judul</p>
              <p className="line-clamp-2 text-sm font-bold text-ink">
                {title || "(Judul belum diisi)"}
              </p>
            </div>
            {(
              [
                ["Metode", method],
                ["Tahap", STAGES.find((s) => s.id === stage)!.label],
                ["Identitas Kampus", universityName || studentNim || "-"],
                ["Gaya Sitasi", citationStyle],
                ["Bab Aktif", `${customChapter ? chapters.length : 5} Bab`],
              ] as const
            ).map(([label, value]) => (
              <div key={label}>
                <p className="mb-0.5 text-xs font-semibold text-muted">
                  {label}
                </p>
                <p className="text-sm font-bold text-ink">{value}</p>
              </div>
            ))}
          </div>
          <button
            type="button"
            onClick={() => setModal("pratinjau")}
            className="flex w-full items-center justify-center gap-2 rounded-md border border-line bg-paper px-4 py-3 text-sm font-bold text-ink transition-colors hover:border-accent hover:text-accent"
          >
            <FileText size={20} aria-hidden="true" />
            Lihat Pratinjau Sampul
          </button>
        </section>
      </div>

      <div className="sticky bottom-0 z-30 flex justify-end rounded-lg border border-line bg-paper p-3.5 shadow-card">
        <button
          type="button"
          onClick={handleSave}
          disabled={busy === "save"}
          className="inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-md bg-ink px-6 text-sm font-bold text-white transition-colors hover:bg-accent disabled:opacity-60 sm:w-auto"
        >
          {busy === "save" ? (
            <Loader2 size={18} className="animate-spin" aria-hidden="true" />
          ) : (
            <Plus size={18} aria-hidden="true" />
          )}
          <span>
            {busy === "save"
              ? "Menyimpan…"
              : isEdit
                ? "Simpan Perubahan"
                : "Lanjutkan"}
          </span>
        </button>
      </div>

      {/* --- MODALS --- */}

      <Modal
        isOpen={modal === "logo"}
        onClose={close}
        title="Pilih Logo Kampus"
      >
        <div className="space-y-4">
          <div className="relative">
            <Search
              className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted"
              aria-hidden="true"
            />
            <input
              type="search"
              aria-label="Cari logo universitas"
              placeholder="Cari nama universitas atau singkatan…"
              value={logoQuery}
              onChange={(e) => setLogoQuery(e.target.value)}
              className={`${inputCls} pl-10 ${logoLoading ? "pr-9" : ""}`}
            />
            {logoLoading ? (
              <Loader2
                className="pointer-events-none absolute right-3 top-1/2 h-4 w-4 -translate-y-1/2 animate-spin text-muted"
                aria-hidden="true"
              />
            ) : null}
          </div>
          {logoLoading && logoResults.length === 0 ? (
            <div
              role="status"
              aria-live="polite"
              className="flex h-72 items-center justify-center gap-2 text-xs text-muted"
            >
              <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />{" "}
              Memuat daftar logo…
            </div>
          ) : logoResults.length === 0 ? (
            <p className="flex h-72 items-center justify-center text-center text-xs text-muted">
              Logo universitas tidak ditemukan di database lokal.
            </p>
          ) : (
            <div
              className={`grid h-72 grid-cols-1 content-start gap-2 overflow-y-auto pr-1 transition-opacity duration-150 sm:grid-cols-2 ${logoLoading ? "opacity-60" : "opacity-100"}`}
            >
              {logoResults.map((item) => (
                <button
                  key={`${item.slug}-${item.logoUrl}`}
                  type="button"
                  onClick={() => {
                    setManualLogo(true);
                    setCampusLogo(item.logoUrl);
                    close();
                  }}
                  className="flex items-center gap-2.5 rounded-md border border-line bg-paper px-3 py-2 text-left transition-[border-color,background-color,transform] duration-150 hover:border-accent hover:bg-accent-soft/40 active:scale-[0.99]"
                >
                  {/* eslint-disable-next-line @next/next/no-img-element -- logo lokal dari /logo-kampus/ */}
                  <img
                    src={item.logoUrl}
                    alt={item.nama}
                    width={32}
                    height={32}
                    className="h-8 w-8 shrink-0 rounded object-contain"
                  />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-xs font-semibold text-ink">
                      {item.nama}
                    </span>
                    <span className="block text-[11px] text-muted">
                      {item.singkatan}
                    </span>
                  </span>
                </button>
              ))}
            </div>
          )}
        </div>
      </Modal>

      <Modal
        isOpen={modal === "jenis"}
        onClose={close}
        title="Jenis Penelitian"
      >
        <div className="space-y-3">
          {TYPES.map((opt) => (
            <button
              key={opt}
              onClick={() => {
                setType(opt);
                close();
              }}
              className={optCls(type === opt)}
            >
              {opt}
            </button>
          ))}
        </div>
      </Modal>

      <Modal
        isOpen={modal === "metode"}
        onClose={close}
        title="Metode Penelitian"
      >
        <div className="space-y-4">
          <div className="relative">
            <Search
              className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted"
              aria-hidden="true"
            />
            <input
              type="search"
              aria-label="Cari metode"
              placeholder="Cari metode…"
              value={searchMethod}
              onChange={(e) => setSearchMethod(e.target.value)}
              className={`${inputCls} pl-10`}
            />
          </div>
          <div className="space-y-2">
            {METHODS.filter((m) =>
              m.toLowerCase().includes(searchMethod.toLowerCase())
            ).map((opt) => (
              <button
                key={opt}
                onClick={() => {
                  setMethod(opt);
                  setSearchMethod("");
                  close();
                }}
                className={optCls(method === opt)}
              >
                {opt}
              </button>
            ))}
          </div>
        </div>
      </Modal>

      <Modal
        isOpen={modal === "tahap"}
        onClose={close}
        title="Tahap Pengerjaan"
      >
        <div className="space-y-3">
          {STAGES.map((opt) => (
            <button
              key={opt.id}
              type="button"
              onClick={() => {
                setStage(opt.id);
                setChapters((prev) => applyStageToChapters(prev, opt.id));
                close();
              }}
              className={optCls(stage === opt.id)}
            >
              <span className="block">{opt.label}</span>
              <span className="mt-1 block text-xs font-normal text-muted">
                {opt.desc}
              </span>
            </button>
          ))}
        </div>
      </Modal>

      <Modal
        isOpen={modal === "pedoman"}
        onClose={close}
        title="Format Penulisan"
        actionLabel="Simpan"
      >
        <div className="space-y-6">
          <div className="flex overflow-x-auto gap-2 pb-1">
            {chapters.map((ch, idx) => (
              <button
                key={ch.id}
                onClick={() => setActiveChapter(idx)}
                className={`shrink-0 rounded-md px-3.5 py-2 text-sm font-semibold transition-colors ${activeChapter === idx ? "bg-ink text-white" : "bg-canvas text-muted hover:bg-accent-soft hover:text-ink"}`}
              >
                Bab {idx + 1}
              </button>
            ))}
            <button
              onClick={addChapter}
              aria-label="Tambah bab"
              className="shrink-0 rounded-md bg-canvas px-3 py-2 text-muted transition-colors hover:bg-accent-soft hover:text-ink"
            >
              <Plus size={18} />
            </button>
          </div>

          <div className="space-y-3">
            <p className="text-xs font-medium leading-5 text-muted">
              Struktur 4 tingkat. Klik judul dua kali untuk mengubah, gembok
              untuk mengunci.
            </p>
            <ChapterTree
              chapters={chapters}
              onChange={(next) => {
                setChapters(next);
                setCustomChapter(true);
              }}
              projectTitle={title}
              method={method}
              guidelineText={guidelineText}
              focusChapterIndex={activeChapter}
            />
          </div>
        </div>
      </Modal>

      <Modal isOpen={modal === "sitasi"} onClose={close} title="Gaya Sitasi">
        <div className="space-y-2">
          {CITATIONS.map((opt) => (
            <button
              key={opt}
              onClick={() => {
                setCitationStyle(opt);
                close();
              }}
              className={optCls(citationStyle === opt)}
            >
              {opt}
            </button>
          ))}
        </div>
      </Modal>

      <Modal
        isOpen={modal === "lanjutan"}
        onClose={close}
        title="Pengaturan Lanjutan"
        actionLabel="Simpan"
      >
        <div className="space-y-4">
          {(
            [
              [
                "Tahun terbit minimum",
                minYear,
                (v: string) => setMinYear(Number(v)),
                [2025, 2024, 2023, 2022, 2021, 2020, 2018, 2015, 2010].map(
                  (y) => [String(y), String(y)]
                ),
              ],
              [
                "Asal referensi",
                refOrigin,
                setRefOrigin,
                [
                  ["Campuran", "Campuran (Dalam & Luar negeri)"],
                  ["Dalam negeri", "Dalam negeri"],
                  ["Luar negeri", "Luar negeri"],
                ],
              ],
              [
                "Bahasa penulisan",
                language,
                setLanguage,
                [
                  ["Indonesia", "Bahasa Indonesia"],
                  ["Inggris", "Bahasa Inggris"],
                ],
              ],
            ] as const
          ).map(([label, value, setter, options]) => (
            <div key={label} className="space-y-1.5">
              <span className="mb-1.5 block text-xs font-semibold uppercase tracking-wide text-muted">
                {label}
              </span>
              <Select
                label={label}
                value={String(value)}
                onChange={(v) => setter(v)}
                options={options.map(([v, text]) => ({
                  value: v as string,
                  label: text as string,
                }))}
              />
            </div>
          ))}
          <div className="space-y-2">
            <span className="block text-xs font-semibold uppercase tracking-wide text-muted">
              Sumber referensi
            </span>
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
              {REF_SOURCES.map((src) => (
                <label
                  key={src}
                  className="flex cursor-pointer items-center gap-2 rounded-md border border-line bg-paper px-3 py-2.5 text-sm text-ink hover:border-accent"
                >
                  <input
                    type="checkbox"
                    checked={refSources.includes(src)}
                    onChange={() => toggleRefSource(src)}
                    className="h-4 w-4 rounded border-line text-accent focus-visible:ring-accent"
                  />
                  <span>{src}</span>
                </label>
              ))}
            </div>
          </div>
          <div className="flex items-center justify-between gap-4">
            <label
              htmlFor="toggle-internet"
              className="text-sm font-medium text-ink"
            >
              Cari data fenomena di internet
            </label>
            <button
              id="toggle-internet"
              role="switch"
              aria-checked={internetSearch}
              onClick={() => setInternetSearch(!internetSearch)}
              className={`relative h-6 w-11 shrink-0 rounded-full transition-colors ${internetSearch ? "bg-accent" : "bg-line"}`}
            >
              <span
                className={`absolute left-1 top-1 h-4 w-4 rounded-full bg-white shadow-sm transition-transform ${internetSearch ? "translate-x-5" : "translate-x-0"}`}
              />
            </button>
          </div>
          <button
            type="button"
            onClick={() => {
              setMinYear(2015);
              setRefOrigin("Campuran");
              setRefSources(["Umum"]);
              setLanguage("Indonesia");
              setInternetSearch(true);
            }}
            className="w-full rounded-md p-3 text-xs font-semibold text-red-700 transition-colors hover:bg-red-50"
          >
            Kembalikan ke bawaan
          </button>
        </div>
      </Modal>

      <Modal
        isOpen={modal === "dataAwal"}
        onClose={close}
        title="Data Awal Penelitian"
        actionLabel="Simpan"
      >
        <div className="space-y-4">
          <div className="space-y-1.5">
            <label
              htmlFor="observasi"
              className="mb-1.5 block text-xs font-semibold uppercase tracking-wide text-muted"
            >
              Catatan observasi awal
            </label>
            <textarea
              id="observasi"
              value={initialDataText}
              onChange={(e) => setInitialDataText(e.target.value)}
              placeholder="Tulis hasil observasi, wawancara, atau data awal lainnya…"
              className={`${areaCls} min-h-[140px]`}
            />
          </div>
          <label className="flex cursor-pointer flex-col items-center gap-2 rounded-md border border-dashed border-line bg-canvas p-4 transition-colors hover:border-accent">
            {busy === "dataAwal" ? (
              <Loader2 className="h-5 w-5 animate-spin text-accent" />
            ) : (
              <Upload className="h-5 w-5 text-muted" aria-hidden="true" />
            )}
            <span className="text-center text-sm font-semibold text-ink">
              Unggah file pendukung (PDF/DOCX, maks 10 MB)
            </span>
            {initialDataFile && (
              <span className="text-xs font-medium text-accent">
                {initialDataFile.name}
              </span>
            )}
            <input
              type="file"
              accept=".pdf,.docx"
              className="sr-only"
              onChange={(e) => onInitialFile(e.target.files?.[0])}
            />
          </label>
        </div>
      </Modal>

      <Modal
        isOpen={modal === "artikel"}
        onClose={close}
        title={`Artikel / Buku (${refFiles.length}/20)`}
        actionLabel="Simpan"
      >
        <div className="space-y-4">
          <label className="flex cursor-pointer flex-col items-center gap-2 rounded-md border border-dashed border-line bg-canvas p-4 transition-colors hover:border-accent">
            {busy === "artikel" ? (
              <Loader2 className="h-5 w-5 animate-spin text-accent" />
            ) : (
              <Upload className="h-5 w-5 text-muted" aria-hidden="true" />
            )}
            <span className="text-center text-sm font-semibold text-ink">
              Unggah referensi (PDF/DOCX, maks 15 MB per file)
            </span>
            <input
              type="file"
              accept=".pdf,.docx"
              multiple
              className="sr-only"
              onChange={(e) => onRefFiles(e.target.files)}
            />
          </label>
          {refFiles.length > 0 && (
            <ul className="space-y-2">
              {refFiles.map((f, i) => (
                <li
                  key={`${f.name}-${i}`}
                  className="flex items-center gap-3 rounded-md border border-line bg-canvas p-2.5"
                >
                  <FileText
                    size={16}
                    className="shrink-0 text-accent"
                    aria-hidden="true"
                  />
                  <span className="min-w-0 flex-1 truncate text-sm font-medium text-ink">
                    {f.name}
                  </span>
                  <button
                    onClick={() =>
                      setRefFiles((prev) => prev.filter((_, j) => j !== i))
                    }
                    aria-label={`Hapus ${f.name}`}
                    className="rounded p-1.5 text-muted transition-colors hover:bg-red-50 hover:text-red-700"
                  >
                    <X size={16} />
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
      </Modal>

      <Modal
        isOpen={modal === "pratinjau"}
        onClose={close}
        title="Pratinjau Sampul"
      >
        <div className="flex aspect-[1/1.414] w-full flex-col items-center border border-line bg-paper p-6 text-center font-serif text-ink shadow-card sm:p-10">
          <h2 className="text-xl sm:text-2xl font-bold uppercase">
            {type.includes("Artikel") ? "ARTIKEL ILMIAH" : "SKRIPSI"}
          </h2>
          <p className="mt-8 text-sm sm:text-base font-bold leading-relaxed uppercase">
            {title || "JUDUL PENELITIAN ANDA"}
          </p>
          <div className="my-auto py-6">
            <div className="w-24 h-24 sm:w-32 sm:h-32 mx-auto flex items-center justify-center">
              {campusLogo ? (
                // eslint-disable-next-line @next/next/no-img-element -- pratinjau logo unggahan pengguna (data URL), next/image tidak cocok
                <img
                  src={campusLogo}
                  alt="Logo kampus"
                  width={128}
                  height={128}
                  className="w-full h-full object-contain"
                />
              ) : (
                <BookOpen size={64} className="text-line" aria-hidden="true" />
              )}
            </div>
          </div>
          <div className="space-y-1">
            <p className="text-sm sm:text-base font-bold uppercase">
              {studentName || "NAMA MAHASISWA"}
            </p>
            <p className="text-sm sm:text-base font-bold">
              {studentNim || "NIM"}
            </p>
          </div>
          <div className="mt-8 space-y-1 uppercase font-bold text-sm sm:text-base">
            <p>{major ? `PROGRAM STUDI ${major}` : "PROGRAM STUDI"}</p>
            <p>{faculty ? `FAKULTAS ${faculty}` : "FAKULTAS"}</p>
            <p>{universityName || "NAMA UNIVERSITAS"}</p>
            <p>
              {new Date().getFullYear()}/{new Date().getFullYear() + 1}
            </p>
          </div>
        </div>
      </Modal>
      <BlueprintDrawer
        open={blueprintOpen}
        onClose={() => setBlueprintOpen(false)}
        projectTitle={title || "Proyek Baru"}
        method={method}
        initialBlueprint={researchBlueprint}
        saving={false}
        onSave={(bp: ResearchBlueprint) => {
          setResearchBlueprint(bp as unknown as Record<string, unknown>);
          setBlueprintOpen(false);
          flash("Research Blueprint diperbarui.");
        }}
      />
    </div>
  );
}

export default function NewProjectPage() {
  return (
    <Suspense
      fallback={
        <div
          role="status"
          aria-live="polite"
          className="flex items-center gap-2 p-8 text-sm text-muted"
        >
          <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> Memuat
          formulir…
        </div>
      }
    >
      <NewProjectForm />
    </Suspense>
  );
}
