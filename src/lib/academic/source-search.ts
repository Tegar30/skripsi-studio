export interface OpenAlexWork {
  id: string;
  doi?: string;
  title?: string;
  display_name: string;
  publication_year: number;
  type?: string;
  authorships: { author: { display_name: string } }[];
  primary_location?: { source?: { display_name?: string } };
  open_access?: { is_oa: boolean; url?: string };
  cited_by_count: number;
  abstract_inverted_index?: Record<string, number[]>;
}

export interface SourceSearchOptions {
  minYear?: number;
  language?: string;
  sourceType?: string;
  limit?: number;
  signal?: AbortSignal;
  timeoutMs?: number;
}

export interface SourceSearchResult {
  title: string;
  authors: string[];
  year: number | null;
  journal?: string;
  doi?: string;
  url?: string;
  sourceType: "journal" | "book" | "web";
  snippet: string;
  verified: boolean;
}

const OPENALEX_API = "https://api.openalex.org/works";
const CROSSREF_API = "https://api.crossref.org/works";
const SOURCE_SEARCH_TIMEOUT_MS = 15_000;
const USER_AGENT = "skripsi-studio/0.1 (academic-source-search)";

function requestSignal(options: SourceSearchOptions): AbortSignal {
  const timeout = AbortSignal.timeout(
    Math.max(1, options.timeoutMs ?? SOURCE_SEARCH_TIMEOUT_MS)
  );
  return options.signal ? AbortSignal.any([options.signal, timeout]) : timeout;
}

/**
 * URL OpenAlex murni (tanpa I/O) agar bisa diuji.
 * `api_key` hanya ditambahkan bila tersedia; tanpa key OpenAlex tetap jalan
 * dengan anggaran gratis bersama per IP.
 */
export function buildOpenAlexUrl(
  query: string,
  options: {
    minYear?: number;
    language?: string;
    limit?: number;
    apiKey?: string;
  } = {}
): string {
  const { minYear, limit = 5, language, apiKey } = options;
  const filters = ["has_abstract:true"];
  if (minYear) filters.push(`from_publication_date:${minYear}-01-01`);
  if (language === "Indonesia") filters.push("language:id");
  if (language === "Inggris") filters.push("language:en");
  const params = new URLSearchParams({
    filter: filters.join(","),
    search: query,
    "per-page": String(limit),
  });
  const key = (apiKey ?? "").trim();
  if (key) params.set("api_key", key);
  return `${OPENALEX_API}?${params.toString()}`;
}

