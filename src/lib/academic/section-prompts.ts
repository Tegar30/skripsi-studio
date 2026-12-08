/**
 * Blueprint pola pikir dan struktur penulisan untuk tiap jenis bagian skripsi.
 * Dipakai /api/ai/generate mode auto_write agar penulisan 1-klik tidak
 * bergantung pada prompt manual pengguna.
 */

export type SectionKind =
  | "latar_belakang"
  | "rumusan_masalah"
  | "tujuan"
  | "sasaran"
  | "manfaat"
  | "ruang_lingkup"
  | "kerangka_berpikir"
  | "tinjauan_pustaka"
  | "sintesis_teori"
  | "penelitian_terdahulu"
  | "metodologi"
  | "gambaran_umum"
  | "hasil_pembahasan"
  | "kesimpulan_saran"
  | "umum";

export interface SectionBlueprint {
  kind: SectionKind;
  mindset: string;
  structure: string[];
  /** Boleh menyusun rincian bertingkat (A/B/C, 1/2/3, bullet, strip). */
  allowStructuredLists: boolean;
}

const PROSE_NOTE =
  "Tulis sebagai paragraf prosa akademik yang mengalir, tanpa daftar bertingkat.";

const LIST_NOTE =
  "Bila topiknya enumeratif, prioritaskan daftar bernomor angka (1., 2., 3.) atau bullet • / strip - dengan butir berupa frasa atau kalimat utuh.";

export const SECTION_BLUEPRINTS: Record<
  Exclude<SectionKind, "umum">,
  SectionBlueprint
