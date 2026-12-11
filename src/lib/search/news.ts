/** Google News RSS dengan fallback pencarian web gratis. */

import type { SearchOutcome } from "./types";
import { parseRss } from "./rss";
import { searchWeb } from "./web-search";

const GOOGLE_NEWS_RSS = "https://news.google.com/rss/search";

export interface NewsSearchOptions {
  limit?: number;
  hl?: string;
  gl?: string;
  ceid?: string;
  signal?: AbortSignal;
  timeoutMs?: number;
}

export async function searchNews(
  keywords: string,
  options: NewsSearchOptions = {}
): Promise<SearchOutcome> {
  const {
    limit = 3,
    hl = "id",
    gl = "ID",
    ceid = "ID:id",
    timeoutMs = 6_000,
  } = options;
  const deadline = Date.now() + timeoutMs;
  const timeout = AbortSignal.timeout(Math.max(1, timeoutMs));
  const signal = options.signal
    ? AbortSignal.any([options.signal, timeout])
    : timeout;
  const params = new URLSearchParams({ q: keywords, hl, gl, ceid });

  try {
    const response = await fetch(`${GOOGLE_NEWS_RSS}?${params.toString()}`, {
      headers: { Accept: "application/rss+xml" },
      signal,
    });
    if (response.ok) {
      const sources = parseRss(await response.text())
        .slice(0, limit)
        .map((item) => ({
          category: "news" as const,
          title: item.title,
          url: item.link,
          year: item.pubDate?.getFullYear() ?? null,
          sourceName: item.sourceName,
          sourceType: "web" as const,
          snippet: item.description,
          isGoogleNewsRedirect: item.isGoogleNewsRedirect,
          redirectNote: item.redirectNote,
        }));
      if (sources.length > 0) return { status: "ok", sources };
    }
  } catch (error) {
    if (signal.aborted) {
      return {
        status: "error",
        sources: [],
        error: error instanceof Error ? error.message : String(error),
      };
    }
  }

  const remaining = deadline - Date.now();
  if (signal.aborted || remaining <= 0) {
    return { status: "error", sources: [], error: "News search timeout" };
  }
  return searchWeb(keywords, "news", {
    signal,
    timeoutMs: remaining,
    maxResults: limit,
  });
}
