/**
 * Provider pencarian web (regulation/umum).
 * Kaskade: Tavily (include_domains) → Ollama (site: operator).
 * Parser defensif: error parsing tidak memutus alur.
 * Pure functions untuk diuji; pemanggil tangani HTTP.
 */

import type { NormalizedSource, SourceCategory } from "./types";

const TAVILY_API = "https://api.tavily.com/search";
const OLLAMA_API = "https://ollama.com/api/web_search";
const WEB_SEARCH_TIMEOUT = 8_000;

export type WebSearchOptions = {
  includeDomains?: string[];
  maxResults?: number;
};

/** Bangun body request Tavily. */
export function buildTavilyQuery(
  query: string,
  options: WebSearchOptions = {}
): string {
  const { includeDomains, maxResults = 10 } = options;
  const body: Record<string, unknown> = {
    query,
    max_results: maxResults,
    search_depth: "basic",
  };
  if (includeDomains?.length) {
    body.include_domains = includeDomains;
  }
  return JSON.stringify(body);
}

/** Bangun kueri Ollama: include_domains → operator site:. */
export function buildOllamaQuery(
  query: string,
  options: WebSearchOptions = {}
): string {
  const { includeDomains, maxResults = 10 } = options;
  let q = query;
  if (includeDomains?.length) {
    const siteOps = includeDomains.map((d) => `site:${d}`).join(" OR ");
    q = `${query} (${siteOps})`;
  }
  return JSON.stringify({ query: q, limit: maxResults });
}

/** Parse respons Tavily → NormalizedSource[]. */
export function parseTavilyResponse(resp: unknown): NormalizedSource[] {
  if (!resp || typeof resp !== "object") return [];
  const results = (resp as { results?: unknown }).results;
  if (!Array.isArray(results)) return [];

  return results
    .map((item): NormalizedSource | null => {
      if (!item || typeof item !== "object") return null;
      const obj = item as Record<string, unknown>;
      const title = String(obj.title ?? "").trim();
      const url = String(obj.url ?? "").trim();
      const content = String(obj.content ?? obj.snippet ?? "").trim();
      const publishedRaw = String(
        obj.published_date ?? obj.publishedAt ?? ""
      ).trim();

      if (!title || !url) return null;

      let year: number | null = null;
      if (publishedRaw) {
        const d = new Date(publishedRaw);
        if (!isNaN(d.getTime())) year = d.getFullYear();
      }

      return {
        category: "regulation",
        title,
        url,
        year,
        sourceName: hostnameFromUrl(url) || "Regulasi",
        snippet: content.slice(0, 500),
      };
    })
    .filter((s): s is NormalizedSource => s !== null);
}

/** Parse respons Ollama defensif → NormalizedSource[]. */
export function parseOllamaResponse(resp: unknown): NormalizedSource[] {
  if (!resp) return [];

  // Terima format: array, {results: [...]}, atau string JSON
  let data: unknown[] = [];
  if (Array.isArray(resp)) {
    data = resp;
  } else if (typeof resp === "object") {
    const r = resp as Record<string, unknown>;
    if (Array.isArray(r.results)) data = r.results;
    else if (Array.isArray(r.data)) data = r.data;
    else return [];
  } else if (typeof resp === "string") {
    try {
      const parsed = JSON.parse(resp);
      if (Array.isArray(parsed)) data = parsed;
      else if (parsed && typeof parsed === "object") {
        const r = parsed as Record<string, unknown>;
        if (Array.isArray(r.results)) data = r.results;
        else if (Array.isArray(r.data)) data = r.data;
        else return [];
      } else return [];
    } catch {
      return [];
    }
  } else return [];

  return data
    .map((item): NormalizedSource | null => {
      if (!item || typeof item !== "object") return null;
      const obj = item as Record<string, unknown>;
      const title = String(obj.title ?? obj.name ?? "").trim();
      const url = String(obj.url ?? obj.link ?? "").trim();
      const snippet = String(
        obj.snippet ?? obj.content ?? obj.description ?? ""
      ).trim();

      if (!title || !url) return null;

      return {
        category: "regulation",
        title,
        url,
        year: null,
        sourceName: hostnameFromUrl(url) || "Regulasi",
        snippet: snippet.slice(0, 500),
      };
    })
    .filter((s): s is NormalizedSource => s !== null);
}

/** Cari via Tavily, fallback ke Ollama. */
export async function searchWeb(
  query: string,
  options: WebSearchOptions = {}
): Promise<NormalizedSource[]> {
  const { includeDomains, maxResults = 10 } = options;
  const tavilyKey = process.env.TAVILY_API_KEY?.trim();
  const ollamaKey = process.env.OLLAMA_API_KEY?.trim();

  // Coba Tavily dulu
  if (tavilyKey) {
    try {
      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), WEB_SEARCH_TIMEOUT);
      const resp = await fetch(TAVILY_API, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${tavilyKey}`,
        },
        body: buildTavilyQuery(query, { includeDomains, maxResults }),
        signal: controller.signal,
      });
      clearTimeout(timeout);
      if (resp.ok) {
        const data = await resp.json();
        return parseTavilyResponse(data);
      }
    } catch {
      // lanjut ke Ollama
    }
  }

  // Fallback Ollama
  if (ollamaKey) {
    try {
      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), WEB_SEARCH_TIMEOUT);
      const resp = await fetch(OLLAMA_API, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${ollamaKey}`,
        },
        body: buildOllamaQuery(query, { includeDomains, maxResults }),
        signal: controller.signal,
      });
      clearTimeout(timeout);
      if (resp.ok) {
        const data = await resp.json();
        return parseOllamaResponse(data);
      }
    } catch {
      // kedua provider gagal → array kosong
    }
  }

  return [];
}

function hostnameFromUrl(url: string): string {
  try {
    return new URL(url).hostname.replace(/^www\./, "");
  } catch {
    const m = url.match(/^https?:\/\/([^/]+)/i);
    return m ? m[1].replace(/^www\./, "") : "";
  }
}
