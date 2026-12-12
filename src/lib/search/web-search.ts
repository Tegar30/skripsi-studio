/**
 * Pencarian web gratis: SEARXNG opsional, lalu DuckDuckGo HTML.
 * Hasil kosong sah dibedakan dari kegagalan agar cache tidak menyimpan outage.
 */

import type { NormalizedSource, SearchOutcome, SourceCategory } from "./types";

const DUCKDUCKGO_HTML = "https://html.duckduckgo.com/html/";
const DUCKDUCKGO_LITE = "https://lite.duckduckgo.com/lite/";
const DEFAULT_TIMEOUT_MS = 6_000;
const USER_AGENT =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36";

export type WebSearchOptions = {
  signal?: AbortSignal;
  timeoutMs?: number;
  maxResults?: number;
};

function decodeEntities(value: string): string {
  const named: Record<string, string> = {
    amp: "&",
    quot: '"',
    apos: "'",
    lt: "<",
    gt: ">",
    nbsp: " ",
  };
  return value
    .replace(/&#(\d+);/g, (_, code: string) =>
      String.fromCodePoint(Number(code))
    )
    .replace(/&#x([\da-f]+);/gi, (_, code: string) =>
      String.fromCodePoint(parseInt(code, 16))
    )
    .replace(/&([a-z]+);/gi, (match, name: string) =>
      Object.hasOwn(named, name.toLowerCase())
        ? named[name.toLowerCase()]
        : match
    );
}

function cleanHtmlText(value: string): string {
  return decodeEntities(value.replace(/<[^>]*>/g, " "))
    .replace(/\s+/g, " ")
    .trim();
}

function hostnameFromUrl(url: string): string {
  try {
    return new URL(url).hostname.replace(/^www\./, "");
  } catch {
    return "";
  }
}

function makeSource(
  item: { title: string; url: string; snippet?: string },
  category: SourceCategory
): NormalizedSource | null {
  const title = cleanHtmlText(item.title);
  const url = decodeDuckDuckGoUrl(item.url);
  if (!title || !url) return null;
  return {
    category,
    title,
    url,
    year: null,
    sourceName: hostnameFromUrl(url),
    sourceType: "web",
    snippet: cleanHtmlText(item.snippet ?? "").slice(0, 500),
  };
}

/** Ambil tujuan asli dari redirect DuckDuckGo; hanya HTTP(S). */
export function decodeDuckDuckGoUrl(href: string): string | null {
  try {
    const decoded = decodeEntities(href.trim());
    if (!decoded) return null;
    const parsed = new URL(decoded, "https://duckduckgo.com");
    const destination = parsed.searchParams.get("uddg") ?? decoded;
    const url = new URL(destination, "https://duckduckgo.com");
    return url.protocol === "http:" || url.protocol === "https:"
      ? url.toString()
      : null;
  } catch {
    return null;
  }
}

