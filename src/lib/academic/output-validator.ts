import type { ReferenceContext } from "./reference-retriever";

export interface ValidateOutputInput {
  text: string;
  usedReferences: ReferenceContext[];
  minYear: number;
}

export interface ValidationStats {
  charCount: number;
  paragraphCount: number;
  citationCount: number;
  unknownCitationCount: number;
  clicheCount: number;
  emDashReplaced: number;
  minYearViolations: number;
}

export interface ValidationResult {
  cleanedText: string;
  warnings: string[];
  stats: ValidationStats;
}

const CLICHES = [
  "di era",
  "seiring perkembangan zaman",
  "tidak dapat dipungkiri",
  "penting untuk dicatat",
  "secara keseluruhan",
  "menjadi tulang punggung",
  "bagai dua sisi mata uang",
];

function replaceEmDashes(text: string): string {
  return text
    .replace(/(\d)\s*—\s*(\d)/g, "$1-$2")
    .replace(/([.!?])\s*—\s*/g, "$1 ")
    .replace(/\s*—\s*/g, ", ")
    .replace(/,\s*,/g, ",")
    .replace(/\s+([,.;:!?])/g, "$1");
}

export function validateOutput(input: ValidateOutputInput): ValidationResult {
  const warnings: string[] = [];
  const emDashReplaced = (input.text.match(/—/g) || []).length;
  const cleanedText = replaceEmDashes(input.text).trim();

  let clicheCount = 0;
  for (const cliche of CLICHES) {
    const pattern = new RegExp(cliche.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), "gi");
    const matches = cleanedText.match(pattern);
    if (matches) {
      clicheCount += matches.length;
      warnings.push(`Frasa klise terdeteksi: "${cliche}". Ganti dengan kalimat yang lebih spesifik.`);
    }
  }

  const knownKeys = new Set(input.usedReferences.map((reference) => reference.citeKey));
  const citeMatches = Array.from(cleanedText.matchAll(/\[REF-(\d+)\]/g));
  let unknownCitationCount = 0;
  for (const match of citeMatches) {
    const key = `[REF-${match[1]}]`;
    if (!knownKeys.has(key)) {
      unknownCitationCount += 1;
      warnings.push(`Sitasi ${key} tidak terdaftar pada referensi yang diberikan.`);
    }
  }

  let minYearViolations = 0;
  for (const reference of input.usedReferences) {
    if (reference.sourceType === "journal" && reference.year !== null && reference.year < input.minYear) {
      minYearViolations += 1;
      warnings.push(`Referensi ${reference.citeKey} terbit tahun ${reference.year}, di bawah batas ${input.minYear}.`);
    }
  }

  const rawCitations = Array.from(cleanedText.matchAll(/([A-Z][A-Za-z.'-]+(?:\s+et al\.?)?)\s*,\s*((?:19|20)\d{2})/g));
  for (const match of rawCitations) {
    const year = Number(match[2]);
    if (year < input.minYear) {
      minYearViolations += 1;
      warnings.push(`Sitasi ${match[1]} (${year}) berada di bawah batas tahun jurnal ${input.minYear}.`);
    }
  }

  if (/\[BUTUH REFERENSI:[^\]]*\]/.test(cleanedText)) {
    warnings.push("Teks masih memuat penanda kebutuhan referensi. Tambahkan sumber nyata sebelum finalisasi.");
  }
  if (/\[PERLU DATA LAPANGAN:[^\]]*\]/.test(cleanedText)) {
    warnings.push("Teks masih memuat penanda kebutuhan data lapangan. Lengkapi data sebelum finalisasi.");
  }

  const paragraphCount = cleanedText.split(/\n{2,}/).map((part) => part.trim()).filter(Boolean).length;
  const uniqueWarnings = Array.from(new Set(warnings));

  return {
    cleanedText,
    warnings: uniqueWarnings,
    stats: {
      charCount: cleanedText.length,
      paragraphCount,
      citationCount: citeMatches.length,
      unknownCitationCount,
      clicheCount,
      emDashReplaced,
      minYearViolations,
    },
  };
}