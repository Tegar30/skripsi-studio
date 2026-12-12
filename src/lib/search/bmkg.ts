/** Provider BMKG dengan peta adm4 resmi dan fallback situs resmi. */

import type { NormalizedSource, SearchOutcome } from "./types";
import { searchWeb } from "./web-search";

const BMKG_API = "https://api.bmkg.go.id/v1";
const BMKG_FORECAST_API = "https://api.bmkg.go.id/publik/prakiraan-cuaca";

/** Kode diverifikasi terhadap lokasi pada respons API publik BMKG, 11 Des 2026. */
const BMKG_REGIONS = {
  "Banda Aceh": "11.71.01.2001",
  Medan: "12.71.01.1001",
  Padang: "13.71.01.1001",
  Pekanbaru: "14.71.01.1002",
  Tanjungpinang: "21.72.01.1001",
  Jambi: "15.71.01.1001",
  Palembang: "16.71.01.1001",
  Bengkulu: "17.71.01.1001",
  "Bandar Lampung": "18.71.01.1003",
  Pangkalpinang: "19.71.01.1004",
  Serang: "36.73.01.1001",
  Jakarta: "31.71.01.1001",
  Bandung: "32.73.01.1001",
  Semarang: "33.74.01.1001",
  Yogyakarta: "34.71.01.1001",
  Surabaya: "35.78.01.1001",
  Denpasar: "51.71.01.1001",
  Mataram: "52.71.01.1004",
  Kupang: "53.71.01.1001",
  Pontianak: "61.71.01.1002",
  Palangkaraya: "62.71.01.1001",
  Banjarbaru: "63.72.03.1001",
  Samarinda: "64.72.01.1001",
  "Tanjung Selor": "65.01.05.1001",
  Manado: "71.71.01.1001",
  Gorontalo: "75.71.01.1001",
  Palu: "72.71.01.1004",
  Mamuju: "76.02.02.1001",
  Makassar: "73.71.01.1001",
  Kendari: "74.71.01.1005",
  Ambon: "81.71.01.1006",
  // Prakiraan Sofifi belum tersedia; gunakan adm4 Oba Tengah terdekat yang aktif.
  Sofifi: "82.72.06.1001",
  Jayapura: "91.71.01.1001",
  Manokwari: "92.02.12.1004",
  Sorong: "96.71.01.1001",
  Nabire: "94.01.01.1001",
  Wamena: "95.01.01.1001",
  Merauke: "93.01.01.1002",
  Batam: "21.71.02.1001",
  Depok: "32.76.03.1001",
  Bekasi: "32.75.01.1001",
  Tangerang: "36.71.01.1001",
  "Tangerang Selatan": "36.74.01.1001",
  Bogor: "32.71.01.1001",
  Surakarta: "33.72.01.1001",
  Banjarmasin: "63.71.01.1001",
  Balikpapan: "64.71.01.1001",
} satisfies Record<string, string>;

export type BmkgOptions = {
  location?: string;
  regionCode?: string;
  limit?: number;
  signal?: AbortSignal;
  timeoutMs?: number;
};

export type BmkgRegion = { name: string; adm4: string };

function normalizeRegionName(value: string): string {
  return value
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/\b(?:kota|kabupaten|kab|provinsi|dki|diy)\b/g, " ")
    .replace(/[^a-z0-9]+/g, " ")
    .trim()
    .replace(/\s+/g, " ");
}

const REGION_BY_NAME = new Map<string, BmkgRegion>();
for (const [name, adm4] of Object.entries(BMKG_REGIONS)) {
  REGION_BY_NAME.set(normalizeRegionName(name), { name, adm4 });
}
for (const [alias, name] of Object.entries({
  "jakarta pusat": "Jakarta",
  jogja: "Yogyakarta",
  "palangka raya": "Palangkaraya",
  "pangkal pinang": "Pangkalpinang",
  solo: "Surakarta",
  tangsel: "Tangerang Selatan",
  "tanjung pinang": "Tanjungpinang",
})) {
  const region = REGION_BY_NAME.get(normalizeRegionName(name));
  if (region) REGION_BY_NAME.set(normalizeRegionName(alias), region);
}

function regionFromName(value?: string): BmkgRegion | null {
  if (!value?.trim()) return null;
  for (const part of value.split(",")) {
    const region = REGION_BY_NAME.get(normalizeRegionName(part));
    if (region) return region;
  }
  return null;
}

/** Location lebih utama; kode planner hanya diterima bila dimiliki peta. */
export function resolveBmkgRegion(
  location?: string,
  regionCode?: string
): BmkgRegion | null {
  const fromLocation = regionFromName(location);
  if (fromLocation) return fromLocation;
  const code = regionCode?.trim();
  if (code && isValidBmkgRegionCode(code)) {
    const entry = Object.entries(BMKG_REGIONS).find(
      ([, adm4]) => adm4 === code
    );
    if (entry) return { name: entry[0], adm4: entry[1] };
  }
  return regionFromName(regionCode);
}