> = {
  latar_belakang: {
    kind: "latar_belakang",
    mindset:
      "Bayangkan pembimbing membaca halaman pertama. Mulai dari konteks makro, turun ke fenomena lokal beserta data, tunjukkan celah riset, lalu tutup dengan urgensi dan kebaruan penelitian.",
    structure: [
      "Paragraf 1: konteks makro atau teori yang menaungi topik.",
      "Paragraf 2-3: fenomena penelitian berdasarkan referensi terverifikasi atau data awal yang tersedia.",
      "Paragraf 4: celah atau persoalan dari penelitian terdahulu.",
      "Paragraf 5-6: urgensi dan kebaruan penelitian.",
    ],
    allowStructuredLists: false,
  },
  rumusan_masalah: {
    kind: "rumusan_masalah",
    mindset:
      "Rumusan masalah adalah pertanyaan penelitian yang akan dijawab langsung oleh kesimpulan. Setiap pertanyaan harus operasional dan dapat dijawab desain penelitian.",
    structure: [
      "Kalimat pengantar singkat (satu paragraf).",
      "Pertanyaan penelitian berurutan, satu pertanyaan per butir.",
    ],
    allowStructuredLists: true,
  },
  tujuan: {
    kind: "tujuan",
    mindset:
      "Tujuan menjawab rumusan masalah satu per satu. Gunakan kata kerja terukur seperti mengidentifikasi, menganalisis, menguji, atau mendeskripsikan.",
    structure: [
      "Kalimat pengantar singkat.",
      "Butir tujuan yang sejajar dengan rumusan masalah.",
    ],
    allowStructuredLists: true,
  },
  sasaran: {
    kind: "sasaran",
    mindset:
      "Sasaran adalah langkah atau target operasional konkret untuk mencapai tujuan penelitian, bukan penerima manfaat.",
    structure: [
      "Paragraf pengantar singkat.",
      "Butir sasaran operasional yang sejajar dengan tujuan penelitian.",
    ],
    allowStructuredLists: true,
  },
  manfaat: {
    kind: "manfaat",
    mindset:
      "Manfaat menjelaskan kontribusi teoretis dan praktis penelitian secara spesifik, bukan janji umum.",
    structure: [
      "Manfaat teoretis: kontribusi pada teori atau model.",
      "Manfaat praktis: kontribusi bagi praktisi, institusi, atau kebijakan.",
    ],
    allowStructuredLists: true,
  },
  ruang_lingkup: {
    kind: "ruang_lingkup",
    mindset:
      "Ruang lingkup membatasi variabel, lokasi, waktu, dan unit analisis agar pembaca tahu cakupan yang diuji.",
    structure: [
      "Batasan variabel atau konsep.",
      "Batasan lokasi, waktu, dan unit analisis.",
      "Hal yang sengaja tidak diteliti bila relevan.",
    ],
    allowStructuredLists: true,
  },
  kerangka_berpikir: {
    kind: "kerangka_berpikir",
    mindset:
      "Kerangka berpikir menjelaskan hubungan antarvariabel atau antar konsep dan alur logika menuju hipotesis atau fokus analisis.",
    structure: [
      "Uraian hubungan antarvariabel atau antar konsep.",
      "Arah hubungan beserta dasar teorinya.",
      "Hipotesis atau fokus analisis bila metodenya memerlukan.",
    ],
    allowStructuredLists: false,
  },
  tinjauan_pustaka: {
    kind: "tinjauan_pustaka",
    mindset:
      "Tinjauan pustaka menyusun teori dari sumber terverifikasi secara tematik, bukan ringkasan per sumber. Kutip hanya cite key pada blok referensi.",
    structure: [
      "Definisi konsep utama menurut beberapa ahli.",
      "Dimensi, indikator, atau klasifikasi yang dipakai penelitian.",
      "Posisi teori terhadap penelitian ini.",
    ],
    allowStructuredLists: true,
  },
  sintesis_teori: {
    kind: "sintesis_teori",
    mindset:
      "Sintesis teori membandingkan pandangan ahli lalu memilih dan memadukan yang paling relevan dengan konteks penelitian.",
    structure: [
      "Perbandingan pandangan antar ahli.",
      "Pandangan yang diadopsi beserta alasannya.",
      "Kerangka konseptual hasil sintesis.",
    ],
    allowStructuredLists: false,
  },
  penelitian_terdahulu: {
    kind: "penelitian_terdahulu",
    mindset:
      "Penelitian terdahulu dipaparkan untuk menunjukkan posisi dan kebaruan penelitian, bukan sekadar daftar judul.",
    structure: [
      "Penelitian relevan yang telah dilakukan (nama, tahun, fokus, temuan).",
      "Persamaan dan perbedaan dengan penelitian ini.",
      "Celah yang diisi penelitian ini.",
    ],
    allowStructuredLists: true,
  },
  metodologi: {
    kind: "metodologi",
    mindset:
      "Metodologi harus dapat direplikasi: jelaskan pendekatan, lokasi, populasi dan sampel, teknik pengumpulan data, serta teknik analisis.",
    structure: [
      "Jenis dan pendekatan penelitian.",
      "Lokasi dan waktu penelitian.",
      "Populasi, sampel, dan teknik pengambilan sampel.",
      "Teknik pengumpulan data dan instrumen.",
      "Teknik analisis data.",
    ],
    allowStructuredLists: true,
  },
  gambaran_umum: {
    kind: "gambaran_umum",
    mindset:
      "Gambaran umum wilayah memberi konteks fisik, sosial, dan ekonomi lokasi penelitian dengan data yang dapat diverifikasi.",
    structure: [
      "Kondisi geografis dan administratif.",
      "Kondisi sosial dan demografi.",
      "Kondisi ekonomi atau sektor terkait penelitian.",
    ],
    allowStructuredLists: true,
  },
  hasil_pembahasan: {
    kind: "hasil_pembahasan",
    mindset:
      "Hasil dan pembahasan menyajikan data terlebih dahulu, lalu menafsirkannya terhadap teori dan penelitian terdahulu. Jika data lapangan belum ada, gunakan penanda [PERLU DATA LAPANGAN: keterangan].",
    structure: [
      "Penyajian data atau temuan per sub-bab.",
      "Interpretasi temuan terhadap teori.",
      "Perbandingan dengan penelitian terdahulu.",
      "Implikasi temuan.",
    ],
    allowStructuredLists: true,
  },
  kesimpulan_saran: {
    kind: "kesimpulan_saran",
    mindset:
      "Kesimpulan menjawab rumusan masalah tanpa angka atau sitasi baru. Saran ditujukan pada pihak yang jelas dan dapat ditindaklanjuti.",
    structure: [
      "Kesimpulan yang sejajar dengan rumusan masalah.",
      "Saran bagi praktisi, institusi, atau peneliti berikutnya.",
    ],
    allowStructuredLists: true,
  },
};

