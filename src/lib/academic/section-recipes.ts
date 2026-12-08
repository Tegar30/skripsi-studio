import type { Chapter, Project, SubChapter } from "@/lib/types";
import { formatBlueprintContract } from "@/lib/research-blueprint-prompt";

export interface SectionRecipeInput {
  project: Project | null;
  chapterNumber: number;
  chapterTitle: string;
  subchapterTitle: string;
  subchapter?: SubChapter;
  chapter?: Chapter;
  activeChapterTitles?: string[];
  previousSubchapterText?: string;
  hasGroundingOrWebRefs?: boolean;
}

function getCanvasRecipe(
  chapterNumber: number,
  subchapterTitle: string,
  method: string,
  activeChapterTitles: string[],
  hasData: boolean,
  hasGroundingOrWebRefs = false
): string {
  const lower = subchapterTitle.toLowerCase();
  const isQuant = /kuantitatif|eksperimen|mixed/i.test(method);

  if (chapterNumber === 1) {
    if (lower.includes("latar belakang")) {
      return [
        "Resep Bab I — Latar Belakang:",
        "- Susun dengan pola piramida terbalik dari konteks makro ke khusus minimal 5 sampai 6 paragraf.",
        hasData
          ? "- Manfaatkan Data Awal Penelitian pengguna secara eksplisit."
          : "- Belum ada data lapangan pribadi; jangan menyelipkan penanda [PERLU DATA LAPANGAN: ...] atau mengklaim hasil observasi pribadi.",
        hasGroundingOrWebRefs
          ? "- Sertakan fenomena konkret dan regulasi/kebijakan resmi dari sumber web/grounding terverifikasi beserta tahun/nomor yang valid."
          : "- Jangan mengarang nomor regulasi atau statistik lapangan jika tidak ada di referensi.",
        "- Tunjukkan research gap dari perbandingan penelitian terdahulu yang valid.",
      ].join("\n");
    }
    if (lower.includes("rumusan masalah")) {
      return [
        "Resep Bab I — Rumusan Masalah:",
        "- Tarik langsung dari celah masalah di Latar Belakang dalam bentuk kalimat tanya atau pernyataan terukur.",
      ].join("\n");
    }
    if (lower.includes("tujuan") || lower.includes("sasaran")) {
      return [
        "Resep Bab I — Tujuan dan Sasaran:",
        "- Jumlah poin dan urutan wajib sejajar 1 banding 1 dengan Rumusan Masalah, menggunakan kata kerja operasional (menganalisis, mengidentifikasi, menguji, merumuskan).",
      ].join("\n");
    }
    if (lower.includes("manfaat")) {
      return [
        "Resep Bab I — Manfaat Penelitian:",
        "- Bagi secara jelas menjadi Manfaat Teoritis (kontribusi keilmuan) dan Manfaat Praktis (kontribusi bagi instansi/masyarakat/peneliti).",
      ].join("\n");
    }
    if (lower.includes("ruang lingkup") || lower.includes("batasan")) {
      return [
        "Resep Bab I — Ruang Lingkup:",
        "- Bagi menjadi Ruang Lingkup Wilayah (lokasi dan batas administratif/objek) dan Ruang Lingkup Materi (fokus variabel/substansi kajian).",
      ].join("\n");
    }
    if (lower.includes("kerangka")) {
      return [
        "Resep Bab I — Kerangka Berpikir:",
        "- Jelaskan alur logis berurutan dari isu/masalah -> input teori -> proses analisis -> output penelitian.",
      ].join("\n");
    }
    if (lower.includes("sistematika")) {
      const list =
        activeChapterTitles.length > 0
          ? activeChapterTitles.join("; ")
          : "BAB I PENDAHULUAN; BAB II TINJAUAN PUSTAKA; BAB III METODOLOGI PENELITIAN; BAB IV HASIL DAN PEMBAHASAN; BAB V PENUTUP";
      return [
        "Resep Bab I — Sistematika Penulisan:",
        `- Wajib membaca daftar judul bab aktual yang aktif di proyek (${list}) dan merangkum fokus tiap bab secara ringkas.`,
      ].join("\n");
    }
  }

  if (chapterNumber === 2) {
    if (lower.includes("sintesis")) {
      return [
        "Resep Bab II — Sintesis Teori:",
        "- Sajikan tabel ringkasan berisi kolom: Variabel/Konsep | Definisi Operasional Terpilih | Indikator Ukur | Pustaka Acuan.",
      ].join("\n");
    }
    if (
      lower.includes("terdahulu") ||
      lower.includes("empiris") ||
      lower.includes("relevan")
    ) {
      return [
        "Resep Bab II — Penelitian Terdahulu:",
        "- Sajikan matriks perbandingan jurnal asli (Peneliti & Tahun | Judul | Variabel | Metode | Hasil Utama), diikuti narasi analisis persamaan, perbedaan, dan posisi kebaruan riset ini.",
      ].join("\n");
    }
    if (lower.includes("kerangka") || lower.includes("hipotesis")) {
      return [
        "Resep Bab II — Kerangka Pemikiran & Hipotesis:",
        "- Rangkai hubungan antarvariabel dari teori yang telah disintesis.",
        isQuant
          ? "- Karena metode penelitian bersifat kuantitatif/eksperimen, rumuskan hipotesis penelitian (H1, H2, dst.) secara jelas dan teruji."
          : "- Jelaskan proposisi atau alur konseptual penelitian sesuai pendekatan metode.",
      ].join("\n");
    }
    return [
      "Resep Bab II — Landasan Teori:",
      "- Bedah tiap variabel dan konsep dari sumber ilmiah valid beserta indikator ukurnya secara mendalam, bukan sekadar definisi tempelan.",
    ].join("\n");
  }

  if (chapterNumber === 3) {
    return [
      `Resep Bab III — Metodologi Penelitian (Metode: ${method}):`,
      "- Sesuaikan seluruh narasi dengan karakteristik spesifik metode yang dipilih.",
      "- Turunkan indikator dari Bab II menjadi variabel dan definisi operasional (atau fokus & parameter kajian).",
      isQuant
        ? "- Jelaskan populasi, teknik sampling, ukuran sampel, serta instrumen dan uji validitas/reliabilitas."
        : "- Jelaskan informan/subjek penelitian, teknik pemilihan informan, serta uji keabsahan data.",
      "- Petakan teknik pengumpulan dan analisis data untuk menjawab tiap sasaran Bab I, lalu tutup dengan tahapan penelitian dan tabel Desain Survei/Penelitian.",
    ].join("\n");
  }

  const totalChapters = activeChapterTitles.length || 5;
  const isClosing =
    chapterNumber === totalChapters ||
    lower.includes("kesimpulan") ||
    lower.includes("simpulan") ||
    lower.includes("saran") ||
    lower.includes("penutup");

  if (isClosing) {
    if (lower.includes("saran") || lower.includes("rekomendasi")) {
      return [
        "Resep Bab Penutup — Saran:",
        "- Turunkan rekomendasi operasional dan konkret untuk pihak-pihak terkait yang disebut pada Manfaat Penelitian Bab I, serta saran spesifik bagi peneliti selanjutnya.",
      ].join("\n");
    }
    return [
      "Resep Bab Penutup — Kesimpulan:",
      "- Jawab satu per satu poin Rumusan Masalah Bab I berdasarkan temuan nyata penelitian.",
      "- DILARANG memunculkan teori baru atau kutipan baru pada bagian Kesimpulan.",
    ].join("\n");
  }

  if (chapterNumber >= 4) {
    if (
      lower.includes("gambaran umum") ||
      lower.includes("profil") ||
      lower.includes("objek") ||
      lower.includes("wilayah")
    ) {
      return [
        "Resep Bab IV — Gambaran Umum Wilayah/Objek:",
        "- Susun profil resmi wilayah, instansi, atau objek penelitian berdasarkan sumber resmi yang valid dan catatan data awal proyek.",
      ].join("\n");
    }
    if (lower.includes("pembahasan") || lower.includes("diskusi")) {
      return [
        "Resep Hasil & Pembahasan — Pembahasan:",
        "- Tafsirkan makna temuan, jelaskan penyebab atau mekanismenya, dan bandingkan hasilnya dengan teori serta penelitian terdahulu di Bab II.",
      ].join("\n");
    }
    return [
      "Resep Hasil Analisis (Gerbang Data):",
      hasData
        ? "- Wajib membaca dan mengolah data olahan atau catatan lapangan pengguna secara akurat tanpa menambah angka fiktif."
        : "- Data lapangan belum diisi. DILARANG mengarang angka palsu; susun kerangka narasi analitis dengan penanda [PERLU DATA LAPANGAN: keterangan] pada bagian nilai/hasil yang membutuhkan data nyata.",
    ].join("\n");
  }

  return "";
}

