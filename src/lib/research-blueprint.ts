/**
 * Domain model and helpers for Research Blueprint (Source of Truth lintas bab).
 */

export type BlueprintMethodGroup =
  | "quantitative"
  | "qualitative"
  | "mixed"
  | "rnd"
  | "literature";

export interface ResearchBlueprintVariables {
  independen: string;
  dependen: string;
  intervening: string;
}

export interface ResearchBlueprint {
  version: number;
  topik: string;
  latarBelakangSingkat: string;
  rumusanMasalah: string[];
  tujuanPenelitian: string[];
  objekLokasi: string;
  metodePenelitian: string;
  sumberData: string;
  teknikAnalisis: string;
  kerangkaTeori: string[];
  variabel: ResearchBlueprintVariables;
  hipotesis: string[];
  fokusPenelitian: string;
  informan: string;
  produkTarget: string;
  modelPengembangan: string;
  ringkasanTemuan: string[];
}

export interface BlueprintStatusResult {
  status: "lengkap" | "belum_diisi";
  filledCount: number;
  totalRequired: number;
  missingFields: string[];
}

function asString(value: unknown): string {
  return typeof value === "string" ? value.trim() : "";
}

function asStringArray(value: unknown): string[] {
  if (Array.isArray(value)) {
    return value
      .map((item) => (typeof item === "string" ? item.trim() : ""))
      .filter((item) => item.length > 0);
  }
  if (typeof value === "string") {
    return value
      .split(/\r?\n/)
      .map((item) => item.trim())
      .filter((item) => item.length > 0);
  }
  return [];
}

/**
 * Maps a project's method label to an adaptive Research Blueprint group.
 */
export function getBlueprintMethodGroup(method?: string | null): BlueprintMethodGroup {
  const m = (method || "").toLowerCase();
  if (!m) return "literature";
  if (m.includes("mixed") || m.includes("campuran")) return "mixed";
  if (m.includes("r&d") || m.includes("research and development") || m.includes("pengembangan")) {
    return "rnd";
  }
  if (m.includes("kualitatif") || m.includes("studi kasus") || m.includes("fenomenologi")) {
    return "qualitative";
  }
  if (m.includes("kuantitatif") || m.includes("eksperimen") || m.includes("survei")) {
    return "quantitative";
  }
  return "literature";
}

/**
 * Normalizes untyped/partial/legacy blueprint objects into a complete ResearchBlueprint.
 */
export function normalizeResearchBlueprint(
  raw: unknown,
  fallbackMethod = ""
): ResearchBlueprint {
  const obj = raw && typeof raw === "object" && !Array.isArray(raw)
    ? (raw as Record<string, unknown>)
    : {};

  const rawVar = obj.variabel && typeof obj.variabel === "object" && !Array.isArray(obj.variabel)
    ? (obj.variabel as Record<string, unknown>)
    : {};

  const independen = asString(rawVar.independen) || asString(obj.varX);
  const dependen = asString(rawVar.dependen) || asString(obj.varY);
  const intervening = asString(rawVar.intervening);

  const metodePenelitian = asString(obj.metodePenelitian) || asString(fallbackMethod);

  return {
    version: typeof obj.version === "number" && Number.isFinite(obj.version) ? obj.version : 1,
    topik: asString(obj.topik),
    latarBelakangSingkat: asString(obj.latarBelakangSingkat),
    rumusanMasalah: asStringArray(obj.rumusanMasalah),
    tujuanPenelitian: asStringArray(obj.tujuanPenelitian),
    objekLokasi: asString(obj.objekLokasi),
    metodePenelitian,
    sumberData: asString(obj.sumberData),
    teknikAnalisis: asString(obj.teknikAnalisis),
    kerangkaTeori: asStringArray(obj.kerangkaTeori),
    variabel: {
      independen,
      dependen,
      intervening,
    },
    hipotesis: asStringArray(obj.hipotesis),
    fokusPenelitian: asString(obj.fokusPenelitian),
    informan: asString(obj.informan),
    produkTarget: asString(obj.produkTarget),
    modelPengembangan: asString(obj.modelPengembangan),
    ringkasanTemuan: asStringArray(obj.ringkasanTemuan),
  };
}

/**
 * Checks whether all substantive fields of a Research Blueprint are empty.
 */
export function isBlueprintEmpty(raw: unknown): boolean {
  const bp = normalizeResearchBlueprint(raw);
  return !(
    bp.topik ||
    bp.latarBelakangSingkat ||
    bp.rumusanMasalah.length > 0 ||
    bp.tujuanPenelitian.length > 0 ||
    bp.objekLokasi ||
    bp.sumberData ||
    bp.teknikAnalisis ||
    bp.kerangkaTeori.length > 0 ||
    bp.variabel.independen ||
    bp.variabel.dependen ||
    bp.variabel.intervening ||
    bp.hipotesis.length > 0 ||
    bp.fokusPenelitian ||
    bp.informan ||
    bp.produkTarget ||
    bp.modelPengembangan ||
    bp.ringkasanTemuan.length > 0
  );
}

/**
 * Evaluates whether the Research Blueprint satisfies the required core + method-specific fields.
 */
export function evaluateBlueprintStatus(
  raw: unknown,
  fallbackMethod = ""
): BlueprintStatusResult {
  if (!raw || typeof raw !== "object") {
    const group = getBlueprintMethodGroup(fallbackMethod);
    const missing = ["topik", "rumusanMasalah", "tujuanPenelitian", "metodePenelitian", "teknikAnalisis"];
    if (group === "quantitative" || group === "mixed") {
      missing.push("variabel.independen", "variabel.dependen");
    }
    if (group === "qualitative" || group === "mixed") {
      missing.push("fokusPenelitian");
    }
    if (group === "rnd") {
      missing.push("produkTarget");
    }
    return {
      status: "belum_diisi",
      filledCount: 0,
      totalRequired: missing.length,
      missingFields: missing,
    };
  }

  const bp = normalizeResearchBlueprint(raw, fallbackMethod);
  const group = getBlueprintMethodGroup(bp.metodePenelitian || fallbackMethod);

  const checks: Array<{ key: string; ok: boolean }> = [
    { key: "topik", ok: bp.topik.length > 0 },
    { key: "rumusanMasalah", ok: bp.rumusanMasalah.length > 0 },
    { key: "tujuanPenelitian", ok: bp.tujuanPenelitian.length > 0 },
    { key: "metodePenelitian", ok: bp.metodePenelitian.length > 0 },
    { key: "teknikAnalisis", ok: bp.teknikAnalisis.length > 0 },
  ];

  if (group === "quantitative" || group === "mixed") {
    checks.push(
      { key: "variabel.independen", ok: bp.variabel.independen.length > 0 },
      { key: "variabel.dependen", ok: bp.variabel.dependen.length > 0 }
    );
  }
  if (group === "qualitative" || group === "mixed") {
    checks.push({ key: "fokusPenelitian", ok: bp.fokusPenelitian.length > 0 });
  }
  if (group === "rnd") {
    checks.push({ key: "produkTarget", ok: bp.produkTarget.length > 0 });
  }

  const missingFields = checks.filter((c) => !c.ok).map((c) => c.key);
  const filledCount = checks.length - missingFields.length;

  return {
    status: missingFields.length === 0 ? "lengkap" : "belum_diisi",
    filledCount,
    totalRequired: checks.length,
    missingFields,
  };
}
