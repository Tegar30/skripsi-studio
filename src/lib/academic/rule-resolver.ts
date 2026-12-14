import type { Project, WritingGuideline } from "../types";
import type { MethodId } from "./methods";

export type RuleSource = "integrity" | "campus" | "project" | "default";
export type ResolvedRuleSeverity = "locked" | "required" | "soft";

export interface ResolvedRule {
  id: string;
  source: RuleSource;
  severity: ResolvedRuleSeverity;
  text: string;
  locked: boolean;
  conflict?: string;
}

export interface RuleConflict {
  key: string;
  winner: RuleSource;
  loser: RuleSource;
  note: string;
}

export interface ResolveRulesInput {
  project: Project;
  guideline?: WritingGuideline;
  method: MethodId;
  chapterNumber: number;
  subchapterTitle: string;
  hasData: boolean;
  hasReferences: boolean;
  authorInstruction: string;
}

export interface ResolvedRuleSet {
  rules: ResolvedRule[];
  conflicts: RuleConflict[];
  promptBlock: string;
}

function integrityRules(input: ResolveRulesInput): ResolvedRule[] {
  const rules: ResolvedRule[] = [
    {
      id: "integrity-no-fabrication",
      source: "integrity",
      severity: "locked",
      locked: true,
      text: "Dilarang mengarang sitasi, penulis, tahun, angka statistik, tabel, grafik, atau kutipan wawancara.",
    },
    {
      id: "integrity-citation-corpus",
      source: "integrity",
      severity: "locked",
      locked: true,
      text: input.hasReferences
        ? "Mode closed-corpus: kutip hanya referensi yang diberikan pada blok referensi untuk klaim teoretis, data, atau temuan orang lain (kalimat topik, analisis penulis, dan transisi tidak perlu dipaksa bersitasi). Jika perlu menyebut peraturan perundang-undangan (UU/PP/Perda), hanya boleh menyebut peraturan yang memang dibahas di dalam artikel terverifikasi tersebut (kutip melalui artikelnya), jangan mengarang nomor peraturan baru."
        : "Belum ada referensi tersimpan. Jangan mengarang penulis atau tahun. Gunakan penanda [BUTUH REFERENSI: topik].",
    },
    {
      id: "integrity-em-dash",
      source: "integrity",
      severity: "locked",
      locked: true,
      text: "Dilarang memakai tanda pisah panjang (em dash). Gunakan koma, titik, atau tanda hubung standar sesuai konteks.",
    },
    {
      id: "integrity-cliche",
      source: "integrity",
      severity: "locked",
      locked: true,
      text: "Hindari frasa klise AI berbahasa Indonesia. Tulis kalimat akademik yang spesifik dan langsung.",
    },
  ];

  const isResultsChapter =
    input.chapterNumber === 4 ||
    /hasil|pembahasan|temuan/i.test(input.subchapterTitle);
  if (isResultsChapter && !input.hasData) {
    rules.push({
      id: "integrity-data-gate",
      source: "integrity",
      severity: "locked",
      locked: true,
      text: "Bab hasil sedang tanpa data lapangan. Dilarang mengarang temuan. Gunakan penanda [PERLU DATA LAPANGAN: keterangan data yang dibutuhkan].",
    });
  }

  return rules;
}

function campusRules(
  guideline: WritingGuideline | undefined,
  chapterNumber: number,
  conflicts: RuleConflict[]
): ResolvedRule[] {
  if (!guideline) return [];
  const rules: ResolvedRule[] = [
    {
      id: "campus-name",
      source: "campus",
      severity: "required",
      locked: false,
      text: `Pedoman kampus yang berlaku: ${guideline.campus_name}.`,
    },
  ];

  const templates = guideline.chapter_templates || {};
  const activeKey = Object.keys(templates).find((k) => {
    const m = k.match(/\d+/);
    return m ? Number(m[0]) === chapterNumber : false;
  });
  const activeTemplate = activeKey ? templates[activeKey] : undefined;
  if (activeTemplate) {
    const conflictNote = conflicts.find(
      (item) => item.key === "chapter-structure"
    )?.note;
    rules.push({
      id: "campus-chapter-template",
      source: "campus",
      severity: conflictNote ? "soft" : "required",
      locked: false,
      text: conflictNote
        ? `Referensi struktur kampus Bab ${chapterNumber}: ${JSON.stringify(activeTemplate).slice(0, 800)}. (Tetap ikuti struktur bab kustom proyek.)`
        : `Struktur bab resmi kampus Bab ${chapterNumber}: ${JSON.stringify(activeTemplate).slice(0, 800)}.`,
      conflict: conflictNote,
    });
  }

  return rules;
}