const SECTION_MATCHERS: Array<{
  kind: Exclude<SectionKind, "umum">;
  tokens: string[];
}> = [
  { kind: "latar_belakang", tokens: ["latar belakang", "latar"] },
  { kind: "rumusan_masalah", tokens: ["rumusan masalah", "rumusan"] },
  { kind: "tujuan", tokens: ["tujuan penelitian", "tujuan"] },
  { kind: "sasaran", tokens: ["sasaran"] },
  { kind: "manfaat", tokens: ["manfaat"] },
  {
    kind: "ruang_lingkup",
    tokens: ["ruang lingkup", "batasan masalah", "batasan"],
  },
  {
    kind: "kerangka_berpikir",
    tokens: ["kerangka berpikir", "kerangka konseptual"],
  },
  { kind: "sintesis_teori", tokens: ["sintesis teori", "sintesis"] },
  {
    kind: "tinjauan_pustaka",
    tokens: [
      "tinjauan pustaka",
      "landasan teori",
      "kajian pustaka",
      "kajian teori",
    ],
  },
  {
    kind: "penelitian_terdahulu",
    tokens: ["penelitian terdahulu", "penelitian relevan", "riset terdahulu"],
  },
  { kind: "metodologi", tokens: ["metodologi", "metode penelitian", "metode"] },
  {
    kind: "gambaran_umum",
    tokens: ["gambaran umum", "gambaran wilayah", "lokasi penelitian"],
  },
  {
    kind: "hasil_pembahasan",
    tokens: ["hasil dan pembahasan", "hasil penelitian", "pembahasan"],
  },
  {
    kind: "kesimpulan_saran",
    tokens: ["kesimpulan dan saran", "kesimpulan", "saran", "penutup"],
  },
];

const DEFAULT_BY_CHAPTER: Record<number, Exclude<SectionKind, "umum">> = {
  1: "latar_belakang",
  2: "tinjauan_pustaka",
  3: "metodologi",
  4: "hasil_pembahasan",
  5: "kesimpulan_saran",
};

function normalizeTitle(title: string): string {
  return title
    .toLowerCase()
    .replace(/^[0-9ivx]+([.\-\s]+[0-9]+)*\s*/i, "")
    .replace(/[^a-z\s]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

export function getSectionBlueprint(
  subchapterTitle: string,
  chapterNumber = 1
): SectionBlueprint {
  const normalized = normalizeTitle(subchapterTitle);
  for (const matcher of SECTION_MATCHERS) {
    if (matcher.kind === "metodologi" && chapterNumber !== 3) continue;
    if (matcher.tokens.some((token) => normalized.includes(token))) {
      return SECTION_BLUEPRINTS[matcher.kind];
    }
  }
  const fallbackKind =
    DEFAULT_BY_CHAPTER[chapterNumber] ??
    (chapterNumber >= 5 ? "kesimpulan_saran" : "hasil_pembahasan");
  const fallback = SECTION_BLUEPRINTS[fallbackKind];
  return {
    kind: "umum",
    mindset: fallback.mindset,
    structure: fallback.structure,
    allowStructuredLists: false,
  };
}

export function formatSectionBlueprint(blueprint: SectionBlueprint): string {
  const listRule = blueprint.allowStructuredLists ? LIST_NOTE : PROSE_NOTE;
  return [
    "=== BLUEPRINT BAGIAN ===",
    `Jenis bagian: ${blueprint.kind}`,
    `Pola pikir: ${blueprint.mindset}`,
    `Struktur yang diikuti: ${blueprint.structure.join(" ")}`,
    listRule,
  ].join("\n");
}