/** Validasi format regionCode BMKG (adm4): "14.71.01.1001". */
export function isValidBmkgRegionCode(code?: string): boolean {
  if (!code) return false;
  return /^\d{2}\.\d{2}\.\d{2}\.\d{4}$/.test(code.trim());
}

/** URL publikasi lama dipertahankan untuk kompatibilitas parser/consumer. */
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

/** Parse respons publikasi BMKG JSON ke NormalizedSource[]. */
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

function parseForecastResponse(
  payload: unknown,
  region: BmkgRegion
): NormalizedSource[] {
  if (!payload || typeof payload !== "object") return [];
  const data = (payload as { data?: unknown }).data;
  if (!Array.isArray(data) || !data[0] || typeof data[0] !== "object")
    return [];
  const entry = data[0] as {
    lokasi?: Record<string, unknown>;
    cuaca?: unknown;
  };
  if (!entry.lokasi || !Array.isArray(entry.cuaca)) return [];
  const forecast = entry.cuaca
    .flat()
    .find((item): item is Record<string, unknown> =>
      Boolean(item && typeof item === "object")
    );
  if (!forecast) return [];

  const desa = String(entry.lokasi.desa ?? region.name).trim();
  const kecamatan = String(entry.lokasi.kecamatan ?? "").trim();
  const kotkab = String(entry.lokasi.kotkab ?? "").trim();
  const localDatetime = String(
    forecast.local_datetime ?? forecast.datetime ?? ""
  ).trim();
  const weather = String(forecast.weather_desc ?? "").trim();
  const temperature = String(forecast.t ?? "").trim();
  const humidity = String(forecast.hu ?? "").trim();
  const year = Number(localDatetime.slice(0, 4));

  return [
    {
      category: "bmkg",
      title: `Prakiraan Cuaca ${[desa, kecamatan, kotkab].filter(Boolean).join(", ")}`,
      url: `https://www.bmkg.go.id/cuaca/prakiraan-cuaca/${region.adm4}`,
      year: Number.isInteger(year) && year > 1900 ? year : null,
      authors: ["BMKG"],
      sourceName: "BMKG",
      sourceType: "web",
      snippet:
        `${localDatetime}: ${weather}, suhu ${temperature}°C, kelembapan ${humidity}%.`.slice(
          0,
          500
        ),
      regionCode: region.adm4,
    },
  ];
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

async function fallbackBmkg(
  query: string,
  location: string | undefined,
  signal: AbortSignal,
  timeoutMs: number,
  limit: number
): Promise<SearchOutcome> {
  const place = location?.trim();
  const outcome = await searchWeb(
    `${query}${place ? ` ${place}` : ""} site:bmkg.go.id`,
    "bmkg",
    { signal, timeoutMs, maxResults: limit }
  );
  return {
    ...outcome,
    sources: outcome.sources.map((source) => ({
      ...source,
      authors: ["BMKG"],
      sourceName: "BMKG",
    })),
  };
}

/** Cari prakiraan BMKG untuk wilayah yang dikenali, lalu fallback web. */
export async function searchBmkg(
  query: string,
  options: BmkgOptions = {}
): Promise<SearchOutcome> {
  const limit = options.limit ?? 10;
  const timeoutMs = options.timeoutMs ?? 6_000;
  const deadline = Date.now() + timeoutMs;
  const timeout = AbortSignal.timeout(Math.max(1, timeoutMs));
  const signal = options.signal
    ? AbortSignal.any([options.signal, timeout])
    : timeout;
  const region = resolveBmkgRegion(options.location, options.regionCode);
  let primary: SearchOutcome = { status: "empty", sources: [] };

  if (region) {
    try {
      const response = await fetch(
        `${BMKG_FORECAST_API}?adm4=${encodeURIComponent(region.adm4)}`,
        { headers: { Accept: "application/json" }, signal }
      );
      if (response.status === 429) {
        primary = {
          status: "rate_limited",
          sources: [],
          error: "BMKG HTTP 429",
        };
      } else if (!response.ok) {
        primary = {
          status: "error",
          sources: [],
          error: `BMKG HTTP ${response.status}`,
        };
      } else {
        const sources = parseForecastResponse(await response.json(), region);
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
    return { status: "error", sources: [], error: "BMKG search timeout" };
  }
  const fallback = await fallbackBmkg(
    query,
    region?.name ?? options.location,
    signal,
    remaining,
    limit
  );
  return region ? combineOutcomes(primary, fallback) : fallback;
}
