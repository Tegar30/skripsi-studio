/**
 * Router pencarian multi-kategori.
 * - Jalankan maksimal 3 kategori (aturan desain).
 * - Timeout per provider (default 8 detik), total budget (default 12 detik).
 * - Hasil parsial dari provider yang selesai lebih dulu dikembalikan.
 * - Satu provider gagal/timeout tidak menggagalkan yang lain.
 * - Dedupe URL + batas per kategori (academic 5, lain 3).
 */

import type { NormalizedSource, SearchPlan, SearchPlanCategory } from "./types";

export type Provider = (keywords: string) => Promise<NormalizedSource[]>;

export interface RouterOptions {
  providerTimeoutMs?: number;
  totalBudgetMs?: number;
  academicLimit?: number;
}

export interface RouterResult {
  sources: NormalizedSource[];
  errors: { category: string; message: string }[];
  timedOut: string[];
}

const DEFAULT_PROVIDER_TIMEOUT = 8_000;
const DEFAULT_TOTAL_BUDGET = 12_000;

const LIMITS: Record<string, number> = {
  academic: 5,
  news: 3,
  regulation: 3,
  bps: 3,
  bmkg: 3,
};

/** Dedup URL (case-insensitive, trailing slash, http/https). */
function dedupeByUrl(sources: NormalizedSource[]): NormalizedSource[] {
  const seen = new Set<string>();
  const out: NormalizedSource[] = [];
  for (const s of sources) {
    if (!s.url) continue;
    const key = s.url
      .toLowerCase()
      .replace(/^https?:\/\//, "")
      .replace(/\/+$/, "");
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(s);
  }
  return out;
}

/** Batasi per kategori. */
function limitPerCategory(
  sources: NormalizedSource[],
  academicLimit: number
): NormalizedSource[] {
  const counts = new Map<string, number>();
  const out: NormalizedSource[] = [];
  for (const s of sources) {
    const cat = s.category;
    const limit = cat === "academic" ? academicLimit : (LIMITS[cat] ?? 3);
    const count = counts.get(cat) ?? 0;
    if (count >= limit) continue;
    counts.set(cat, count + 1);
    out.push(s);
  }
  return out;
}

/** Timeout promise helper; menangkap rejection agar router tidak ikut gagal. */
function withTimeout<T>(
  p: Promise<T>,
  ms: number,
  label: string
): Promise<{ ok: true; value: T } | { ok: false; error: Error }> {
  return Promise.race([
    p.then(
      (value) => ({ ok: true as const, value }),
      (error: unknown) => ({
        ok: false as const,
        error: error instanceof Error ? error : new Error(String(error)),
      })
    ),
    new Promise<{ ok: false; error: Error }>((resolve) =>
      setTimeout(
        () =>
          resolve({ ok: false, error: new Error(`${label} timeout ${ms}ms`) }),
        ms
      )
    ),
  ]);
}

/** Jalankan rencana pencarian. */
export async function runSearchPlan(
  plan: SearchPlan,
  providers: Record<string, Provider>,
  options: RouterOptions = {}
): Promise<RouterResult> {
  const providerTimeout = options.providerTimeoutMs ?? DEFAULT_PROVIDER_TIMEOUT;
  const totalBudget = options.totalBudgetMs ?? DEFAULT_TOTAL_BUDGET;

  const categories = plan.categories.slice(0, 3);
  const results: NormalizedSource[] = [];
  const errors: RouterResult["errors"] = [];
  const timedOut: string[] = [];

  const startTotal = Date.now();

  for (const cat of categories) {
    const elapsed = Date.now() - startTotal;
    const remaining = totalBudget - elapsed;
    if (remaining <= 0) {
      timedOut.push(cat.name);
      errors.push({
        category: cat.name,
        message: `total budget ${totalBudget}ms habis sebelum kategori ini dijalankan`,
      });
      continue;
    }

    const provider = providers[cat.name];
    if (!provider) {
      // Kategori tanpa provider (mis. bmkg tanpa kode wilayah) dilewati diam.
      continue;
    }

    const effectiveTimeout = Math.min(providerTimeout, remaining);
    const outcome = await withTimeout(
      provider(cat.keywords),
      effectiveTimeout,
      cat.name
    );

    if (!outcome.ok) {
      timedOut.push(cat.name);
      errors.push({ category: cat.name, message: outcome.error.message });
      continue;
    }

    if (!Array.isArray(outcome.value)) {
      errors.push({
        category: cat.name,
        message: `provider mengembalikan non-array`,
      });
      continue;
    }

    results.push(...outcome.value);
  }

  const deduped = dedupeByUrl(results);
  const limited = limitPerCategory(
    deduped,
    Math.min(10, Math.max(1, options.academicLimit ?? LIMITS.academic))
  );

  return { sources: limited, errors, timedOut };
}
