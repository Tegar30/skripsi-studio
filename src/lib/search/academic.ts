/** Provider akademik OpenAlex + Crossref dengan batas auto/manual terpisah. */

import type { NormalizedSource, SearchOutcome } from "./types";
import { searchAcademicSources } from "../academic/source-search";
import { runSearchPlan, type Provider } from "./router";

export interface AcademicSearchOptions {
  minYear?: number;
  language?: string;
  limit?: number;
  signal?: AbortSignal;
  timeoutMs?: number;
}

export async function searchAcademic(
  keywords: string,
  options: AcademicSearchOptions = {}
): Promise<SearchOutcome> {
  const limit = Math.min(10, Math.max(1, options.limit ?? 5));
  try {
    const sources = await searchAcademicSources(keywords, {
      minYear: options.minYear ?? 2010,
      language: options.language ?? "Indonesia",
      limit,
      signal: options.signal,
      timeoutMs: options.timeoutMs ?? 6_000,
    });
    return {
      status: sources.length > 0 ? "ok" : "empty",
      sources: sources.slice(0, limit).map((source) => ({
        category: "academic",
        title: source.title,
        url: source.url,
        year: source.year,
        authors: source.authors,
        journal: source.journal,
        doi: source.doi,
        sourceType: source.sourceType,
        sourceName: source.journal || source.sourceType,
        snippet: source.snippet,
      })),
    };
  } catch (error) {
    return {
      status: "error",
      sources: [],
      error: error instanceof Error ? error.message : String(error),
    };
  }
}

export async function searchAcademicViaRouter(
  keywords: string,
  options: AcademicSearchOptions = {},
  provider?: Provider
): Promise<NormalizedSource[]> {
  const limit = Math.min(10, Math.max(1, options.limit ?? 5));
  const academicProvider: Provider =
    provider ??
    (async (query) => {
      const outcome = await searchAcademic(query, { ...options, limit });
      if (outcome.status === "error" || outcome.status === "rate_limited") {
        throw new Error(outcome.error ?? `Academic ${outcome.status}`);
      }
      return outcome.sources;
    });
  const result = await runSearchPlan(
    { categories: [{ name: "academic", keywords }] },
    { academic: academicProvider },
    { academicLimit: limit }
  );
  return result.sources;
}
