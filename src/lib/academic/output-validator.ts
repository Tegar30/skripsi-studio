import type { ReferenceContext } from "./reference-retriever";

export interface ValidateOutputInput {
  text: string;
  usedReferences: ReferenceContext[];
  minYear: number;
  citationStyle?: string;
  chapterNumber?: number;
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

function lastNameOf(author: string): string {
  const trimmed = author.trim();
  return trimmed.includes(",")
    ? trimmed.split(",")[0].trim()
    : trimmed.split(/\s+/).pop() || trimmed;
}

function formatInlineCitation(
  ref: ReferenceContext,
  citationStyle?: string
): string {
  const style = (citationStyle || "APA 7th").toLowerCase();
  if (style.includes("ieee") || style.includes("vancouver")) {
    const num = ref.citeKey.match(/\d+/)?.[0] || "1";
    return `[${num}]`;
  }
  const firstAuthor =
    ref.authors[0]?.trim() ||
    ref.title.split(/\s+/).slice(0, 2).join(" ") ||
    "Anonim";
  const lastName = lastNameOf(firstAuthor);
  const authorPart =
    ref.authors.length >= 3
      ? `${lastName} et al.`
      : ref.authors.length === 2
        ? `${lastName} & ${lastNameOf(ref.authors[1])}`
        : lastName;
  const yearPart = ref.year ?? "n.d.";
  if (style.includes("mla")) {
    return `(${authorPart})`;
  }
  if (style.includes("chicago") || style.includes("harvard")) {
    return `(${authorPart} ${yearPart})`;
  }
  return `(${authorPart}, ${yearPart})`;
}

export function resolveRefCitations(
  text: string,
  usedReferences: ReferenceContext[],
  citationStyle?: string
): string {
  const byKey = new Map(usedReferences.map((r) => [r.citeKey, r]));
  return text
    .replace(/\[REF-(\d+)\]/g, (_full, num) => {
      const ref = byKey.get(`[REF-${num}]`);
      if (!ref) return "";
      return formatInlineCitation(ref, citationStyle);
    })
    .replace(/ {2,}/g, " ")
    .replace(/\s+([,.;:!?])/g, "$1");
}

export function validateOutput(input: ValidateOutputInput): ValidationResult {
  const warnings: string[] = [];
  const emDashReplaced = (input.text.match(/—/g) || []).length;
  let cleanedText = replaceEmDashes(input.text).trim();

  let clicheCount = 0;
  for (const cliche of CLICHES) {
    const pattern = new RegExp(
      cliche.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"),
      "gi"
    );
    const matches = cleanedText.match(pattern);
    if (matches) {
      clicheCount += matches.length;
      warnings.push(
        `Frasa klise terdeteksi: "${cliche}". Ganti dengan kalimat yang lebih spesifik.`
      );
    }
  }

  const knownKeys = new Set(
    input.usedReferences.map((reference) => reference.citeKey)
  );
  const citeMatches = Array.from(cleanedText.matchAll(/\[REF-(\d+)\]/g));
  let unknownCitationCount = 0;
  for (const match of citeMatches) {
    const key = `[REF-${match[1]}]`;
    if (!knownKeys.has(key)) {
      unknownCitationCount += 1;
      warnings.push(
        `Sitasi ${key} tidak terdaftar pada referensi yang diberikan.`
      );
    }
  }

  // Deteksi sitasi mentah (Nama, Tahun) yang ditulis AI di luar format [REF-N],
  // kecuali jika penulis dan tahunnya memang cocok dengan korpus referensi terverifikasi.
  const rawInlineMatches = Array.from(
    cleanedText.matchAll(
      /\(([A-Z][A-Za-z.'-]+(?:\s+(?:&|dan)\s+[A-Z][A-Za-z.'-]+|\s+et al\.?)?),\s*((?:19|20)\d{2})\)/g
    )
  ).filter((match) => {
    const rawAuthor = match[1]
      .toLowerCase()
      .replace(/\s+et al\.?$/, "")
      .trim();
    const firstSurname =
      rawAuthor.split(/\s+(?:&|dan)\s+/)[0]?.trim() || rawAuthor;
    const matchYear = Number(match[2]);
    return !input.usedReferences.some((ref) => {
      if (ref.year !== null && ref.year !== matchYear) return false;
      return ref.authors.some((author) =>
        author.toLowerCase().includes(firstSurname)
      );
    });
  });
  if (rawInlineMatches.length > 0) {
    warnings.push(
      `Ditemukan ${rawInlineMatches.length} sitasi mentah (${rawInlineMatches[0][1]}, ${rawInlineMatches[0][2]}) di luar korpus referensi terverifikasi.`
    );
  }

  // Konversi [REF-N] yang valid ke gaya sitasi aktif proyek agar tidak bocor mentah.
  if (input.citationStyle && input.usedReferences.length > 0) {
    cleanedText = resolveRefCitations(
      cleanedText,
      input.usedReferences,
      input.citationStyle
    );
  }

  let minYearViolations = 0;
  for (const reference of input.usedReferences) {
    if (
      reference.sourceType === "journal" &&
      reference.year !== null &&
      reference.year < input.minYear
    ) {
      minYearViolations += 1;
      warnings.push(
        `Referensi ${reference.citeKey} terbit tahun ${reference.year}, di bawah batas ${input.minYear}.`
      );
    }
  }

  // Batas tahun pada sitasi mentah hanya diperingatkan untuk Bab I (jurnal latar belakang),
  // dan mengecualikan referensi non-jurnal (buku/regulasi/web) yang terdaftar.
  const exemptYears = new Set(
    input.usedReferences
      .filter((r) => r.sourceType !== "journal" && r.year !== null)
      .map((r) => r.year as number)
  );
  if (!input.chapterNumber || input.chapterNumber === 1) {
    const rawCitations = Array.from(
      cleanedText.matchAll(
        /([A-Z][A-Za-z.'-]+(?:\s+et al\.?)?)\s*,\s*((?:19|20)\d{2})/g
      )
    );
    for (const match of rawCitations) {
      const year = Number(match[2]);
      if (year < input.minYear && !exemptYears.has(year)) {
        minYearViolations += 1;
        warnings.push(
          `Sitasi ${match[1]} (${year}) berada di bawah batas tahun jurnal ${input.minYear}.`
        );
      }
    }
  }

  if (/\[BUTUH REFERENSI:[^\]]*\]/.test(cleanedText)) {
    warnings.push(
      "Teks masih memuat penanda kebutuhan referensi. Tambahkan sumber nyata sebelum finalisasi."
    );
  }
  if (
    /\[(?:PERLU DATA LAPANGAN|MASUKKAN DATA HASIL OLAH)[^\]]*\]/i.test(
      cleanedText
    )
  ) {
    warnings.push(
      "Teks masih memuat penanda kebutuhan data lapangan. Lengkapi data sebelum finalisasi."
    );
  }

  const paragraphCount = cleanedText
    .split(/\n{2,}/)
    .map((part) => part.trim())
    .filter(Boolean).length;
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
