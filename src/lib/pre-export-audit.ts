import type { Chapter, Project } from "./types";
import { normalizeResearchBlueprint } from "./research-blueprint";
import { parseLayoutPreferences } from "./preferences";
import { generateFrontMatter } from "./academic/front-matter-generator";

export type AuditSeverity = "critical" | "warning" | "ok";

export type AuditCategory =
  | "cover_format"
  | "kelengkapan_bab"
  | "data_bab4"
  | "blueprint"
  | "sitasi"
  | "tabel_gambar";

export interface AuditItem {
  id: string;
  category: AuditCategory;
  severity: AuditSeverity;
  title: string;
  detail: string;
  chapterNumber?: number;
}

export interface PreExportAuditStats {
  totalWords: number;
  filledChapters: number;
  totalChapters: number;
  tablesCount: number;
  figuresCount: number;
  referencesCount: number;
}

export interface PreExportAuditReport {
  score: number;
  criticalCount: number;
  warningCount: number;
  okCount: number;
  items: AuditItem[];
  stats: PreExportAuditStats;
}

function stripHtml(raw: string): string {
  return raw
    .replace(/<(?:\/p|\/div|\/h[1-6]|\/li|\/tr|br\s*\/?)>/gi, "\n")
    .replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;/gi, " ")
    .replace(/[ \t]+/g, " ")
    .replace(/\n+/g, "\n")
    .trim();
}

function countWords(text: string): number {
  if (!text) return 0;
  return text.split(/\s+/).filter(Boolean).length;
}

