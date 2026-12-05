export type MethodId =
  | "kuantitatif_survei"
  | "kuantitatif_eksperimen"
  | "kuantitatif_data_sekunder"
  | "kualitatif_deskriptif"
  | "studi_kasus"
  | "mixed_methods"
  | "rd"
  | "ptk"
  | "studi_pustaka"
  | "hukum_normatif"
  | "hukum_empiris"
  | "eksperimen_rekayasa";

export interface MethodProfile {
  id: MethodId;
  label: string;
  aiGuidance: string;
  dataTypes: string[];
  instruments: string[];
  analysisTechniques: string[];
  requiredTerms: string[];
  forbiddenTerms: string[];
  chapter3Structure: string[];
  supportsHypothesis: boolean;
}

const QUALITATIVE_FORBIDDEN = ["hipotesis", "populasi", "sampel acak", "uji statistik"];

export const METHOD_PROFILES: Record<MethodId, MethodProfile> = {
  kuantitatif_survei: {
    id: "kuantitatif_survei",
    label: "Kuantitatif Survei",
    aiGuidance: "Gunakan desain survei, jelaskan populasi dan sampel, serta uji instrumen sebelum analisis statistik.",
    dataTypes: ["data primer kuantitatif", "kuesioner", "dokumentasi pendukung"],
    instruments: ["angket atau kuesioner", "skala Likert", "lembar dokumentasi"],
    analysisTechniques: ["statistik deskriptif", "uji validitas", "uji reliabilitas", "uji asumsi klasik", "regresi berganda", "SEM-PLS"],
    requiredTerms: ["populasi", "sampel", "hipotesis", "uji validitas", "uji reliabilitas"],
    forbiddenTerms: ["informan utama", "wawancara mendalam sebagai data utama"],
    chapter3Structure: ["Desain Penelitian", "Lokasi dan Waktu", "Populasi dan Sampel", "Instrumen Penelitian", "Uji Validitas dan Reliabilitas", "Teknik Analisis Data"],
    supportsHypothesis: true,
  },
  kuantitatif_eksperimen: {
    id: "kuantitatif_eksperimen",
    label: "Kuantitatif Eksperimen",
    aiGuidance: "Jelaskan perlakuan, kelompok kontrol, pengukuran sebelum dan sesudah, serta kendali variabel pengganggu.",
    dataTypes: ["data primer hasil eksperimen", "pretest dan posttest"],
    instruments: ["prosedur perlakuan", "lembar observasi", "tes atau alat ukur"],
    analysisTechniques: ["uji-t", "ANOVA", "ANCOVA", "effect size"],
    requiredTerms: ["perlakuan", "kelompok kontrol", "pretest", "posttest", "hipotesis"],
    forbiddenTerms: ["informan", "data sekunder sebagai sumber utama"],
    chapter3Structure: ["Desain Eksperimen", "Lokasi dan Waktu", "Subjek Penelitian", "Perlakuan Penelitian", "Instrumen Penelitian", "Teknik Analisis Data"],
    supportsHypothesis: true,
  },
  kuantitatif_data_sekunder: {
    id: "kuantitatif_data_sekunder",
    label: "Kuantitatif Data Sekunder",
    aiGuidance: "Jelaskan sumber dataset, periode, definisi variabel, dan prosedur pengolahan data sekunder.",
    dataTypes: ["data sekunder", "dataset instansi", "laporan statistik"],
    instruments: ["lembar dokumentasi data", "kode pengolahan dataset"],
    analysisTechniques: ["statistik deskriptif", "regresi", "analisis time series", "analisis panel"],
    requiredTerms: ["data sekunder", "periode data", "definisi operasional", "hipotesis"],
    forbiddenTerms: ["kuesioner primer", "wawancara sebagai sumber utama"],
    chapter3Structure: ["Desain Penelitian", "Sumber dan Jenis Data", "Periode dan Cakupan Data", "Definisi Operasional Variabel", "Teknik Pengolahan Data", "Teknik Analisis Data"],
    supportsHypothesis: true,
  },
  kualitatif_deskriptif: {
    id: "kualitatif_deskriptif",
    label: "Kualitatif Deskriptif",
    aiGuidance: "Gunakan informan, wawancara, observasi, dan analisis tematik. Jangan memakai bahasa pengujian statistik.",
    dataTypes: ["data primer kualitatif", "wawancara", "observasi", "dokumen"],
    instruments: ["pedoman wawancara", "pedoman observasi", "lembar dokumentasi"],
    analysisTechniques: ["reduksi data", "penyajian data", "penarikan kesimpulan", "analisis Miles-Huberman", "triangulasi"],
    requiredTerms: ["informan", "wawancara", "observasi", "keabsahan data", "triangulasi"],
    forbiddenTerms: QUALITATIVE_FORBIDDEN,
    chapter3Structure: ["Desain Penelitian", "Lokasi dan Waktu", "Informan Penelitian", "Teknik Pengumpulan Data", "Instrumen Penelitian", "Keabsahan Data", "Teknik Analisis Data"],
    supportsHypothesis: false,
  },
  studi_kasus: {
    id: "studi_kasus",
    label: "Studi Kasus",
    aiGuidance: "Batasi kasus secara jelas, gunakan multi-sumber bukti, dan analisis pola dalam kasus serta lintas kasus.",
    dataTypes: ["data kasus", "wawancara", "observasi", "dokumen organisasi"],
    instruments: ["pedoman wawancara", "catatan lapangan", "analisis dokumen"],
    analysisTechniques: ["within-case analysis", "cross-case analysis", "pattern matching", "triangulasi"],
    requiredTerms: ["kasus", "informan", "bukti", "triangulasi"],
    forbiddenTerms: QUALITATIVE_FORBIDDEN,
    chapter3Structure: ["Desain Studi Kasus", "Batasan Kasus", "Lokasi dan Waktu", "Informan dan Sumber Bukti", "Teknik Pengumpulan Data", "Keabsahan Data", "Teknik Analisis Data"],
    supportsHypothesis: false,
  },
  mixed_methods: {
    id: "mixed_methods",
    label: "Mixed Methods",
    aiGuidance: "Jelaskan desain campuran, urutan kuantitatif dan kualitatif, serta prosedur integrasi temuan.",
    dataTypes: ["data kuantitatif", "data kualitatif"],
    instruments: ["kuesioner", "pedoman wawancara", "lembar observasi"],
    analysisTechniques: ["statistik deskriptif", "analisis tematik", "integrasi kuantitatif-kualitatif"],
    requiredTerms: ["desain mixed methods", "integrasi data", "informan", "sampel"],
    forbiddenTerms: ["hanya statistik deskriptif", "tanpa integrasi"],
    chapter3Structure: ["Desain Mixed Methods", "Lokasi dan Waktu", "Populasi, Sampel, dan Informan", "Instrumen Penelitian", "Teknik Pengumpulan Data", "Teknik Analisis Data", "Prosedur Integrasi"],
    supportsHypothesis: true,
  },
  rd: {
    id: "rd",
    label: "Research and Development",
    aiGuidance: "Gunakan tahapan pengembangan, validasi ahli, uji coba, dan revisi produk secara berurutan.",
    dataTypes: ["data validasi ahli", "data uji coba", "respons pengguna"],
    instruments: ["lembar validasi ahli", "angket respons pengguna", "tes hasil belajar"],
    analysisTechniques: ["validitas", "praktikalitas", "efektivitas", "ADDIE", "4D", "Borg and Gall"],
    requiredTerms: ["produk", "validasi ahli", "uji coba", "revisi"],
    forbiddenTerms: ["tanpa uji coba produk"],
    chapter3Structure: ["Desain Pengembangan", "Prosedur Pengembangan", "Lokasi dan Waktu", "Subjek Uji Coba", "Instrumen Penelitian", "Teknik Analisis Data"],
    supportsHypothesis: true,
  },
  ptk: {
    id: "ptk",
    label: "Penelitian Tindakan Kelas",
    aiGuidance: "Gunakan siklus perencanaan, tindakan, observasi, dan refleksi. Jelaskan indikator keberhasilan setiap siklus.",
    dataTypes: ["observasi kelas", "hasil tes", "catatan refleksi"],
    instruments: ["lembar observasi", "catatan lapangan", "tes siswa"],
    analysisTechniques: ["analisis siklus", "perbandingan hasil antar siklus", "refleksi"],
    requiredTerms: ["siklus", "tindakan", "observasi", "refleksi"],
    forbiddenTerms: ["populasi", "sampel acak", "hipotesis statistik"],
    chapter3Structure: ["Desain PTK", "Lokasi dan Waktu", "Subjek Penelitian", "Prosedur Siklus", "Instrumen Penelitian", "Teknik Analisis Data"],
    supportsHypothesis: false,
  },
  studi_pustaka: {
    id: "studi_pustaka",
    label: "Studi Pustaka",
    aiGuidance: "Gunakan sumber pustaka sebagai data utama, jelaskan kriteria pemilihan sumber, dan sintesis secara kritis.",
    dataTypes: ["sumber pustaka", "artikel jurnal", "buku", "dokumen resmi"],
    instruments: ["matriks literatur", "lembar dokumentasi"],
    analysisTechniques: ["analisis isi", "sintesis kritis", "PRISMA"],
    requiredTerms: ["sumber pustaka", "kriteria inklusi", "sintesis"],
    forbiddenTerms: ["kuesioner", "wawancara lapangan"],
    chapter3Structure: ["Desain Penelitian", "Sumber Data", "Kriteria Pemilihan Sumber", "Teknik Pengumpulan Data", "Teknik Analisis Data"],
    supportsHypothesis: false,
  },
  hukum_normatif: {
    id: "hukum_normatif",
    label: "Hukum Normatif",
    aiGuidance: "Gunakan bahan hukum primer dan sekunder, pendekatan perundang-undangan dan kasus, serta penalaran preskriptif.",
    dataTypes: ["bahan hukum primer", "bahan hukum sekunder"],
    instruments: ["studi dokumen hukum", "inventarisasi peraturan"],
    analysisTechniques: ["statute approach", "case approach", "penalaran hukum preskriptif"],
    requiredTerms: ["bahan hukum", "peraturan", "asas hukum", "penafsiran"],
    forbiddenTerms: ["kuesioner", "uji statistik"],
    chapter3Structure: ["Jenis Penelitian Hukum", "Pendekatan Penelitian", "Sumber Bahan Hukum", "Teknik Pengumpulan Bahan Hukum", "Teknik Analisis Bahan Hukum"],
    supportsHypothesis: false,
  },
  hukum_empiris: {
    id: "hukum_empiris",
    label: "Hukum Empiris",
    aiGuidance: "Gabungkan bahan hukum dengan data lapangan untuk menilai efektivitas atau implementasi aturan.",
    dataTypes: ["bahan hukum", "data lapangan", "wawancara", "kuesioner"],
    instruments: ["pedoman wawancara", "kuesioner", "studi dokumen hukum"],
    analysisTechniques: ["deskriptif kualitatif", "deskriptif kuantitatif", "analisis efektivitas hukum"],
    requiredTerms: ["bahan hukum", "data lapangan", "implementasi", "efektivitas"],
    forbiddenTerms: ["tanpa bahan hukum primer"],
    chapter3Structure: ["Jenis Penelitian", "Pendekatan Penelitian", "Lokasi dan Waktu", "Sumber Data", "Teknik Pengumpulan Data", "Teknik Analisis Data"],
    supportsHypothesis: true,
  },
  eksperimen_rekayasa: {
    id: "eksperimen_rekayasa",
    label: "Eksperimen Rekayasa",
    aiGuidance: "Jelaskan skenario pengujian, metrik kinerja, lingkungan eksperimen, dan perbandingan hasil.",
    dataTypes: ["data pengukuran", "data benchmark", "log pengujian"],
    instruments: ["skenario uji", "alat ukur atau sensor", "dataset benchmark"],
    analysisTechniques: ["komparatif kuantitatif", "akurasi", "RMSE", "waktu proses", "uji signifikansi"],
    requiredTerms: ["skenario uji", "metrik", "benchmark", "pengukuran"],
    forbiddenTerms: ["informan sebagai sumber utama"],
    chapter3Structure: ["Desain Eksperimen", "Lingkungan Pengujian", "Perangkat dan Bahan", "Skenario Pengujian", "Metrik Evaluasi", "Teknik Analisis Data"],
    supportsHypothesis: true,
  },
};

