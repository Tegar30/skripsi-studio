import type { MethodProfile } from "./methods";

export type RuleSeverity = "locked" | "required" | "soft";

export interface ChapterRule {
  id: string;
  chapterNumber: number;
  subchapterMatch: string[];
  instruction: string;
  severity: RuleSeverity;
  requiresData?: boolean;
}

export interface ChapterRulesInput {
  chapterNumber: number;
  subchapterTitle: string;
  method: MethodProfile;
  hasData: boolean;
}

const BAB_1_RULES: ChapterRule[] = [
  {
    id: "bab1-latar-belakang",
    chapterNumber: 1,
    subchapterMatch: ["latar belakang"],
    instruction:
      "Latar Belakang wajib mengikuti piramida terbalik: konteks makro atau teori, fenomena dan data lapangan, celah riset terdahulu, lalu urgensi penelitian. Sumber jurnal wajib mematuhi batas tahun minimum.",
    severity: "required",
  },
  {
    id: "bab1-rumusan",
    chapterNumber: 1,
    subchapterMatch: ["identifikasi", "batasan", "rumusan"],
    instruction:
      "Identifikasi, Batasan, dan Rumusan Masalah wajib memakai kalimat tanya operasional yang selaras dengan metode penelitian. Rumusan harus dapat dijawab oleh desain penelitian.",
    severity: "required",
  },
  {
    id: "bab1-tujuan-manfaat",
    chapterNumber: 1,
    subchapterMatch: ["tujuan", "manfaat"],
    instruction:
      "Tujuan dan Manfaat wajib koheren satu banding satu dengan rumusan masalah. Pisahkan manfaat teoritis dan praktis secara eksplisit.",
    severity: "required",
  },
  {
    id: "bab1-sistematika",
    chapterNumber: 1,
    subchapterMatch: ["sistematika"],
    instruction:
      "Sistematika Penulisan wajib mengikuti urutan bab dan sub-bab yang benar-benar dipakai proyek, tanpa menambah bab fiktif.",
    severity: "required",
  },
];

const BAB_2_RULES: ChapterRule[] = [
  {
    id: "bab2-landasan-teori",
    chapterNumber: 2,
    subchapterMatch: ["landasan", "tinjauan teori", "kajian teori"],
    instruction:
      "Landasan Teori wajib menyajikan sintesis kritis antar sumber, bukan definisi terpisah per paragraf. Tunjukkan persamaan, perbedaan, dan posisi teori dalam penelitian.",
    severity: "required",
  },
  {
    id: "bab2-penelitian-terdahulu",
    chapterNumber: 2,
    subchapterMatch: ["terdahulu", "studi relevan", "penelitian relevan"],
    instruction:
      "Penelitian Terdahulu wajib memuat penulis, tahun, metode, hasil utama, dan perbedaan atau celah dengan penelitian ini. Jangan menulis daftar ringkasan tanpa sintesis.",
    severity: "required",
  },
  {
    id: "bab2-kerangka",
    chapterNumber: 2,
    subchapterMatch: ["kerangka", "hipotesis"],
    instruction:
      "Kerangka Pemikiran wajib menghubungkan variabel atau konsep secara logis. Hipotesis hanya boleh disajikan jika profil metode mendukung pengujian hipotesis.",
    severity: "required",
  },
];

