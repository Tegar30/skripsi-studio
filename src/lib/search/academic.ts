/**
 * Provider akademik (OpenAlex + Crossref).
 * Menggunakan source-search.ts yang sudah ada.
 */

import type { NormalizedSource, SourceCategory } from "./types";
import { searchAcademicSources } from "../academic/source-search";
import { runSearchPlan, type Provider } from "./router";

export async function searchAcademic(
  keywords: string,
  options: { minYear?: number; language?: string; limit?: number } = {}
): Promise<NormalizedSource[]> {
  const { minYear = 2010, language = "Indonesia", limit = 5 } = options;
  const sources = await searchAcademicSources(keywords, {
    minYear,
    language,
    limit,
  });
  return sources.map((s) => ({
    category: "academic" as SourceCategory,
    title: s.title,
    url: s.url,
    year: s.year,
    authors: s.authors,
    journal: s.journal,
    doi: s.doi,
    sourceType: s.sourceType,
    sourceName: s.journal || s.sourceType,
    snippet: s.snippet,
  }));
}

export async function searchAcademicViaRouter(
  keywords: string,
  options: { minYear?: number; language?: string; limit?: number } = {},
  provider: Provider = (query) => searchAcademic(query, options)
): Promise<NormalizedSource[]> {
  const result = await runSearchPlan(
    { categories: [{ name: "academic", keywords }] },
    { academic: provider }
  );
  return result.sources;
}
