import {
  readCachedCategories,
  writeCachedCategories,
  type CacheAdapter,
} from "./cache";
import { runSearchPlan, type CategoryResult, type Provider } from "./router";
import type { SearchPlan } from "./query-planner";
import { searchAcademic } from "./academic";
import { searchNews } from "./news";
import { searchRegulation } from "./regulation";
import { searchBps } from "./bps";
import { searchBmkg } from "./bmkg";
import type { NormalizedSource } from "./types";

const DEFAULT_BUDGET_MS = 12_000;

export interface ContextSearchInput {
  topic: string;
  subchapterTitle: string;
  field: string;
  location?: string;
  budgetMs?: number;
}

export interface ContextSearchDeps {
  planSearch: (
    query: {
      topic: string;
      subchapterTitle: string;
      field: string;
      location: string;
    },
    timeoutMs: number
  ) => Promise<SearchPlan | null>;
  cache: CacheAdapter;
  providers: Record<string, Provider>;
  now?: () => number;
}

export type ContextSearchResult =
  | {
      ok: true;
      plan: string[];
      categories: CategoryResult[];
      sources: NormalizedSource[];
    }
  | {
      ok: false;
      status: number;
      error: string;
    };

/**
 * Gabungkan dan deduplikasi NormalizedSource lintas kategori berdasarkan DOI, URL, atau judul.
 */
export function deduplicateNormalizedSources(
  cached: NormalizedSource[],
  fresh: NormalizedSource[],
  limit = 20
): NormalizedSource[] {
  const seen = new Set<string>();
  const result: NormalizedSource[] = [];

  for (const source of [...cached, ...fresh]) {
    const key =
      (source.doi && `doi:${source.doi.toLowerCase().trim()}`) ||
      (source.url && `url:${source.url.toLowerCase().trim()}`) ||
      `title:${source.title.toLowerCase().replace(/\s+/g, " ").trim()}`;
    if (seen.has(key)) continue;
    seen.add(key);
    result.push(source);
    if (result.length >= limit) break;
  }

  return result;
}

export function buildDefaultSearchProviders(options: {
  minYear?: number;
  location?: string;
  bpsApiKey?: string;
}): Record<string, Provider> {
  const timeoutFrom = (deadline: number) =>
    Math.max(1, Math.min(6_000, deadline - Date.now()));

  return {
    academic: async (category, context) =>
      searchAcademic(category.keywords, {
        minYear: options.minYear ?? 2010,
        limit: 5,
        signal: context.signal,
        timeoutMs: timeoutFrom(context.deadline),
      }),
    news: async (category, context) =>
      searchNews(category.keywords, {
        limit: 3,
        signal: context.signal,
        timeoutMs: timeoutFrom(context.deadline),
      }),
    regulation: async (category, context) =>
      searchRegulation(category.keywords, {
        limit: 3,
        signal: context.signal,
        timeoutMs: timeoutFrom(context.deadline),
      }),
    bps: async (category, context) =>
      searchBps(category.keywords, {
        apiKey: options.bpsApiKey,
        limit: 3,
        signal: context.signal,
        timeoutMs: timeoutFrom(context.deadline),
      }),
    bmkg: async (category, context) =>
      searchBmkg(category.keywords, {
        limit: 3,
        location: options.location,
        regionCode: category.regionCode,
        signal: context.signal,
        timeoutMs: timeoutFrom(context.deadline),
      }),
  };
}

/**
 * Koordinator utama Context Search:
 * plan → cache read → router (misses) → cache write → dedup lintas kategori.
 */
export async function runContextSearch(
  input: ContextSearchInput,
  deps: ContextSearchDeps
): Promise<ContextSearchResult> {
  const now = deps.now ?? Date.now;
  const deadline = now() + (input.budgetMs ?? DEFAULT_BUDGET_MS);
  const plannerTimeoutMs = Math.max(1, Math.min(3_000, deadline - now()));

  const plan = await deps.planSearch(
    {
      topic: input.topic,
      subchapterTitle: input.subchapterTitle,
      field: input.field,
      location: input.location || "",
    },
    plannerTimeoutMs
  );

  if (!plan || plan.categories.length === 0) {
    return {
      ok: false,
      status: 502,
      error: "Gagal membuat rencana pencarian",
    };
  }

  const { cached, misses } = await readCachedCategories(
    deps.cache,
    plan.categories
  );

  let freshSources: NormalizedSource[] = [];
  let freshCategories: CategoryResult[] = [];

  if (misses.length > 0) {
    const result = await runSearchPlan({ categories: misses }, deps.providers, {
      deadline,
    });
    freshSources = result.sources;
    freshCategories = result.categories;
    await writeCachedCategories(deps.cache, misses, freshCategories);
  }

  const cachedSources = cached.flatMap((result) => result.sources);
  const byCategory = new Map(
    [...cached, ...freshCategories].map((result) => [result.category, result])
  );
  const categories = plan.categories
    .map((category) => byCategory.get(category.name))
    .filter((result): result is CategoryResult => Boolean(result));

  const sources = deduplicateNormalizedSources(cachedSources, freshSources, 20);

  return {
    ok: true,
    plan: plan.categories.map((c) => c.name),
    categories,
    sources,
  };
}
