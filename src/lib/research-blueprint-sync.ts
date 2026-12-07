import {
  normalizeResearchBlueprint,
  type ResearchBlueprint,
} from "./research-blueprint";

export type BlueprintSyncKey =
  | "topik"
  | "latarBelakangSingkat"
  | "rumusanMasalah"
  | "tujuanPenelitian"
  | "objekLokasi"
  | "metodePenelitian"
  | "sumberData"
  | "teknikAnalisis"
  | "kerangkaTeori"
  | "variabel.independen"
  | "variabel.dependen"
  | "variabel.intervening"
  | "hipotesis"
  | "fokusPenelitian"
  | "informan"
  | "produkTarget"
  | "modelPengembangan"
  | "ringkasanTemuan";

export interface BlueprintFieldDiff {
  key: BlueprintSyncKey;
  label: string;
  before: string;
  after: string;
}

const FIELD_DEFS: Array<{
  key: BlueprintSyncKey;
  label: string;
  read: (bp: ResearchBlueprint) => string;
  isNonEmptyProposed: (bp: ResearchBlueprint, raw: Record<string, unknown>) => boolean;
}> = [
  {
    key: "topik",
    label: "Topik",
    read: (bp) => bp.topik,
    isNonEmptyProposed: (bp, raw) => "topik" in raw && bp.topik.length > 0,
  },
  {
    key: "latarBelakangSingkat",
    label: "Latar Belakang Singkat",
    read: (bp) => bp.latarBelakangSingkat,
    isNonEmptyProposed: (bp, raw) => "latarBelakangSingkat" in raw && bp.latarBelakangSingkat.length > 0,
  },
  {
    key: "rumusanMasalah",
    label: "Rumusan Masalah",
    read: (bp) => bp.rumusanMasalah.join("\n"),
    isNonEmptyProposed: (bp, raw) => "rumusanMasalah" in raw && bp.rumusanMasalah.length > 0,
  },
  {
    key: "tujuanPenelitian",
    label: "Tujuan Penelitian",
    read: (bp) => bp.tujuanPenelitian.join("\n"),
    isNonEmptyProposed: (bp, raw) => "tujuanPenelitian" in raw && bp.tujuanPenelitian.length > 0,
  },
  {
    key: "objekLokasi",
    label: "Objek & Lokasi",
    read: (bp) => bp.objekLokasi,
    isNonEmptyProposed: (bp, raw) => "objekLokasi" in raw && bp.objekLokasi.length > 0,
  },
  {
    key: "metodePenelitian",
    label: "Metode Penelitian",
    read: (bp) => bp.metodePenelitian,
    isNonEmptyProposed: (bp, raw) => "metodePenelitian" in raw && bp.metodePenelitian.length > 0,
  },
  {
    key: "sumberData",
    label: "Sumber Data",
    read: (bp) => bp.sumberData,
    isNonEmptyProposed: (bp, raw) => "sumberData" in raw && bp.sumberData.length > 0,
  },
  {
    key: "teknikAnalisis",
    label: "Teknik Analisis",
    read: (bp) => bp.teknikAnalisis,
    isNonEmptyProposed: (bp, raw) => "teknikAnalisis" in raw && bp.teknikAnalisis.length > 0,
  },
  {
    key: "kerangkaTeori",
    label: "Kerangka Teori",
    read: (bp) => bp.kerangkaTeori.join("\n"),
    isNonEmptyProposed: (bp, raw) => "kerangkaTeori" in raw && bp.kerangkaTeori.length > 0,
  },
  {
    key: "variabel.independen",
    label: "Variabel Independen (X)",
    read: (bp) => bp.variabel.independen,
    isNonEmptyProposed: (bp, raw) =>
      typeof raw.variabel === "object" && raw.variabel !== null && bp.variabel.independen.length > 0,
  },
  {
    key: "variabel.dependen",
    label: "Variabel Dependen (Y)",
    read: (bp) => bp.variabel.dependen,
    isNonEmptyProposed: (bp, raw) =>
      typeof raw.variabel === "object" && raw.variabel !== null && bp.variabel.dependen.length > 0,
  },
  {
    key: "variabel.intervening",
    label: "Variabel Intervening/Moderasi",
    read: (bp) => bp.variabel.intervening,
    isNonEmptyProposed: (bp, raw) =>
      typeof raw.variabel === "object" && raw.variabel !== null && bp.variabel.intervening.length > 0,
  },
  {
    key: "hipotesis",
    label: "Hipotesis",
    read: (bp) => bp.hipotesis.join("\n"),
    isNonEmptyProposed: (bp, raw) => "hipotesis" in raw && bp.hipotesis.length > 0,
  },
  {
    key: "fokusPenelitian",
    label: "Fokus Penelitian",
    read: (bp) => bp.fokusPenelitian,
    isNonEmptyProposed: (bp, raw) => "fokusPenelitian" in raw && bp.fokusPenelitian.length > 0,
  },
  {
    key: "informan",
    label: "Informan",
    read: (bp) => bp.informan,
    isNonEmptyProposed: (bp, raw) => "informan" in raw && bp.informan.length > 0,
  },
  {
    key: "produkTarget",
    label: "Produk Target",
    read: (bp) => bp.produkTarget,
    isNonEmptyProposed: (bp, raw) => "produkTarget" in raw && bp.produkTarget.length > 0,
  },
  {
    key: "modelPengembangan",
    label: "Model Pengembangan",
    read: (bp) => bp.modelPengembangan,
    isNonEmptyProposed: (bp, raw) => "modelPengembangan" in raw && bp.modelPengembangan.length > 0,
  },
  {
    key: "ringkasanTemuan",
    label: "Ringkasan Temuan (Bab 4–5)",
    read: (bp) => bp.ringkasanTemuan.join("\n"),
    isNonEmptyProposed: (bp, raw) => "ringkasanTemuan" in raw && bp.ringkasanTemuan.length > 0,
  },
];

