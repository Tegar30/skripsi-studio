/**
 * Provider BMKG (cuaca/iklim/bencana).
 * Validasi regionCode sebelum request; kode BPS default (0000) tidak valid
 * untuk parameter adm4 BMKG → return null agar router fallback ke web-search.
 * Probe 11 Des 2026: api.bmkg.go.id + data.bmkg.go.id → 403 dari IP datacenter.
 * Fungsi pure untuk diuji; pemanggil tangani error HTTP.
 */

import type { NormalizedSource, SourceCategory } from "./types";

const BMKG_API = "https://api.bmkg.go.id/v1";

export type BmkgOptions = {
  regionCode?: string;
  limit?: number;
};

/** Validasi format regionCode BMKG (adm4): "14.71.01.1001" (4 segmen, 12 digit + titik). */
export function isValidBmkgRegionCode(code?: string): boolean {
  if (!code) return false;
  return /^\d{2}\.\d{2}\.\d{2}\.\d{4}$/.test(code.trim());
}

/** Bangun URL BMKG; return null bila regionCode tidak valid. */
export function buildBmkgUrl(
  query: string,
  options: BmkgOptions = {}
): string | null {
  const { regionCode, limit = 10 } = options;
  if (!isValidBmkgRegionCode(regionCode)) return null;

  const params = new URLSearchParams({
    q: query,
    adm4: regionCode!.trim(),
    limit: String(limit),
  });
  return `${BMKG_API}/publikasi/teks?${params.toString()}`;
}

/** Parse respons BMKG JSON ke NormalizedSource[]. */
export function parseBmkgResponse(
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
        category: "bmkg",
        title,
        url: link,
        year,
        sourceName: "BMKG",
        snippet: description.slice(0, 500),
        regionCode: regionCode?.trim(),
      };
    })
    .filter((s): s is NormalizedSource => s !== null);
}

/** Cari info BMKG; return [] bila regionCode tidak valid/gagal. */
export async function searchBmkg(
  query: string,
  options: BmkgOptions = {}
): Promise<NormalizedSource[]> {
  const url = buildBmkgUrl(query, options);
  if (!url) return [];

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 8_000);
  try {
    const resp = await fetch(url, { signal: controller.signal });
    if (!resp.ok) return [];
    const data = await resp.json();
    return parseBmkgResponse(data, options.regionCode);
  } catch {
    return [];
  } finally {
    clearTimeout(timeout);
  }
}
