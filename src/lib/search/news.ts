/**
 * Provider berita via Google News RSS.
 * Menggunakan rss.ts parser yang sudah ada.
 */

import type { NormalizedSource, SourceCategory } from "./types";
import { parseRss } from "./rss";

const GOOGLE_NEWS_RSS = "https://news.google.com/rss/search";

export async function searchNews(
  keywords: string,
  options: { limit?: number; hl?: string; gl?: string; ceid?: string } = {}
): Promise<NormalizedSource[]> {
  const { limit = 10, hl = "id", gl = "ID", ceid = "ID:id" } = options;
  const params = new URLSearchParams({
    q: keywords,
    hl,
    gl,
    ceid,
  });
  const url = `${GOOGLE_NEWS_RSS}?${params.toString()}`;

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 10_000);
  try {
    const resp = await fetch(url, { signal: controller.signal });
    if (!resp.ok) return [];
    const xml = await resp.text();
    const items = parseRss(xml);
    return items.slice(0, limit).map((item) => ({
      category: "news" as SourceCategory,
      title: item.title,
      url: item.link,
      year: item.pubDate?.getFullYear() ?? null,
      sourceName: item.sourceName,
      snippet: item.description,
      isGoogleNewsRedirect: item.isGoogleNewsRedirect,
      redirectNote: item.redirectNote,
    }));
  } catch {
    return [];
  } finally {
    clearTimeout(timeout);
  }
}