function bab4Rules(hasData: boolean): ChapterRule[] {
  if (!hasData) {
    return [
      {
        id: "bab4-data-gate",
        chapterNumber: 4,
        subchapterMatch: [],
        instruction:
          "Bab IV sedang tanpa data lapangan. Dilarang mengarang angka statistik, kutipan wawancara, tabel temuan, atau grafik. Susun kerangka penyajian data dengan penanda eksplisit [PERLU DATA LAPANGAN: keterangan data yang dibutuhkan].",
        severity: "locked",
        requiresData: true,
      },
    ];
  }
  return [
    {
      id: "bab4-penyajian",
      chapterNumber: 4,
      subchapterMatch: ["hasil", "penyajian", "gambaran"],
      instruction:
        "Sajikan data lapangan yang tersedia secara berurutan, sebutkan sumber data, dan hindari klaim yang tidak didukung data awal. Tabel dan angka wajib berasal dari data yang diberikan.",
      severity: "required",
    },
    {
      id: "bab4-pembahasan",
      chapterNumber: 4,
      subchapterMatch: ["pembahasan"],
      instruction:
        "Pembahasan wajib mengaitkan temuan dengan rumusan masalah, teori pada Bab II, dan penelitian terdahulu. Jangan mengulang tabel tanpa interpretasi.",
      severity: "required",
    },
  ];
}

function bab5Rules(hasData: boolean): ChapterRule[] {
  const dataNote = hasData
    ? "Gunakan temuan lapangan dan konteks Bab IV yang tersedia sebagai dasar."
    : "Sintesis kesimpulan langsung dari Research Blueprint, rumusan masalah, tujuan penelitian, serta konteks bab sebelumnya secara utuh tanpa menyelipkan penanda [PERLU DATA LAPANGAN: ...] atau [MASUKKAN DATA ...].";
  return [
    {
      id: "bab5-kesimpulan",
      chapterNumber: 5,
      subchapterMatch: ["kesimpulan"],
      instruction: `Kesimpulan wajib menjawab rumusan masalah secara ringkas tanpa mengulang angka mentah berlebihan. ${dataNote}`,
      severity: "required",
    },
    {
      id: "bab5-saran",
      chapterNumber: 5,
      subchapterMatch: ["saran"],
      instruction: `Saran wajib aplikatif, realistis, dan terhubung dengan tujuan serta objek penelitian. ${dataNote}`,
      severity: "required",
    },
  ];
}

function chapterThreeRule(method: MethodProfile): ChapterRule {
  return {
    id: "bab3-metode",
    chapterNumber: 3,
    subchapterMatch: [],
    instruction:
      `Bab III wajib mengikuti profil metode ${method.label} secara ketat. ` +
      `Struktur wajib: ${method.chapter3Structure.join(", ")}. ` +
      `Data: ${method.dataTypes.join(", ")}. Instrumen: ${method.instruments.join(", ")}. ` +
      `Analisis: ${method.analysisTechniques.join(", ")}. ` +
      `Istilah wajib: ${method.requiredTerms.join(", ")}. ` +
      `Istilah dilarang: ${method.forbiddenTerms.join(", ")}.`,
    severity: "required",
  };
}

function getChapterRulesForMethod(
  chapterNumber: number,
  method: MethodProfile,
  hasData: boolean
): ChapterRule[] {
  if (chapterNumber === 1) return BAB_1_RULES;
  if (chapterNumber === 2) {
    const rules = [...BAB_2_RULES];
    if (!method.supportsHypothesis) {
      rules.push({
        id: "bab2-hipotesis-terlarang",
        chapterNumber: 2,
        subchapterMatch: ["hipotesis"],
        instruction:
          "Profil metode ini tidak mendukung pengujian hipotesis. Jangan menyusun hipotesis statistik. Jelaskan fokus penelitian, pertanyaan penelitian, atau proposisi konseptual sebagai gantinya.",
        severity: "required",
      });
    }
    return rules;
  }
  if (chapterNumber === 3) return [chapterThreeRule(method)];
  if (chapterNumber === 4) return bab4Rules(hasData);
  if (chapterNumber === 5) return bab5Rules(hasData);
  return [];
}

export function getChapterRules(input: ChapterRulesInput): ChapterRule[] {
  const title = input.subchapterTitle.toLowerCase();
  return getChapterRulesForMethod(
    input.chapterNumber,
    input.method,
    input.hasData
  ).filter((rule) => {
    if (rule.subchapterMatch.length === 0) return true;
    return rule.subchapterMatch.some((keyword) => title.includes(keyword));
  });
}
