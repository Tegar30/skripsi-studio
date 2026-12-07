export const AUTO_METHOD_VALUE = "auto";

export const BRAINSTORM_METHODS = [
  "Kuantitatif",
  "Kualitatif",
  "Mixed Method",
  "Studi Pustaka",
  "R&D",
  "Eksperimen",
] as const;

export interface BrainstormSourceLike {
  title: string;
  authors: string[];
  year: number;
  journal?: string;
  doi?: string;
  url?: string;
  sourceType?: string;
  snippet?: string;
}

export function isAutoMethod(method?: string | null): boolean {
  const m = (method || "").trim().toLowerCase();
  return !m || m === "auto" || m === "none" || m.includes("belum tahu");
}

export function normalizeRecommendedMethod(
  raw?: string | null,
  fallback?: string | null
): string {
  const val = (raw || "").trim().toLowerCase();
  if (val) {
    if (val.includes("mixed") || val.includes("campuran")) return "Mixed Method";
    if (val.includes("r&d") || val.includes("research and development") || val.includes("pengembangan")) {
      return "R&D";
    }
    if (val.includes("eksperimen")) return "Eksperimen";
    if (val.includes("pustaka") || val.includes("literatur") || val.includes("literature")) {
      return "Studi Pustaka";
    }
    if (val.includes("kuantitatif") || val.includes("quantitative")) return "Kuantitatif";
    if (val.includes("kualitatif") || val.includes("qualitative")) return "Kualitatif";
  }

  const fb = (fallback || "").trim();
  if (fb && !isAutoMethod(fb)) {
    const matched = BRAINSTORM_METHODS.find((m) => m.toLowerCase() === fb.toLowerCase());
    if (matched) return matched;
  }
  return "Kualitatif";
}

export function validateCombineInput(
  selected: unknown,
  requestedCount?: unknown
): { ok: true; count: 1 | 3 | 5 } | { ok: false; error: string } {
  if (!Array.isArray(selected) || selected.length < 2) {
    return { ok: false, error: "Pilih minimal 2 judul untuk digabungkan." };
  }
  if (selected.length > 5) {
    return { ok: false, error: "Maksimal 5 judul yang dapat digabungkan sekaligus." };
  }
  const n = Number(requestedCount);
  const count: 1 | 3 | 5 = n === 1 ? 1 : n === 5 ? 5 : 3;
  return { ok: true, count };
}

function normalizeDoiKey(doi?: string): string {
  if (!doi) return "";
  return doi.replace(/^https?:\/\/(dx\.)?doi\.org\//i, "").trim().toLowerCase();
}

export function mergeAndDeduplicateSources<T extends BrainstormSourceLike>(
  existingGroups: T[][],
  freshSources: T[],
  limit = 20
): T[] {
  const seenDois = new Set<string>();
  const seenTitles = new Set<string>();
  const result: T[] = [];

  const pushUnique = (src: T) => {
    if (!src || !src.title || result.length >= limit) return;
    const doiKey = normalizeDoiKey(src.doi);
    const titleKey = src.title.trim().toLowerCase();
    if (doiKey && seenDois.has(doiKey)) return;
    if (seenTitles.has(titleKey)) return;
    if (doiKey) seenDois.add(doiKey);
    seenTitles.add(titleKey);
    result.push(src);
  };

  for (const group of existingGroups) {
    if (!Array.isArray(group)) continue;
    for (const src of group) pushUnique(src);
  }
  for (const src of freshSources) pushUnique(src);

  return result;
}

export function buildCombineSearchQuery(
  titles: string[],
  focusNote?: string,
  field?: string,
  location?: string
): string {
  const parts = [
    ...titles.map((t) => t.trim()).filter(Boolean).slice(0, 3),
    (focusNote || "").trim(),
    (field || "").trim(),
    (location || "").trim(),
  ].filter(Boolean);

  return parts.join(" ").replace(/\s+/g, " ").trim().slice(0, 220);
}