const NORMALIZATION: Record<string, MethodId> = {
  kuantitatif: "kuantitatif_survei",
  kuantitatif_survei: "kuantitatif_survei",
  survei: "kuantitatif_survei",
  kuantitatif_eksperimen: "kuantitatif_eksperimen",
  eksperimen: "kuantitatif_eksperimen",
  kuantitatif_data_sekunder: "kuantitatif_data_sekunder",
  kualitatif: "kualitatif_deskriptif",
  kualitatif_deskriptif: "kualitatif_deskriptif",
  studi_kasus: "studi_kasus",
  mixed_method: "mixed_methods",
  mixed_methods: "mixed_methods",
  r_d: "rd",
  rnd: "rd",
  r_and_d: "rd",
  rd: "rd",
  research_and_development: "rd",
  ptk: "ptk",
  studi_pustaka: "studi_pustaka",
  hukum_normatif: "hukum_normatif",
  hukum_empiris: "hukum_empiris",
  eksperimen_rekayasa: "eksperimen_rekayasa",
  eksperimen_rekayasa_teknik: "eksperimen_rekayasa",
};

export function normalizeMethodId(raw: string | null | undefined): MethodId {
  const key = (raw || "")
    .toLowerCase()
    .replace(/&/g, "and")
    .replace(/[^a-z0-9]+/g, "_")
    .replace(/^_+|_+$/g, "");
  return NORMALIZATION[key] ?? (key in METHOD_PROFILES ? (key as MethodId) : "kuantitatif_survei");
}

export function getMethodProfile(raw: string | null | undefined): MethodProfile {
  return METHOD_PROFILES[normalizeMethodId(raw)];
}