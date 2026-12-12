/**
 * Router pencarian multi-kategori.
 * - Jalankan maksimal 3 kategori secara paralel (aturan desain).
 * - Timeout per provider (default 6 detik), total deadline (default 12 detik).
 * - Satu provider gagal/timeout tidak menggagalkan yang lain.
 * - Status per kategori dipertahankan (ok/empty/error/rate_limited).
 * - Dedupe URL + batas per kategori (academic 5/manual 10, lain 3).
 * - Enrichment excerpt maksimal 2 sumber non-akademik secara paralel.
 */

import type {
  NormalizedSource,
  ProviderContext,
  SearchOutcome,
  SearchPlan,
  SearchPlanCategory,
  SearchStatus,
  SourceCategory,
} from "./types";
import { fetchPageExcerpt } from "./webfetch";

export type Provider = (
  category: SearchPlanCategory,
  context: ProviderContext
) => Promise<SearchOutcome>;

export interface CategoryResult extends SearchOutcome {
  category: SourceCategory;
  fromCache?: boolean;
}

export interface RouterOptions {
  providerTimeoutMs?: number;
  totalBudgetMs?: number;
  /** Deadline absolut berbasis Date.now(). */
  deadline?: number;
  academicLimit?: number;
  fetchExcerpt?: (url: string, timeoutMs: number) => Promise<string | null>;
}

export interface RouterResult {
  sources: NormalizedSource[];
  categories: CategoryResult[];
}

const DEFAULT_PROVIDER_TIMEOUT = 6_000;
const DEFAULT_TOTAL_BUDGET = 12_000;
const MAX_CATEGORIES = 3;
const ENRICH_LIMIT = 2;
const ENRICH_SNIPPET_MAX = 200;
const GOOGLE_NEWS_REDIRECT_RE =
  /^https?:\/\/news\.google\.com\/rss\/articles\//i;

const LIMITS: Record<string, number> = {
  academic: 5,
  news: 3,
  regulation: 3,
  bps: 3,
  bmkg: 3,
};

const STATUSES: readonly SearchStatus[] = [
  "ok",
  "empty",
  "error",
  "rate_limited",
];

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

/** Normalisasi outcome provider yang bentuknya tidak valid menjadi error. */
function normalizeOutcome(value: unknown): SearchOutcome {
  if (!value || typeof value !== "object") {
    return {
      status: "error",
      sources: [],
      error: "provider mengembalikan nilai tidak valid",
    };
  }
  const outcome = value as Partial<SearchOutcome>;
  if (!STATUSES.includes(outcome.status as SearchStatus)) {
    return {
      status: "error",
      sources: [],
      error: "status provider tidak dikenal",
    };
  }
  if (!Array.isArray(outcome.sources)) {
    return {
      status: "error",
      sources: [],
      error: "sumber provider bukan array",
    };
  }
  return {
    status: outcome.status as SearchStatus,
    sources: outcome.sources,
    error: outcome.error,
  };
}

/** Sumber yang layak di-enrich: non-akademik, punya URL, snippet pendek. */
function enrichable(source: NormalizedSource): source is NormalizedSource & {
  url: string;
} {
  return (
    source.category !== "academic" &&
    !isGoogleNewsRedirect(source.url) &&
    typeof source.url === "string" &&
    source.url.length > 0 &&
    (source.snippet?.length ?? 0) < ENRICH_SNIPPET_MAX
  );
}

/** Redirect Google News memicu halaman JS; jangan habiskan anggaran webfetch. */
export function isGoogleNewsRedirect(url?: string): boolean {
  return typeof url === "string" && GOOGLE_NEWS_REDIRECT_RE.test(url);
}

/** Jalankan rencana pencarian secara paralel dengan deadline bersama. */
export async function runSearchPlan(
  plan: SearchPlan,
  providers: Record<string, Provider>,
  options: RouterOptions = {}
): Promise<RouterResult> {
  const providerTimeoutMs =
    options.providerTimeoutMs ?? DEFAULT_PROVIDER_TIMEOUT;
  const totalBudgetMs = options.totalBudgetMs ?? DEFAULT_TOTAL_BUDGET;
  const deadline = options.deadline ?? Date.now() + totalBudgetMs;
  const academicLimit = Math.min(
    10,
    Math.max(1, options.academicLimit ?? LIMITS.academic)
  );
  const fetchExcerpt = options.fetchExcerpt ?? fetchPageExcerpt;

  const categories = plan.categories
    .slice(0, MAX_CATEGORIES)
    .filter((category) => Boolean(providers[category.name]));

  const timers: NodeJS.Timeout[] = [];
  const timedOut = new Set<number>();

  const settled = await Promise.allSettled(
    categories.map((category, index) => {
      const controller = new AbortController();
      const remaining = deadline - Date.now();
      const timeout = Math.min(providerTimeoutMs, Math.max(1, remaining));
      let timer: NodeJS.Timeout | undefined;

      if (remaining <= 0) {
        timedOut.add(index);
        controller.abort(new Error("router deadline habis"));
      } else {
        timer = setTimeout(() => {
          timedOut.add(index);
          controller.abort(new Error(`provider ${category.name} timeout`));
        }, timeout);
        timers.push(timer);
      }

      const context: ProviderContext = {
        signal: controller.signal,
        deadline: Math.min(deadline, Date.now() + providerTimeoutMs),
      };
      return providers[category.name](category, context).finally(() => {
        if (timer) clearTimeout(timer);
      });
    })
  );

  for (const timer of timers) clearTimeout(timer);

  const categoryResults: CategoryResult[] = categories.map(
    (category, index) => {
      if (timedOut.has(index)) {
        return {
          category: category.name,
          status: "error",
          sources: [],
          error: `kategori ${category.name} timeout`,
        };
      }
      const result = settled[index];
      if (result.status === "rejected") {
        return {
          category: category.name,
          status: "error",
          sources: [],
          error:
            result.reason instanceof Error
              ? result.reason.message
              : String(result.reason),
        };
      }
      const outcome = normalizeOutcome(result.value);
      return { category: category.name, ...outcome };
    }
  );

  const fresh = categoryResults
    .filter((result) => result.status === "ok")
    .flatMap((result) => result.sources);

  const deduped = dedupeByUrl(fresh);
  const limited = limitPerCategory(deduped, academicLimit);

  const remaining = deadline - Date.now();
  if (remaining > 0) {
    const targets = limited.filter(enrichable).slice(0, ENRICH_LIMIT);
    if (targets.length > 0) {
      const timeoutMs = Math.min(3_000, remaining);
      const texts = await Promise.all(
        targets.map((source) => fetchExcerpt(source.url, timeoutMs))
      );
      texts.forEach((text, index) => {
        if (text) targets[index].extractedText = text;
      });
    }
  }

  return { sources: limited, categories: categoryResults };
}