export function buildSectionRecipeBlock(input: SectionRecipeInput): string {
  const {
    project,
    chapterNumber,
    chapterTitle,
    subchapterTitle,
    subchapter,
    chapter,
    activeChapterTitles = [],
    previousSubchapterText,
  } = input;

  const citationStyle = project?.citation_style || "APA 7th";
  const method = project?.method || "Kualitatif";
  const hasData = Boolean(
    (project?.data_awal && project.data_awal.trim()) ||
    (project?.initial_data_text && project.initial_data_text.trim()) ||
    project?.initial_data_file_url
  );

  // Lapis 1: Pedoman kampus (guidelineNote + gaya_sitasi + format)
  const snapshot = (project?.pedoman_snapshot ?? {}) as Record<string, unknown>;
  const formatObj = (snapshot.format ?? {}) as Record<string, unknown>;
  const guidelineNotes = [
    subchapter?.guidelineNote
      ? `Catatan pedoman sub-bab: ${subchapter.guidelineNote}`
      : "",
    chapter?.guidelineNote
      ? `Catatan pedoman bab: ${chapter.guidelineNote}`
      : "",
    typeof formatObj.penomoran === "string"
      ? `Aturan penomoran pedoman: ${formatObj.penomoran}`
      : "",
    typeof formatObj.lain === "string"
      ? `Ketentuan khusus pedoman: ${formatObj.lain.slice(0, 600)}`
      : "",
  ].filter(Boolean);

  const layer1 = [
    "=== LAPIS 1: ATURAN PEDOMAN KAMPUS ===",
    `Gaya sitasi wajib: ${citationStyle}`,
    guidelineNotes.length > 0
      ? guidelineNotes.join("\n")
      : "Mengikuti standar akademik umum (A4, spasi 1,5, penulisan ilmiah baku).",
  ].join("\n");

  // Lapis 2: Resep berpikir per bab gaya Canvas
  const canvasRecipe = getCanvasRecipe(
    chapterNumber,
    subchapterTitle || chapterTitle,
    method,
    activeChapterTitles,
    hasData,
    Boolean(input.hasGroundingOrWebRefs)
  );
  const blueprintBlock = formatBlueprintContract(project?.research_blueprint, {
    chapterNumber,
    method,
    action: "write",
  });
  const relayBlock = previousSubchapterText?.trim()
    ? `Estafet teks sub-bab sebelumnya (jaga kesinambungan alur dan jangan mengulang kalimat yang sama):\n${previousSubchapterText.trim().slice(-2000)}`
    : "";

  const layer2 = [
    "=== LAPIS 2: OTAK PENULIS BAB (RESEP CANVAS) ===",
    canvasRecipe,
    blueprintBlock,
    relayBlock,
    "ATURAN KETAT INTEGRITAS SUMBER: Dilarang keras mengarang nama penulis, tahun terbit, judul artikel, peraturan, atau DOI/URL palsu. Gunakan HANYA sumber terverifikasi yang tersedia pada konteks.",
  ]
    .filter(Boolean)
    .join("\n\n");

  return `${layer1}\n\n${layer2}`;
}
