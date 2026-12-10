/**
 * Pemilihan sumber untuk rekomendasi judul brainstorming.
 * Pure: tanpa I/O, deterministik, bisa diuji langsung.
 */

export interface BrainstormSourceLike {
  title: string;
  authors: string[];
  year: number | null;
  journal?: string;
  doi?: string;
  url?: string;
  sourceType?: string;
  snippet?: string;
}

export interface RecommendationLike {
  title: string;
  description: string;
  method?: string;
  sourceIds?: string[];
}

export interface RecommendationWithSources<T extends BrainstormSourceLike> {
  title: string;
  description: string;
  method?: string;
  sourceIds: string[];
  sources: T[];
}

function doiKey(doi?: string): string {
  return (doi || "")
    .replace(/^https?:\/\/(dx\.)?doi\.org\//i, "")
    .trim()
    .toLowerCase();
}

function titleKey(title?: string): string {
  return (title || "").trim().toLowerCase();
}

/** Ambil sumber unik teratas (dedupe DOI lalu judul), maksimal `limit`. */
export function pickTopSources<T extends BrainstormSourceLike>(
  pool: T[],
  limit: number
): T[] {
  const seenDoi = new Set<string>();
  const seenTitle = new Set<string>();
  const result: T[] = [];
  for (const source of pool) {
    if (!source || !source.title) continue;
    if (result.length >= limit) break;
    const doi = doiKey(source.doi);
    const title = titleKey(source.title);
    if (doi && seenDoi.has(doi)) continue;
    if (!doi && seenTitle.has(title)) continue;
    if (doi) seenDoi.add(doi);
    seenTitle.add(title);
    result.push(source);
  }
  return result;
}

/** Petakan `sourceIds` ("S1".."SN") ke pool; isi dari pool teratas bila kosong. */
export function assignSources<T extends BrainstormSourceLike>(
  rec: RecommendationLike,
  pool: T[],
  perTitle = 5
): T[] {
  const seenIdx = new Set<number>();
  const picked: T[] = [];
  for (const sid of rec.sourceIds ?? []) {
    const match = String(sid)
      .trim()
      .match(/^\[?S(\d+)\]?$/i);
    if (!match) continue;
    const idx = Number(match[1]) - 1;
    if (idx < 0 || idx >= pool.length || seenIdx.has(idx)) continue;
    seenIdx.add(idx);
    picked.push(pool[idx]);
    if (picked.length >= perTitle) break;
  }
  if (picked.length > 0) return picked;
  return pickTopSources(pool, perTitle);
}

/**
 * Jaga hanya judul yang punya minimal satu sumber nyata, maksimal `maxTitles`.
 * `dropped` berisi judul yang dibuang agar pemanggil bisa melaporkannya.
 */
export function ensureReferenced<T extends BrainstormSourceLike>(
  recs: RecommendationLike[],
  pool: T[],
  maxTitles = 5,
  perTitle = 5
): {
  kept: RecommendationWithSources<T>[];
  dropped: RecommendationLike[];
} {
  const kept: RecommendationWithSources<T>[] = [];
  const dropped: RecommendationLike[] = [];

  for (const rec of recs) {
    if (kept.length >= maxTitles) {
      dropped.push(rec);
      continue;
    }
    const sources = assignSources(rec, pool, perTitle);
    if (sources.length === 0) {
      dropped.push(rec);
      continue;
    }
    kept.push({
      title: rec.title,
      description: rec.description,
      method: rec.method,
      sourceIds: sources.map((s) => `S${pool.indexOf(s) + 1}`),
      sources,
    });
  }

  return { kept, dropped };
}

export interface ResolvedBrainstorm<T extends BrainstormSourceLike> {
  recommendations: RecommendationWithSources<T>[];
  droppedCount: number;
  error?: string;
}

/**
 * Hasil akhir brainstorming: 5 judul, tiap judul wajib punya sumber nyata.
 * Error jelas (bukan judul tanpa sumber) bila pool kosong atau tak ada judul
 * yang bisa disertai sumber.
 */
export function resolveBrainstormResult<
  T extends BrainstormSourceLike,
>(params: {
  recs: RecommendationLike[];
  pool: T[];
  maxTitles?: number;
  perTitle?: number;
}): ResolvedBrainstorm<T> {
  const maxTitles = params.maxTitles ?? 5;
  const perTitle = params.perTitle ?? 5;
  const { kept, dropped } = ensureReferenced(
    params.recs,
    params.pool,
    maxTitles,
    perTitle
  );

  if (params.pool.length === 0) {
    return {
      recommendations: [],
      droppedCount: dropped.length,
      error:
        "Tidak ada sumber referensi nyata yang ditemukan untuk topik ini (OpenAlex/Crossref kosong). Coba topik atau bidang yang lebih spesifik.",
    };
  }

  if (kept.length === 0) {
    return {
      recommendations: [],
      droppedCount: dropped.length,
      error:
        "AI tidak menghasilkan judul yang dapat disertai referensi nyata. Coba lagi dengan topik yang lebih spesifik.",
    };
  }

  return { recommendations: kept, droppedCount: dropped.length };
}
