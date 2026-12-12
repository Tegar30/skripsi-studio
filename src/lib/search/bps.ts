/**
 * Provider BPS (Badan Pusat Statistik).
 * WebAPI opsional; pencarian situs resmi menjadi fallback gratis.
 */

import type { NormalizedSource, SearchOutcome } from "./types";
import { searchWeb } from "./web-search";

const BPS_API = "https://webapi.bps.go.id/v1";
const BPS_IDENTITY = "Badan Pusat Statistik (BPS)";

export type BpsOptions = {
  regionCode?: string;
  limit?: number;
  apiKey?: string;
  signal?: AbortSignal;
  timeoutMs?: number;
};

/** Bangun URL BPS; return null bila apiKey tidak ada (opsional: biarkan caller handle). */
export function buildBpsUrl(
  query: string,
  options: BpsOptions = {}
): string | null {
  const { regionCode, limit = 10, apiKey } = options;
  if (!apiKey?.trim()) return null;

  const params = new URLSearchParams({
    q: query,
    key: apiKey.trim(),
    limit: String(limit),
  });
  if (regionCode?.trim()) {
    params.set("region", regionCode.trim());
  }
  return `${BPS_API}/search?${params.toString()}`;
}

/** Parse respons BPS JSON ke NormalizedSource[]. */
export function parseBpsResponse(
  resp: unknown,
  regionCode?: string
): NormalizedSource[] {
  if (!resp || typeof resp !== "object") return [];
  const data = (resp as { data?: unknown }).data;
  if (!Array.isArray(data)) return [];

  return data
    .map((item): NormalizedSource | null => {
      if (!item || typeof item !== "object") return null;
      const obj = item as Record<string, unknown>;
      const title = String(obj.title ?? obj.judul ?? "").trim();
      const link = String(obj.link ?? obj.url ?? "").trim();
      const pubDateRaw = String(
        obj.pubDate ?? obj.publishedAt ?? obj.tanggal ?? ""
      ).trim();
      const description = String(obj.description ?? obj.deskripsi ?? "").trim();

      if (!title || !link) return null;

      let year: number | null = null;
      if (pubDateRaw) {
        const d = new Date(pubDateRaw);
        if (!isNaN(d.getTime())) year = d.getFullYear();
      }

      return {
        category: "bps",
        title,
        url: link,
        year,
        sourceName: "Badan Pusat Statistik",
        snippet: description.slice(0, 500),
        regionCode: regionCode?.trim(),
      };
    })
    .filter((s): s is NormalizedSource => s !== null);
}

function normalizeFallback(outcome: SearchOutcome): SearchOutcome {
  return {
    ...outcome,
    sources: outcome.sources.map((source) => {
      const match = `${source.title} ${source.snippet ?? ""}`.match(
        /\b(?:19|20)\d{2}\b/
      );
      const year = match ? Number(match[0]) : null;
      return {
        ...source,
        year: year && year <= new Date().getFullYear() + 1 ? year : null,
        authors: [BPS_IDENTITY],
        sourceName: BPS_IDENTITY,
      };
    }),
  };
}

function combineOutcomes(
  primary: SearchOutcome,
  fallback: SearchOutcome
): SearchOutcome {
  if (fallback.status === "ok" || primary.status === "empty") return fallback;
  return {
    status:
      primary.status === "rate_limited" || fallback.status === "rate_limited"
        ? "rate_limited"
        : "error",
    sources: [],
    error: fallback.error ?? primary.error,
  };
}

/** Cari data BPS melalui API opsional, lalu situs resmi bila perlu. */
export async function searchBps(
  query: string,
  options: BpsOptions = {}
): Promise<SearchOutcome> {
  const limit = options.limit ?? 10;
  const timeoutMs = options.timeoutMs ?? 6_000;
  const deadline = Date.now() + timeoutMs;
  const timeout = AbortSignal.timeout(Math.max(1, timeoutMs));
  const signal = options.signal
    ? AbortSignal.any([options.signal, timeout])
    : timeout;
  const url = buildBpsUrl(query, {
    ...options,
    apiKey: options.apiKey ?? process.env.BPS_API_KEY,
  });
  let primary: SearchOutcome = { status: "empty", sources: [] };

  if (url) {
    try {
      const response = await fetch(url, { signal });
      if (response.status === 429) {
        primary = {
          status: "rate_limited",
          sources: [],
          error: "BPS HTTP 429",
        };
      } else if (!response.ok) {
        primary = {
          status: "error",
          sources: [],
          error: `BPS HTTP ${response.status}`,
        };
      } else {
        const sources = parseBpsResponse(
          await response.json(),
          options.regionCode
        ).slice(0, limit);
        primary = { status: sources.length > 0 ? "ok" : "empty", sources };
        if (sources.length > 0) return primary;
      }
    } catch (error) {
      primary = {
        status: "error",
        sources: [],
        error: error instanceof Error ? error.message : String(error),
      };
    }
  }

  const remaining = deadline - Date.now();
  if (signal.aborted || remaining <= 0) {
    return { status: "error", sources: [], error: "BPS search timeout" };
  }
  const fallback = normalizeFallback(
    await searchWeb(`${query} site:bps.go.id`, "bps", {
      signal,
      timeoutMs: remaining,
      maxResults: limit,
    })
  );
  if (fallback.status === "error") {
    fallback.error = `Pencarian web BPS gagal: ${fallback.error ?? "tidak diketahui"}`;
  }
  return url ? combineOutcomes(primary, fallback) : fallback;
}
