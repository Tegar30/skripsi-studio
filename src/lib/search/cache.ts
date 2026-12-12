/**
 * Cache pencarian (in-memory / Supabase-ready).
 * - Baca hanya baris dengan expires_at > now.
 * - Tulis upsert pada (category, query_key).
 * - TTL default per kategori, hasil kosong 6 jam.
 * - Kegagalan baca/tulis dilewati aman (tidak memutus pencarian).
 * Pure functions untuk diuji; adapter Supabase di layer atas.
 */

import type {
  NormalizedSource,
  SearchPlanCategory,
  SearchStatus,
} from "./types";
import type { CategoryResult } from "./router";

export interface SearchCacheRow {
  category: string;
  query_key: string;
  results: NormalizedSource[];
  expires_at: string; // ISO timestamp
}

const TTL_MS: Record<string, number> = {
  academic: 7 * 24 * 3600_000,
  news: 24 * 3600_000,
  regulation: 7 * 24 * 3600_000,
  bps: 7 * 24 * 3600_000,
  bmkg: 24 * 3600_000,
};

export const EMPTY_TTL_MS = 2 * 3600_000;

/** Normalisasi query menjadi kunci cache; dipakai bersama route dan TTL. */
export function normalizeQueryKey(query: string): string {
  return query
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "_")
    .replace(/^_+|_+$/g, "")
    .slice(0, 100);
}

/** Hanya hasil ok/empty yang boleh ditulis; error/rate limit jangan. */
export function shouldCacheStatus(status: SearchStatus): boolean {
  return status === "ok" || status === "empty";
}

/** Array kosong adalah cache hit (empty valid), null berarti miss. */
export function isCacheHit(
  cached: NormalizedSource[] | null
): cached is NormalizedSource[] {
  return cached !== null;
}

/** Kunci cache deterministik. */
export function buildCacheKey(category: string, query: string): string {
  return `${category}:${normalizeQueryKey(query)}`;
}

/** Cek apakah baris cache masih valid (expires_at > now). */
export function shouldReadCache(
  row: SearchCacheRow,
  now = Date.now()
): boolean {
  try {
    return new Date(row.expires_at).getTime() > now;
  } catch {
    return false;
  }
}

/** Cek expired langsung dari timestamp string. */
export function isExpired(expiresAt: string, now = Date.now()): boolean {
  try {
    return new Date(expiresAt).getTime() <= now;
  } catch {
    return true;
  }
}

/** Buat baris cache dengan expires_at dari TTL. */
export function makeCacheRow(
  category: string,
  queryKey: string,
  results: NormalizedSource[],
  ttlMs?: number
): SearchCacheRow {
  const now = Date.now();
  const ttl =
    ttlMs ??
    (results.length === 0
      ? EMPTY_TTL_MS
      : (TTL_MS[category] ?? 7 * 24 * 3600_000));
  return {
    category,
    query_key: queryKey,
    results,
    expires_at: new Date(now + ttl).toISOString(),
  };
}

/**
 * Tipe adapter Supabase (didefinisikan di sini agar pure module tidak
 * bergantung @supabase/supabase-js).
 */
export interface CacheAdapter {
  /** Ambil baris tunggal; return null bila tidak ditemukan / error. */
  get(category: string, queryKey: string): Promise<SearchCacheRow | null>;
  /** Upsert baris (category, query_key). Error dilempar agar caller bisa catch & skip. */
  upsert(row: SearchCacheRow): Promise<void>;
}

/**
 * Helper aman: baca cache, return null bila gagal/expired.
 * Tidak melempar error.
 */
export async function safeCacheGet(
  adapter: CacheAdapter | null | undefined,
  category: string,
  queryKey: string
): Promise<NormalizedSource[] | null> {
  if (!adapter) return null;
  try {
    const row = await adapter.get(category, queryKey);
    if (!row) return null;
    if (!shouldReadCache(row)) return null;
    return row.results;
  } catch {
    return null;
  }
}

/**
 * Helper aman: tulis cache, error di-swallow (log optional).
 * Tidak melempar error.
 */
export async function safeCacheSet(
  adapter: CacheAdapter | null | undefined,
  category: string,
  queryKey: string,
  results: NormalizedSource[],
  ttlMs?: number
): Promise<void> {
  if (!adapter) return;
  try {
    const row = makeCacheRow(category, queryKey, results, ttlMs);
    await adapter.upsert(row);
  } catch {
    // cache write failure is non-fatal
  }
}

/**
 * Bagi kategori menjadi hasil cache (termasuk array kosong) dan miss.
 * `fromCache` menandai kategori yang tidak perlu memanggil provider.
 */
export async function readCachedCategories(
  adapter: CacheAdapter | null | undefined,
  categories: SearchPlanCategory[]
): Promise<{ cached: CategoryResult[]; misses: SearchPlanCategory[] }> {
  const cached: CategoryResult[] = [];
  const misses: SearchPlanCategory[] = [];
  for (const category of categories) {
    const results = await safeCacheGet(
      adapter,
      category.name,
      normalizeQueryKey(category.keywords)
    );
    if (isCacheHit(results)) {
      cached.push({
        category: category.name,
        status: results.length > 0 ? "ok" : "empty",
        sources: results,
        fromCache: true,
      });
    } else {
      misses.push(category);
    }
  }
  return { cached, misses };
}

/** Tulis hanya outcome ok/empty lewat adapter (service role di produksi). */
export async function writeCachedCategories(
  adapter: CacheAdapter | null | undefined,
  categories: SearchPlanCategory[],
  results: CategoryResult[]
): Promise<void> {
  if (!adapter) return;
  const byCategory = new Map(
    results.map((result) => [result.category, result])
  );
  for (const category of categories) {
    const result = byCategory.get(category.name);
    if (!result || !shouldCacheStatus(result.status)) continue;
    await safeCacheSet(
      adapter,
      category.name,
      normalizeQueryKey(category.keywords),
      result.sources
    );
  }
}
