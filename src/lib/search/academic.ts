/**
 * Provider akademik (OpenAlex + Crossref).
 * Menggunakan source-search.ts yang sudah ada.
 */

import type { NormalizedSource, SourceCategory } from "./types";
import { searchAcademicSources } from "../academic/source-search";

export async function searchAcademic(
  keywords: string,
  options: { minYear?: number; limit?: number } = {}
): Promise<NormalizedSource[]> {
  const { minYear = 2010, limit = 5 } = options;
  const sources = await searchAcademicSources(keywords, { minYear, limit });
  return sources.map((s) => ({
    category: "academic" as SourceCategory,
    title: s.title,
    url: s.url,
    year: s.year,
    authors: s.authors,
    journal: s.journal,
    doi: s.doi,
    sourceName: s.journal || s.sourceType,
    snippet: s.snippet,
  }));
}
