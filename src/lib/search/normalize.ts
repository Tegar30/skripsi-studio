/**
 * Normalisasi dan dedupe hasil pencarian lintas provider.
 * Pure: deterministik, tanpa I/O.
 */

import type { NormalizedSource } from "./types";

export type { NormalizedSource } from "./types";

function normalizeUrlForDedupe(url: string): string {
  return url
    .trim()
    .replace(/^https?:\/\//i, "")
    .replace(/\/+$/, "")
    .toLowerCase();
}

/** Kunci cache/query deterministik: lowercase, tanpa tanda baca, spasi tunggal. */
export function normalizeQueryKey(query: string, maxLength = 200): string {
  return query
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, "")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, maxLength);
}

/** Hapus duplikat berdasar URL (trailing slash, http/https dianggap sama). */
export function dedupeByUrl<T extends { url?: string }>(items: T[]): T[] {
  const seen = new Set<string>();
  const result: T[] = [];
  for (const item of items) {
    if (!item.url) continue;
    const key = normalizeUrlForDedupe(item.url);
    if (!key || seen.has(key)) continue;
    seen.add(key);
    result.push(item);
  }
  return result;
}

/** Batasi jumlah item per kategori; kategori tanpa batas eksplisit → 3. */
export function limitPerCategory<T extends { category?: string }>(
  items: T[],
  limits: Partial<Record<string, number>>
): T[] {
  const counts = new Map<string, number>();
  const result: T[] = [];
  for (const item of items) {
    const category = item.category ?? "";
    const limit = limits[category] ?? 3;
    const count = counts.get(category) ?? 0;
    if (count >= limit) continue;
    counts.set(category, count + 1);
    result.push(item);
  }
  return result;
}

/** Gabung beberapa hasil provider, dedupe URL, pertahankan urutan. */
export function mergeProviderResults(
  groups: NormalizedSource[][],
  limits: Partial<Record<string, number>> = { academic: 5 }
): NormalizedSource[] {
  return limitPerCategory(dedupeByUrl(groups.flat()), limits);
}