function projectRules(input: ResolveRulesInput): ResolvedRule[] {
  const rules: ResolvedRule[] = [];
  const settings = input.project.ref_settings || {};
  const minYear = Number(settings.minYear);
  if (Number.isFinite(minYear) && minYear > 0) {
    rules.push({
      id: "project-min-year",
      source: "project",
      severity: "required",
      locked: false,
      text: `Tahun terbit minimum untuk sumber jurnal adalah ${minYear}. Buku teori klasik dan peraturan dikecualikan dari batas ini.`,
    });
  }
  if (settings.refOrigin) {
    rules.push({
      id: "project-ref-origin",
      source: "project",
      severity: "soft",
      locked: false,
      text: `Asal referensi yang diminta: ${String(settings.refOrigin)}.`,
    });
  }
  if (settings.refSource) {
    rules.push({
      id: "project-ref-source",
      source: "project",
      severity: "soft",
      locked: false,
      text: `Sumber referensi yang diminta: ${String(settings.refSource)}.`,
    });
  }
  if (settings.language) {
    rules.push({
      id: "project-language",
      source: "project",
      severity: "required",
      locked: false,
      text: `Bahasa penulisan: ${String(settings.language)}.`,
    });
  }
  if (input.project.citation_style) {
    rules.push({
      id: "project-citation-style",
      source: "project",
      severity: "required",
      locked: false,
      text: `Gaya sitasi proyek: ${input.project.citation_style}. Pertahankan konsistensi sitasi dalam teks.`,
    });
  }
  if (settings.internetSearch === false) {
    rules.push({
      id: "project-internet-off",
      source: "project",
      severity: "soft",
      locked: false,
      text: "Pencarian internet tambahan dimatikan. Jangan mengklaim sumber daring baru di luar korpus referensi.",
    });
  }
  if (input.authorInstruction) {
    rules.push({
      id: "project-author-instruction",
      source: "project",
      severity: "soft",
      locked: false,
      text: `Instruksi penulis: ${input.authorInstruction}`,
    });
  }
  return rules;
}

function detectConflicts(input: ResolveRulesInput): RuleConflict[] {
  const conflicts: RuleConflict[] = [];
  const guideline = input.guideline;
  if (!guideline || !input.project.custom_outline?.length) return conflicts;

  const templates = guideline.chapter_templates || {};
  const templateTitles = Object.values(templates)
    .map((value) =>
      value && typeof value === "object" && "title" in value
        ? String((value as { title?: unknown }).title || "")
        : ""
    )
    .filter(Boolean);
  const customTitles = input.project.custom_outline
    .map((chapter) => chapter.title)
    .filter(Boolean);

  if (
    templateTitles.length > 0 &&
    customTitles.length > 0 &&
    templateTitles.join("|") !== customTitles.join("|")
  ) {
    conflicts.push({
      key: "chapter-structure",
      winner: "campus",
      loser: "project",
      note: "Struktur bab kustom berbeda dari pedoman kampus. Pedoman kampus diprioritaskan untuk struktur resmi; perbedaan dicatat sebagai konflik.",
    });
  }

  return conflicts;
}

export function resolveRules(input: ResolveRulesInput): ResolvedRuleSet {
  const conflicts = detectConflicts(input);
  const rules: ResolvedRule[] = [
    ...integrityRules(input),
    ...campusRules(input.guideline, input.chapterNumber, conflicts),
    ...projectRules(input),
    {
      id: "default-academic-style",
      source: "default",
      severity: "soft",
      locked: false,
      text: "Gunakan bahasa Indonesia akademik baku, paragraf koheren, dan hindari pengulangan definisi.",
    },
  ];

  const promptBlock = rules
    .map(
      (rule, index) =>
        `${index + 1}. [${rule.source}/${rule.severity}] ${rule.text}`
    )
    .join("\n");

  return { rules, conflicts, promptBlock };
}