/** Parser kecil untuk elemen hasil DuckDuckGo, bukan parser HTML umum. */
export function parseDuckDuckGoHtml(
  html: string,
  category: SourceCategory
): SearchOutcome {
  if (
    /anomaly-modal|challenge-form|verify you are human|not a robot|captcha/i.test(
      html
    )
  ) {
    return { status: "error", sources: [], error: "Verifikasi bot DuckDuckGo" };
  }

  const sources: NormalizedSource[] = [];
  const anchors = [
    ...html.matchAll(
      /<a\b[^>]*class=["'][^"']*\bresult__a\b[^"']*["'][^>]*>([\s\S]*?)<\/a>/gi
    ),
  ];
  for (const anchor of anchors) {
    const openingTag = anchor[0].slice(0, anchor[0].indexOf(">") + 1);
    const href = openingTag.match(/\bhref=["']([^"']+)["']/i)?.[1] ?? "";
    const tail = html.slice(
      (anchor.index ?? 0) + anchor[0].length,
      (anchor.index ?? 0) + anchor[0].length + 4_000
    );
    const snippet = tail.match(
      /<([a-z0-9]+)\b[^>]*class=["'][^"']*\bresult__snippet\b[^"']*["'][^>]*>([\s\S]*?)<\/\1>/i
    )?.[2];
    const source = makeSource(
      { title: anchor[1], url: href, snippet },
      category
    );
    if (source) sources.push(source);
  }

  if (sources.length > 0) return { status: "ok", sources };
  if (
    /id=["']links["']|class=["'][^"']*no-results|class=["'][^"']*results/i.test(
      html
    )
  ) {
    return { status: "empty", sources: [] };
  }
  return {
    status: "error",
    sources: [],
    error: "Format hasil DuckDuckGo tidak dikenal",
  };
}

/** Parser defensif untuk markup tabel DuckDuckGo Lite. */
export function parseDuckDuckGoLite(
  html: string,
  category: SourceCategory
): SearchOutcome {
  if (
    /anomaly-modal|challenge-form|verify you are human|not a robot|captcha/i.test(
      html
    )
  ) {
    return {
      status: "error",
      sources: [],
      error: "Verifikasi bot DuckDuckGo Lite",
    };
  }
  const sources: NormalizedSource[] = [];
  for (const row of html.matchAll(/<tr\b[^>]*>([\s\S]*?)<\/tr>/gi)) {
    const cell = row[1];
    const anchor = cell.match(
      /<a\b[^>]*href=["']([^"']+)["'][^>]*>([\s\S]*?)<\/a>/i
    );
    if (!anchor) continue;
    const nextRow = html.slice(
      (row.index ?? 0) + row[0].length,
      (row.index ?? 0) + row[0].length + 2_000
    );
    const snippet = nextRow.match(
      /<td\b[^>]*class=["'][^"']*\bresult-snippet\b[^"']*["'][^>]*>([\s\S]*?)<\/td>/i
    )?.[1];
    const source = makeSource(
      { title: anchor[2], url: anchor[1], snippet },
      category
    );
    if (source) sources.push(source);
  }
  if (sources.length > 0) return { status: "ok", sources };
  return { status: "empty", sources: [] };
}

export function parseSearxngResponse(
  payload: unknown,
  category: SourceCategory
): SearchOutcome {
  if (!payload || typeof payload !== "object") {
    return {
      status: "error",
      sources: [],
      error: "Respons SEARXNG tidak valid",
    };
  }
  const results = (payload as { results?: unknown }).results;
  if (!Array.isArray(results)) {
    return { status: "error", sources: [], error: "Hasil SEARXNG bukan array" };
  }
  const sources = results
    .map((item) => {
      if (!item || typeof item !== "object") return null;
      const value = item as Record<string, unknown>;
      return makeSource(
        {
          title: String(value.title ?? ""),
          url: String(value.url ?? ""),
          snippet: String(value.content ?? value.snippet ?? ""),
        },
        category
      );
    })
    .filter((source): source is NormalizedSource => source !== null);
  return { status: sources.length > 0 ? "ok" : "empty", sources };
}

function errorOutcome(error: unknown): SearchOutcome {
  return {
    status: "error",
    sources: [],
    error: error instanceof Error ? error.message : String(error),
  };
}

async function fetchSearxng(
  baseUrl: string,
  query: string,
  category: SourceCategory,
  signal: AbortSignal
): Promise<SearchOutcome> {
  try {
    const url = new URL("/search", baseUrl);
    url.searchParams.set("q", query);
    url.searchParams.set("format", "json");
    const response = await fetch(url, {
      headers: { Accept: "application/json", "User-Agent": USER_AGENT },
      signal,
    });
    if (response.status === 429) {
      return { status: "rate_limited", sources: [], error: "SEARXNG HTTP 429" };
    }
    if (!response.ok) {
      return {
        status: "error",
        sources: [],
        error: `SEARXNG HTTP ${response.status}`,
      };
    }
    return parseSearxngResponse(await response.json(), category);
  } catch (error) {
    return errorOutcome(error);
  }
}

async function fetchDuckDuckGo(
  query: string,
  category: SourceCategory,
  signal: AbortSignal
): Promise<SearchOutcome> {
  try {
    const url = new URL(DUCKDUCKGO_HTML);
    url.searchParams.set("q", query);
    const response = await fetch(url, {
      headers: { Accept: "text/html", "User-Agent": USER_AGENT },
      signal,
    });
    if (response.status === 429) {
      return {
        status: "rate_limited",
        sources: [],
        error: "DuckDuckGo HTTP 429",
      };
    }
    if (!response.ok) {
      return {
        status: "error",
        sources: [],
        error: `DuckDuckGo HTTP ${response.status}`,
      };
    }
    return parseDuckDuckGoHtml(await response.text(), category);
  } catch (error) {
    return errorOutcome(error);
  }
}

async function fetchDuckDuckGoLite(
  query: string,
  category: SourceCategory,
  signal: AbortSignal
): Promise<SearchOutcome> {
  try {
    const url = new URL(DUCKDUCKGO_LITE);
    url.searchParams.set("q", query);
    const response = await fetch(url, {
      headers: { Accept: "text/html", "User-Agent": USER_AGENT },
      signal,
    });
    if (response.status === 429) {
      return {
        status: "rate_limited",
        sources: [],
        error: "DuckDuckGo Lite HTTP 429",
      };
    }
    if (!response.ok) {
      return {
        status: "error",
        sources: [],
        error: `DuckDuckGo Lite HTTP ${response.status}`,
      };
    }
    return parseDuckDuckGoLite(await response.text(), category);
  } catch (error) {
    return errorOutcome(error);
  }
}

/** HTML gagal/timeout/403/429/verifikasi bot → coba Lite selama belum abort. */
function shouldTryDuckDuckGoLite(outcome: SearchOutcome): boolean {
  return outcome.status !== "ok" && outcome.status !== "empty";
}

export async function searchWeb(
  query: string,
  category: SourceCategory,
  options: WebSearchOptions = {}
): Promise<SearchOutcome> {
  const controller = new AbortController();
  const abort = () => controller.abort(options.signal?.reason);
  if (options.signal?.aborted) abort();
  else options.signal?.addEventListener("abort", abort, { once: true });
  const timeout = setTimeout(
    () => controller.abort(new Error("Web search timeout")),
    Math.max(1, options.timeoutMs ?? DEFAULT_TIMEOUT_MS)
  );

  try {
    const baseUrl = process.env.SEARXNG_BASE_URL?.trim();
    if (baseUrl) {
      const searxng = await fetchSearxng(
        baseUrl,
        query,
        category,
        controller.signal
      );
      if (searxng.status === "ok" || searxng.status === "empty") {
        searxng.sources = searxng.sources.slice(0, options.maxResults ?? 10);
        return searxng;
      }
    }
    const duckduckgo = await fetchDuckDuckGo(
      query,
      category,
      controller.signal
    );
    let outcome = duckduckgo;
    if (shouldTryDuckDuckGoLite(duckduckgo) && !controller.signal.aborted) {
      const lite = await fetchDuckDuckGoLite(
        query,
        category,
        controller.signal
      );
      if (lite.status === "ok" || lite.status === "empty") outcome = lite;
    }
    outcome.sources = outcome.sources.slice(0, options.maxResults ?? 10);
    return outcome;
  } finally {
    clearTimeout(timeout);
    options.signal?.removeEventListener("abort", abort);
  }
}