function stripHeadingLines(plain: string): string {
  return plain
    .split("\n")
    .filter((line) => !/^(?:#{1,4}\s*)?\d+(?:\.\d+)+\s+\S/.test(line.trim()))
    .join("\n")
    .trim();
}

const PLACEHOLDER_RE =
  /\[(?:PERLU DATA LAPANGAN|MASUKKAN DATA(?: HASIL OLAH)?|BUTUH REFERENSI)[^\]]*\]/gi;
const UNRESOLVED_REF_RE = /\[REF-\d+\]/g;

function checkCaptionSequence(
  labels: string[],
  kind: "Tabel" | "Gambar"
): { duplicates: string[]; gaps: string[] } {
  const seen = new Set<string>();
  const duplicates: string[] = [];
  const byChapter = new Map<string, number[]>();

  for (const label of labels) {
    const m = label.match(/(?:Tabel|Gambar)\s+([IVX\d]+)[.-](\d+)/i);
    if (!m) continue;
    const chap = m[1].toUpperCase();
    const num = Number(m[2]);
    const key = `${chap}.${num}`;
    if (seen.has(key)) duplicates.push(`${kind} ${chap}.${num}`);
    seen.add(key);

    const list = byChapter.get(chap) ?? [];
    list.push(num);
    byChapter.set(chap, list);
  }

  const gaps: string[] = [];
  for (const [chap, nums] of byChapter.entries()) {
    const sorted = [...new Set(nums)].sort((a, b) => a - b);
    for (let i = 0; i < sorted.length; i++) {
      const expected = i === 0 ? 1 : sorted[i - 1] + 1;
      if (sorted[i] > expected) {
        gaps.push(
          `${kind} ${chap}.${expected} terlewat sebelum ${kind} ${chap}.${sorted[i]}`
        );
      }
    }
  }

  return { duplicates, gaps };
}

export function runPreExportAudit(input: {
  project: Project;
  chapters: Chapter[];
  references?: Array<{ title?: string }>;
}): PreExportAuditReport {
  const { project, chapters, references = [] } = input;
  const items: AuditItem[] = [];

  // 1. Kelengkapan Identitas Cover & Format Penulisan
  const missingCover: string[] = [];
  if (!project.student_name?.trim()) missingCover.push("Nama Mahasiswa");
  if (!project.student_nim?.trim()) missingCover.push("NIM");
  if (!project.university_name?.trim()) missingCover.push("Universitas");
  if (!project.major?.trim()) missingCover.push("Program Studi");

  if (missingCover.length > 0) {
    items.push({
      id: "cover-missing",
      category: "cover_format",
      severity: "warning",
      title: "Identitas Cover Belum Lengkap",
      detail: `Kolom cover berikut masih kosong: ${missingCover.join(", ")}. Cover & Kata Pengantar otomatis membutuhkannya.`,
    });
  } else {
    items.push({
      id: "cover-ok",
      category: "cover_format",
      severity: "ok",
      title: "Identitas Cover & Format Siap",
      detail:
        "Nama, NIM, universitas, dan program studi sudah terisi untuk Cover & Kata Pengantar otomatis.",
    });
  }

  // 2. Kelengkapan Bab & Subbab + Hitung Kata
  let totalWords = 0;
  let filledChapters = 0;
  const emptyChapters: number[] = [];
  const plainByChapter = new Map<number, string>();

  for (const ch of chapters) {
    const plain = stripHtml(ch.content || "");
    plainByChapter.set(ch.chapter_number, plain);
    const bodyPlain = stripHeadingLines(plain);
    const words = countWords(bodyPlain);
    totalWords += words;
    if (words >= 20) filledChapters += 1;
    else emptyChapters.push(ch.chapter_number);
  }

  if (chapters.length === 0 || filledChapters === 0) {
    items.push({
      id: "chapters-all-empty",
      category: "kelengkapan_bab",
      severity: "critical",
      title: "Belum Ada Naskah Bab yang Terisi",
      detail:
        "Seluruh bab masih kosong atau terlalu singkat. Tulis minimal satu bab sebelum mengekspor.",
    });
  } else if (emptyChapters.length > 0) {
    items.push({
      id: "chapters-partial",
      category: "kelengkapan_bab",
      severity: "warning",
      title: `${emptyChapters.length} Bab Masih Kosong`,
      detail: `Bab ${emptyChapters.join(", ")} belum memiliki isi naskah yang memadai.`,
    });
  } else {
    items.push({
      id: "chapters-ok",
      category: "kelengkapan_bab",
      severity: "ok",
      title: "Semua Bab Terisi",
      detail: `${filledChapters} dari ${chapters.length} bab sudah berisi (${totalWords.toLocaleString("id-ID")} kata).`,
    });
  }

  // 3. Kesiapan Data Bab Hasil & Sisa Penanda Placeholder
  const bab4 =
    chapters.find((c) => /hasil|pembahasan|analisis/i.test(c.title)) ??
    chapters.find((c) => c.chapter_number === 4);
  const resultsChapterNumber = bab4?.chapter_number ?? 4;
  if (bab4) {
    const bab4Plain = stripHeadingLines(
      plainByChapter.get(resultsChapterNumber) ?? ""
    );
    const bab4Placeholders = bab4Plain.match(PLACEHOLDER_RE) ?? [];
    if (countWords(bab4Plain) < 20) {
      items.push({
        id: "bab4-empty",
        category: "data_bab4",
        severity: "warning",
        title: `Bab ${resultsChapterNumber} (Hasil & Pembahasan) Belum Diisi`,
        detail:
          "Bab hasil memerlukan data lapangan dan temuan penelitian dari Anda sebelum finalisasi.",
        chapterNumber: resultsChapterNumber,
      });
    } else if (bab4Placeholders.length > 0) {
      items.push({
        id: "bab4-placeholders",
        category: "data_bab4",
        severity: "warning",
        title: `Bab ${resultsChapterNumber} Masih Memuat ${bab4Placeholders.length} Penanda Data`,
        detail: `Lengkapi bagian bertanda ${bab4Placeholders[0]} pada Bab ${resultsChapterNumber} dengan data hasil olah Anda.`,
        chapterNumber: resultsChapterNumber,
      });
    }
  }

  for (const ch of chapters) {
    if (ch.chapter_number === resultsChapterNumber) continue;
    const plain = plainByChapter.get(ch.chapter_number) ?? "";
    const leftover = plain.match(PLACEHOLDER_RE) ?? [];
    if (leftover.length > 0) {
      items.push({
        id: `placeholder-bab-${ch.chapter_number}`,
        category: "data_bab4",
        severity: "warning",
        title: `Penanda Placeholder Tertinggal di Bab ${ch.chapter_number}`,
        detail: `Ditemukan ${leftover.length} penanda (${leftover[0]}). Sebaiknya ganti dengan narasi utuh.`,
        chapterNumber: ch.chapter_number,
      });
    }
  }

  // 4. Konsistensi Research Blueprint
  const bp = normalizeResearchBlueprint(project.research_blueprint);
  const fullTextLower = Array.from(plainByChapter.values())
    .join(" ")
    .toLowerCase();
  const focusTerms = [
    bp.variabel.independen,
    bp.variabel.dependen,
    bp.variabel.intervening,
    bp.fokusPenelitian,
    bp.produkTarget,
  ]
    .flatMap((s) => s.split(/[,;\n]+/))
    .flatMap((s) => s.split(/\s+(?:dan|serta)\s+/i))
    .map((s) => s.replace(/\([^)]*\)/g, "").trim())
    .filter((s) => s.length >= 3);
  const hasBlueprint =
    bp.rumusanMasalah.length > 0 ||
    focusTerms.length > 0 ||
    Boolean(bp.metodePenelitian.trim());

  if (!hasBlueprint) {
    items.push({
      id: "blueprint-empty",
      category: "blueprint",
      severity: "warning",
      title: "Research Blueprint Belum Diisi",
      detail:
        "Isi Research Blueprint agar rumusan masalah, fokus/variabel, dan metode terkunci konsisten di Bab I–V.",
    });
  } else if (fullTextLower.length > 0 && focusTerms.length > 0) {
    const missingFocus = focusTerms.filter(
      (f) => !fullTextLower.includes(f.toLowerCase())
    );
    if (missingFocus.length > 0) {
      items.push({
        id: "blueprint-drift",
        category: "blueprint",
        severity: "warning",
        title: "Istilah Fokus/Variabel Blueprint Belum Muncul di Naskah",
        detail: `Fokus berikut belum ditemukan dalam teks naskah: ${missingFocus.slice(0, 3).join(", ")}.`,
      });
    } else {
      items.push({
        id: "blueprint-ok",
        category: "blueprint",
        severity: "ok",
        title: "Konsistensi Research Blueprint Terjaga",
        detail:
          "Variabel/fokus utama dari Research Blueprint konsisten muncul di dalam naskah.",
      });
    }
  }

  // 5. Sitasi & Referensi
  const unresolvedRefs: number[] = [];
  for (const ch of chapters) {
    const plain = plainByChapter.get(ch.chapter_number) ?? "";
    if (UNRESOLVED_REF_RE.test(plain)) {
      unresolvedRefs.push(ch.chapter_number);
    }
    UNRESOLVED_REF_RE.lastIndex = 0;
  }

  if (unresolvedRefs.length > 0) {
    items.push({
      id: "citations-unresolved",
      category: "sitasi",
      severity: "critical",
      title: "Penanda Sitasi Mentah [REF-N] Masih Tertinggal",
      detail: `Ditemukan penanda [REF-N] yang belum terkonversi di Bab ${unresolvedRefs.join(", ")}.`,
    });
  } else if (references.length === 0) {
    items.push({
      id: "references-empty",
      category: "sitasi",
      severity: "warning",
      title: "Daftar Referensi Proyek Masih Kosong",
      detail:
        "Tambahkan referensi terverifikasi agar Daftar Pustaka otomatis ikut terekspor ke DOCX.",
    });
  } else {
    items.push({
      id: "citations-ok",
      category: "sitasi",
      severity: "ok",
      title: "Sitasi & Daftar Pustaka Siap",
      detail: `${references.length} referensi siap dimasukkan ke Daftar Pustaka dan tidak ada penanda [REF-N] tertinggal.`,
    });
  }

  // 6. Penomoran Tabel & Gambar (sinkron Daftar Tabel & Daftar Gambar)
  const prefs = parseLayoutPreferences(project.layout_preferences);
  const fullPlainText = Array.from(plainByChapter.values()).join("\n");
  const fm = generateFrontMatter(
    chapters,
    fullPlainText,
    prefs.numbering_style
  );
  // Hitung tabel nyata dari isi bab (Markdown/HTML), bukan hanya caption LOT.
  const rawAll = chapters.map((ch) => ch.content || "").join("\n");
  const rawLines = rawAll.split("\n");
  const isMdTable = (l: string) => /^\s*\|.*\|\s*$/.test(l);
  const mdBlocks = rawLines.filter(
    (l, i) => isMdTable(l) && !isMdTable(rawLines[i - 1] ?? "")
  ).length;
  const htmlTables = (rawAll.match(/<table[\s>]/gi) || []).length;
  const actualTablesCount = Math.max(mdBlocks, htmlTables, fm.lot.length);
  const tableCheck = checkCaptionSequence(
    fm.lot.map((t) => t.label),
    "Tabel"
  );
  const figureCheck = checkCaptionSequence(
    fm.lof.map((f) => f.label),
    "Gambar"
  );
  const seqIssues = [
    ...tableCheck.duplicates.map((d) => `Nomor duplikat: ${d}`),
    ...tableCheck.gaps,
    ...figureCheck.duplicates.map((d) => `Nomor duplikat: ${d}`),
    ...figureCheck.gaps,
  ];

  if (seqIssues.length > 0) {
    items.push({
      id: "captions-sequence",
      category: "tabel_gambar",
      severity: "warning",
      title: "Urutan Nomor Tabel/Gambar Tidak Berurutan",
      detail: seqIssues.slice(0, 3).join("; "),
    });
  } else {
    items.push({
      id: "captions-ok",
      category: "tabel_gambar",
      severity: "ok",
      title: "Daftar Tabel & Gambar Sinkron (Caption)",
      detail: `Terdeteksi ${actualTablesCount} tabel nyata (${fm.lot.length} dengan caption bernomor) dan ${fm.lof.length} gambar dengan penomoran berurutan.`,
    });
  }

  const criticalCount = items.filter((i) => i.severity === "critical").length;
  const warningCount = items.filter((i) => i.severity === "warning").length;
  const okCount = items.filter((i) => i.severity === "ok").length;
  const rawScore = 100 - criticalCount * 20 - warningCount * 8;
  const score = Math.max(0, Math.min(100, rawScore));

  return {
    score,
    criticalCount,
    warningCount,
    okCount,
    items,
    stats: {
      totalWords,
      filledChapters,
      totalChapters: chapters.length,
      tablesCount: actualTablesCount,
      figuresCount: fm.lof.length,
      referencesCount: references.length,
    },
  };
}
