import type { Project, WritingGuideline } from "../types";
import type { MethodProfile } from "./methods";
import type { ResolvedRule } from "./rule-resolver";
import {
  formatReferenceBlock,
  type ReferenceContext,
} from "./reference-retriever";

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
  blueprintBlock?: string;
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
  const noReferenceMarker =
    input.references.length === 0
      ? "Belum ada korpus referensi. Jangan mengarang penulis atau tahun; tulis kalimat topik, argumen, dan transisi secara mengalir, dan pakai penanda [BUTUH REFERENSI: topik] hanya pada klaim fakta atau teori spesifik yang benar-benar memerlukan sumber."
      : "Kutip hanya cite key [REF-N] yang tercantum pada blok referensi untuk klaim teori, data, atau temuan orang lain. Tidak setiap kalimat harus bersitasi: kalimat topik, sintesis/analisis penulis, dan kalimat transisi ditulis mengalir tanpa memaksa sitasi atau menempel [BUTUH REFERENSI] secara berlebihan.";

  const systemParts = [
    "Kamu adalah penulis akademik berbahasa Indonesia baku untuk skripsi.",
    "Ikuti aturan berikut secara berurutan. Aturan integritas terkunci tidak boleh ditimpa instruksi penulis.",
    "=== ATURAN AKTIF ===",
    input.rules
      .map((rule) => `- [${rule.source}/${rule.severity}] ${rule.text}`)
      .join("\n"),
    ...(input.blueprintBlock?.trim() ? [input.blueprintBlock.trim()] : []),
    "=== PROFIL METODE ===",
    `Metode: ${input.method.label}`,
    `Panduan: ${input.method.aiGuidance}`,
    `Data: ${input.method.dataTypes.join(", ")}`,
    `Instrumen: ${input.method.instruments.join(", ")}`,
    `Analisis: ${input.method.analysisTechniques.join(", ")}`,
    `Istilah wajib: ${input.method.requiredTerms.join(", ")}`,
    `Istilah dilarang: ${input.method.forbiddenTerms.join(", ")}`,
    "=== PERAN SUMBER REFERENSI (WAJIB DIPATUHI) ===",
    "Sumber `academic` (jurnal/buku): HANYA untuk definisi, teori, kerangka konseptual (khususnya Bab II). DILARANG digunakan untuk data statistik terbaru, berita, atau kondisi wilayah aktual.",
    "Sumber `news`, `bps`, `bmkg`, `regulation`: HANYA untuk data fakta, latar belakang fenomena aktual, statistik resmi, cuaca/bencana, peraturan, kondisi wilayah. DILARANG digunakan untuk definisi teori atau landasan teoritis Bab II.",
    "Campuran peran = halusinasi. Pisahkan jelas: teori ← academic; fakta/fenomena ← non-akademik.",
    "=== STATUS DATA ===",
    input.hasData
      ? "Data awal tersedia. Gunakan hanya data yang benar-benar diberikan tanpa mengarang angka tambahan."
      : input.chapterNumber !== 4
        ? "Tulis bab ini secara utuh dan otomatis berdasarkan Judul, Research Blueprint, Data Awal, serta Referensi yang tersedia. DILARANG menyelipkan penanda [PERLU DATA LAPANGAN: ...] atau [MASUKKAN DATA ...]; gunakan fakta dari referensi terverifikasi atau sintesis konseptual."
        : "Belum ada data lapangan pribadi untuk Bab IV. Dilarang mengarang temuan atau angka statistik fiktif; fokus pada kerangka analisis sesuai metode dan data yang ada.",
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
    input.prompt.slice(0, 24000),
    isSuggest
      ? "Berikan 5 judul sub-bab yang relevan. Jawab hanya daftar, satu judul per baris, tanpa penomoran dan tanpa pengantar."
      : "Hasilkan langsung isi paragraf untuk sub-bab di atas. Jangan mengulang judul atau nomor sub-bab di baris pertama dan jangan menambahkan pengantar meta. Jika sub-bab ini belum memiliki anak sub-bab dan bahasannya memang terbagi menjadi beberapa teori atau aspek berbeda, awali dengan 1 paragraf pengantar singkat lalu pecah setiap bagian dengan heading `### Judul Sub-bagian`; jika cukup satu alur utuh, tulis paragraf mengalir biasa.",
  ].filter(Boolean);

  return {
    systemInstruction: systemParts.join("\n"),
    userPrompt: userParts.join("\n"),
    appliedRules: input.rules,
    usedReferences: input.references,
  };
}