export function normalizeDoi(raw?: string | null): string | undefined {
  if (!raw || typeof raw !== "string") return undefined;
  const cleaned = raw
    .trim()
    .replace(/^https?:\/\/(?:dx\.)?doi\.org\//i, "")
    .replace(/^doi:\s*/i, "")
    .trim()
    .toLowerCase();
  return cleaned || undefined;
}

function reconstructAbstract(inverted?: Record<string, number[]>): string {
  if (!inverted) return "";
  const words: string[] = [];
  for (const [word, positions] of Object.entries(inverted)) {
    for (const pos of positions) words[pos] = word;
  }
  return words.filter(Boolean).join(" ");
}

function mapOpenAlexType(type?: string): "journal" | "book" | "web" {
  if (!type) return "web";
  if (type.includes("journal") || type.includes("article")) return "journal";
  if (type.includes("book")) return "book";
  return "web";
}

export async function searchOpenAlex(
  query: string,
  options: SourceSearchOptions = {}
): Promise<SourceSearchResult[]> {
  const { minYear, limit = 5, language, sourceType } = options;
  const url = buildOpenAlexUrl(query, {
    minYear,
    language,
    limit,
    apiKey: process.env.OPENALEX_API_KEY,
  });

  try {
    const response = await fetch(url, {
      headers: { Accept: "application/json", "User-Agent": USER_AGENT },
      signal: requestSignal(options),
    });
    if (!response.ok) {
      throw new Error(`OpenAlex HTTP ${response.status}`);
    }
    const data = await response.json();
    const works: OpenAlexWork[] = data.results || [];

    let results = works.map((work) => {
      const doi = normalizeDoi(work.doi);
      return {
        title: work.display_name || work.title || "Tanpa judul",
        authors:
          work.authorships
            ?.map((a) => a.author?.display_name)
            .filter(Boolean) || [],
        year:
          typeof work.publication_year === "number" && work.publication_year > 0
            ? work.publication_year
            : null,
        journal: work.primary_location?.source?.display_name,
        doi,
        url:
          work.open_access?.url || (doi ? `https://doi.org/${doi}` : undefined),
        sourceType: mapOpenAlexType(work.type),
        snippet:
          reconstructAbstract(work.abstract_inverted_index).slice(0, 1000) ||
          work.display_name,
        verified: true as const,
      };
    });

    if (sourceType === "Jurnal")
      results = results.filter((r) => r.sourceType === "journal");
    if (sourceType === "Buku")
      results = results.filter((r) => r.sourceType === "book");

    return results.slice(0, limit);
  } catch (error) {
    console.error("OpenAlex search error:", error);
    throw error;
  }
}

let crossrefCooldownUntil = 0;

export async function searchCrossref(
  query: string,
  options: SourceSearchOptions = {}
): Promise<SourceSearchResult[]> {
  if (Date.now() < crossrefCooldownUntil) return [];
  const { minYear, limit = 5 } = options;
  const params = new URLSearchParams({
    query,
    rows: String(limit),
    select: "title,author,issued,DOI,URL,container-title,abstract,type",
  });
  if (minYear) params.set("filter", `from-pub-date:${minYear}-01-01`);

  try {
    const response = await fetch(`${CROSSREF_API}?${params.toString()}`, {
      headers: {
        Accept: "application/json",
        "User-Agent": USER_AGENT,
      },
      signal: requestSignal(options),
    });
    if (!response.ok) {
      if (response.status === 429) {
        crossrefCooldownUntil = Date.now() + 60_000;
      }
      console.warn("Crossref request failed:", response.status);
      throw new Error(`Crossref HTTP ${response.status}`);
    }
    const data = await response.json();
    const items: Record<string, unknown>[] = data.message?.items || [];

    let results = items.map((item) => {
      const titleArr = item.title as string[] | undefined;
      const authors =
        (item.author as Array<{ given?: string; family?: string }>)
          ?.map((a) => [a.given, a.family].filter(Boolean).join(" "))
          .filter(Boolean) || [];
      const issued = item.issued as { "date-parts"?: number[][] } | undefined;
      const issuedYear = issued?.["date-parts"]?.[0]?.[0];
      const year =
        typeof issuedYear === "number" && issuedYear > 0 ? issuedYear : null;
      const container = item["container-title"] as string[] | undefined;
      const doi = normalizeDoi(item.DOI as string | undefined);
      const abstract = String(item.abstract || "")
        .replace(/<[^>]+>/g, "")
        .trim();
      return {
        title: (titleArr?.[0] || "Tanpa judul").slice(0, 500),
        authors,
        year,
        journal: container?.[0],
        doi,
        url:
          (item.URL as string) || (doi ? `https://doi.org/${doi}` : undefined),
        sourceType: ((item.type as string) || "").includes("book")
          ? ("book" as const)
          : ("journal" as const),
        snippet: abstract.slice(0, 1000) || titleArr?.[0] || "",
        verified: true as const,
      };
    });

    if (options.sourceType === "Jurnal")
      results = results.filter((r) => r.sourceType === "journal");
    if (options.sourceType === "Buku")
      results = results.filter((r) => r.sourceType === "book");
    return results.slice(0, limit);
  } catch (error) {
    console.error("Crossref search error:", error);
    throw error;
  }
}

function normalizeKey(text: string): string {
  return text
    .toLowerCase()
    .replace(/[^a-z0-9]/g, "")
    .slice(0, 200);
}

/** Prioritaskan OpenAlex; panggil Crossref hanya sebagai cadangan jika hasil masih kurang. */
export async function searchAcademicSources(
  query: string,
  options: SourceSearchOptions = {}
): Promise<SourceSearchResult[]> {
  const limit = options.limit ?? 8;
  const perSource = Math.ceil(limit * 1.5);
  let openAlex: SourceSearchResult[] = [];
  let crossref: SourceSearchResult[] = [];
  let transportError: unknown;
  try {
    openAlex = await searchOpenAlex(query, { ...options, limit: perSource });
  } catch (error) {
    transportError = error;
  }
  if (openAlex.length < limit) {
    try {
      crossref = await searchCrossref(query, { ...options, limit: perSource });
    } catch (error) {
      transportError ??= error;
    }
  }

  const seen = new Set<string>();
  const merged: SourceSearchResult[] = [];
  for (const result of [...openAlex, ...crossref]) {
    const normalizedDoi = normalizeDoi(result.doi);
    const key = normalizedDoi
      ? normalizeKey(normalizedDoi)
      : normalizeKey(result.title);
    if (!key || seen.has(key)) continue;
    seen.add(key);
    merged.push(result);
    if (merged.length >= limit) break;
  }
  if (merged.length === 0 && transportError) throw transportError;
  return merged;
}
