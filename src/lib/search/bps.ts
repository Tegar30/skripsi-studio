/**
 * Provider BPS (Badan Pusat Statistik).
 * API webapi.bps.go.id memerlukan kunci (Probe 11 Des 2026: 401 tanpa key).
 * Fungsi pure untuk diuji; pemanggil tangani HTTP.
 */

import type { NormalizedSource, SourceCategory } from "./types";

const BPS_API = "https://webapi.bps.go.id/v1";

export type BpsOptions = {
  regionCode?: string;
  limit?: number;
  apiKey?: string;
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

/** Cari data BPS; return [] bila kunci kosong/gagal. */
export async function searchBps(
  query: string,
  options: BpsOptions = {}
): Promise<NormalizedSource[]> {
  const url = buildBpsUrl(query, {
    ...options,
    apiKey: options.apiKey ?? process.env.BPS_API_KEY,
  });
  if (!url) return [];

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 8_000);
  try {
    const resp = await fetch(url, { signal: controller.signal });
    if (!resp.ok) return [];
    const data = await resp.json();
    return parseBpsResponse(data, options.regionCode);
  } catch {
    return [];
  } finally {
    clearTimeout(timeout);
  }
}