export function computeBlueprintDiff(
  current: ResearchBlueprint,
  proposedRaw: Record<string, unknown>,
  fallbackMethod = ""
): BlueprintFieldDiff[] {
  if (!proposedRaw || typeof proposedRaw !== "object") return [];
  const proposedBp = normalizeResearchBlueprint(proposedRaw, fallbackMethod || current.metodePenelitian);
  const diffs: BlueprintFieldDiff[] = [];

  for (const def of FIELD_DEFS) {
    if (!def.isNonEmptyProposed(proposedBp, proposedRaw)) continue;
    const before = def.read(current);
    const after = def.read(proposedBp);
    if (before !== after) {
      diffs.push({
        key: def.key,
        label: def.label,
        before: before || "(Kosong)",
        after,
      });
    }
  }

  return diffs;
}

export function applyApprovedBlueprintSync(
  current: ResearchBlueprint,
  proposedRaw: Record<string, unknown>,
  approvedKeys: BlueprintSyncKey[],
  fallbackMethod = ""
): ResearchBlueprint {
  const proposedBp = normalizeResearchBlueprint(proposedRaw, fallbackMethod || current.metodePenelitian);
  const allowed = new Set<BlueprintSyncKey>(approvedKeys);

  return {
    ...current,
    topik: allowed.has("topik") ? proposedBp.topik : current.topik,
    latarBelakangSingkat: allowed.has("latarBelakangSingkat")
      ? proposedBp.latarBelakangSingkat
      : current.latarBelakangSingkat,
    rumusanMasalah: allowed.has("rumusanMasalah")
      ? proposedBp.rumusanMasalah
      : current.rumusanMasalah,
    tujuanPenelitian: allowed.has("tujuanPenelitian")
      ? proposedBp.tujuanPenelitian
      : current.tujuanPenelitian,
    objekLokasi: allowed.has("objekLokasi") ? proposedBp.objekLokasi : current.objekLokasi,
    metodePenelitian: allowed.has("metodePenelitian")
      ? proposedBp.metodePenelitian
      : current.metodePenelitian,
    sumberData: allowed.has("sumberData") ? proposedBp.sumberData : current.sumberData,
    teknikAnalisis: allowed.has("teknikAnalisis")
      ? proposedBp.teknikAnalisis
      : current.teknikAnalisis,
    kerangkaTeori: allowed.has("kerangkaTeori")
      ? proposedBp.kerangkaTeori
      : current.kerangkaTeori,
    variabel: {
      independen: allowed.has("variabel.independen")
        ? proposedBp.variabel.independen
        : current.variabel.independen,
      dependen: allowed.has("variabel.dependen")
        ? proposedBp.variabel.dependen
        : current.variabel.dependen,
      intervening: allowed.has("variabel.intervening")
        ? proposedBp.variabel.intervening
        : current.variabel.intervening,
    },
    hipotesis: allowed.has("hipotesis") ? proposedBp.hipotesis : current.hipotesis,
    fokusPenelitian: allowed.has("fokusPenelitian")
      ? proposedBp.fokusPenelitian
      : current.fokusPenelitian,
    informan: allowed.has("informan") ? proposedBp.informan : current.informan,
    produkTarget: allowed.has("produkTarget") ? proposedBp.produkTarget : current.produkTarget,
    modelPengembangan: allowed.has("modelPengembangan")
      ? proposedBp.modelPengembangan
      : current.modelPengembangan,
    ringkasanTemuan: allowed.has("ringkasanTemuan")
      ? proposedBp.ringkasanTemuan
      : current.ringkasanTemuan,
  };
}
