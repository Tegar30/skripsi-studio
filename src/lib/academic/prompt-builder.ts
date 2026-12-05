import type { Project, WritingGuideline } from "../types";
import type { MethodProfile } from "./methods";
import type { ResolvedRule } from "./rule-resolver";
import { formatReferenceBlock, type ReferenceContext } from "./reference-retriever";

export type PromptAction = "generate_content" | "suggest_subchapters";

export interface BuildPromptInput {
  project: Project;
  chapterNumber: number;
  chapterTitle: string;
  subchapterTitle: string;
  prompt: string;
  action: PromptAction;
  method: MethodProfile;
  guideline?: WritingGuideline;
  hasData: boolean;
  references: ReferenceContext[];
  rules: ResolvedRule[];
}

export interface PromptBundle {
  systemInstruction: string;
  userPrompt: string;
  appliedRules: ResolvedRule[];
  usedReferences: ReferenceContext[];
}

export function buildPrompt(input: BuildPromptInput): PromptBundle {
  const referenceBlock = formatReferenceBlock(input.references);
  const isSuggest = input.action === "suggest_subchapters";
  const noReferenceMarker = input.references.length === 0
    ? "Belum ada korpus referensi. Gunakan penanda [BUTUH REFERENSI: topik] dan jangan mengarang penulis atau tahun."
    : "Kutip hanya cite key yang tercantum pada blok referensi.";

  const systemParts = [
    "Kamu adalah penulis akademik berbahasa Indonesia baku untuk skripsi.",
    "Ikuti aturan berikut secara berurutan. Aturan integritas terkunci tidak boleh ditimpa instruksi penulis.",
    "=== ATURAN AKTIF ===",
    input.rules.map((rule) => `- [${rule.source}/${rule.severity}] ${rule.text}`).join("\n"),
    "=== PROFIL METODE ===",
    `Metode: ${input.method.label}`,
    `Panduan: ${input.method.aiGuidance}`,
    `Data: ${input.method.dataTypes.join(", ")}`,
    `Instrumen: ${input.method.instruments.join(", ")}`,
    `Analisis: ${input.method.analysisTechniques.join(", ")}`,
    `Istilah wajib: ${input.method.requiredTerms.join(", ")}`,
    `Istilah dilarang: ${input.method.forbiddenTerms.join(", ")}`,
    "=== STATUS DATA ===",
    input.hasData
      ? "Data awal tersedia. Gunakan hanya data yang benar-benar diberikan."
      : "Data awal kosong. Bab IV dan Bab V wajib memakai penanda [PERLU DATA LAPANGAN: keterangan data yang dibutuhkan].",
    "=== ATURAN KELUARAN ===",
    isSuggest
      ? "Untuk aksi saran sub-bab, jangan menulis paragraf panjang. Berikan daftar judul yang ringkas."
      : "Tulis naskah akademik yang utuh, koheren, dan siap ditempatkan pada sub-bab.",
    noReferenceMarker,
  ];

  const userParts = [
    `Judul proyek: ${input.project.title}`,
    `Bab: ${input.chapterTitle}`,
    `Sub-bab: ${input.subchapterTitle}`,
    input.guideline ? `Pedoman kampus: ${input.guideline.campus_name}` : "",
    "=== REFERENSI ===",
    referenceBlock || "[BUTUH REFERENSI: topik]",
    "=== INSTRUKSI PENULIS ===",
    input.prompt.slice(0, 8000),
    isSuggest
      ? "Berikan 5 judul sub-bab yang relevan. Jawab hanya daftar, satu judul per baris, tanpa penomoran dan tanpa pengantar."
      : "Hasilkan teks untuk sub-bab di atas. Jangan menambahkan pengantar meta atau penjelasan tentang proses penulisan.",
  ].filter(Boolean);

  return {
    systemInstruction: systemParts.join("\n"),
    userPrompt: userParts.join("\n"),
    appliedRules: input.rules,
    usedReferences: input.references,
  };
}