import {
  getBlueprintMethodGroup,
  isBlueprintEmpty,
  normalizeResearchBlueprint,
} from "./research-blueprint";

export interface BlueprintContractOptions {
  chapterNumber?: number;
  totalChapters?: number;
  isClosingChapter?: boolean;
  method?: string;
  action?: "write" | "revise" | "suggest";
}

const MAX_TOTAL = 3500;
const MAX_FIELD = 500;
const MAX_ITEM = 300;
const MAX_ITEMS = 10;

function clip(text: string, max: number): string {
  return text.length > max ? `${text.slice(0, max - 1)}…` : text;
}

function numbered(items: string[]): string {
  return items
    .slice(0, MAX_ITEMS)
    .map((item, i) => `${i + 1}. ${clip(item, MAX_ITEM)}`)
    .join("\n");
}

function chapterRule(
  chapterNumber?: number,
  totalChapters?: number,
  isClosingChapter?: boolean
): string {
  switch (chapterNumber) {
    case 1:
      return "ATURAN BAB I: Kunci rumusan masalah dan tujuan penelitian persis seperti acuan penelitian (jumlah, urutan, dan makna sama). Latar belakang harus bermuara pada rumusan masalah tersebut.";
    case 2:
      return "ATURAN BAB II: Bedah hanya variabel, teori, dan kerangka yang tercantum di acuan penelitian. Jangan menambah variabel atau teori inti baru di luar acuan tersebut.";
    case 3:
      return "ATURAN BAB III: Gunakan persis metode, objek/lokasi, sumber data, dan teknik analisis yang tercantum di acuan penelitian. Jangan mengganti desain penelitian.";
    default:
      if (
        isClosingChapter ||
        (totalChapters !== undefined &&
          totalChapters >= 5 &&
          chapterNumber === totalChapters) ||
        (chapterNumber === 5 && (!totalChapters || totalChapters <= 5))
      ) {
        return "ATURAN BAB PENUTUP: Simpulan menjawab setiap rumusan masalah sesuai nomor di acuan penelitian dan konsisten dengan ringkasan temuan; saran harus berpijak pada temuan tersebut.";
      }
      if (chapterNumber !== undefined && chapterNumber >= 4) {
        return "ATURAN BAB HASIL & PEMBAHASAN: Jawab setiap rumusan masalah dan hipotesis satu per satu sesuai nomor di acuan penelitian. Jangan mengarang temuan di luar data pengguna atau ringkasan temuan.";
      }
      return "ATURAN UMUM: Isi harus selaras dengan acuan penelitian ini dan tidak boleh bertentangan dengannya.";
  }
}

export function formatBlueprintContract(
  raw: unknown,
  opts: BlueprintContractOptions = {}
): string {
  if (!raw || typeof raw !== "object" || isBlueprintEmpty(raw)) return "";

  const bp = normalizeResearchBlueprint(raw, opts.method ?? "");
  const group = getBlueprintMethodGroup(bp.metodePenelitian || opts.method);
  const quant = group === "quantitative" || group === "mixed";
  const qual = group === "qualitative" || group === "mixed";

  const lines: string[] = [
    "=== ACUAN PENELITIAN (SUMBER KEBENARAN, JANGAN DIUBAH) ===",
    "Jangan pernah menyebut frasa internal seperti 'kontrak penelitian', 'acuan penelitian ini', atau 'research blueprint' di dalam naskah.",
  ];
  const field = (label: string, value: string) => {
    if (value) lines.push(`${label}: ${clip(value, MAX_FIELD)}`);
  };
  const list = (label: string, items: string[]) => {
    if (items.length > 0) lines.push(`${label}:\n${numbered(items)}`);
  };

  field("Topik", bp.topik);
  field("Latar belakang singkat", bp.latarBelakangSingkat);
  list("Rumusan masalah", bp.rumusanMasalah);
  list("Tujuan penelitian", bp.tujuanPenelitian);
  field("Objek/lokasi", bp.objekLokasi);
  field("Metode", bp.metodePenelitian);
  field("Sumber data", bp.sumberData);
  field("Teknik analisis", bp.teknikAnalisis);
  list("Kerangka teori", bp.kerangkaTeori);
  list("Batasan klaim (jangan melampaui batas ini)", bp.batasanKlaim ?? []);

  const priorSummaries = Object.entries(bp.ringkasanBab ?? {})
    .filter(([ch, text]) => {
      const n = Number(ch);
      return (
        Number.isFinite(n) &&
        text.trim().length > 0 &&
        (opts.chapterNumber === undefined || n < opts.chapterNumber)
      );
    })
    .sort(([a], [b]) => Number(a) - Number(b));
  if (priorSummaries.length > 0) {
    lines.push(
      `Benang merah bab sebelumnya:\n${priorSummaries
        .map(([ch, text]) => `- Bab ${ch}: ${clip(text, MAX_ITEM)}`)
        .join("\n")}`
    );
  }

  if (quant) {
    field("Variabel independen (X)", bp.variabel.independen);
    field("Variabel dependen (Y)", bp.variabel.dependen);
    field("Variabel intervening/moderasi", bp.variabel.intervening);
    list("Hipotesis", bp.hipotesis);
  }
  if (qual) {
    field("Fokus penelitian", bp.fokusPenelitian);
    field("Informan", bp.informan);
  }
  if (group === "rnd") {
    field("Produk target", bp.produkTarget);
    field("Model pengembangan", bp.modelPengembangan);
  }
  list("Ringkasan temuan", bp.ringkasanTemuan);

  const rules: string[] = [
    chapterRule(opts.chapterNumber, opts.totalChapters, opts.isClosingChapter),
  ];
  if (opts.action === "revise") {
    rules.push(
      "Revisi tidak boleh mengubah variabel, metode, lokasi, rumusan masalah, atau hipotesis yang tercantum di kontrak."
    );
  }
  if (opts.action === "suggest") {
    rules.push(
      "Usulan judul sub-bab harus relevan dengan variabel/fokus/produk dan teknik analisis di kontrak."
    );
  }

  // Batasi isi kontrak, tetapi aturan bab/aksi selalu utuh di akhir.
  return `${clip(lines.join("\n"), MAX_TOTAL)}\n${rules.join("\n")}`;
}
