export interface OpenAlexWork {
  id: string;
  doi?: string;
  title: string;
  display_name: string;
  publication_year: number;
  authorships: { author: { display_name: string } }[];
  host_venue?: { display_name: string };
  open_access?: { is_oa: boolean; url?: string };
  cited_by_count: number;
}

export interface SourceSearchResult {
  title: string;
  authors: string[];
  year: number;
  doi?: string;
  url?: string;
  sourceType: "journal" | "book" | "web";
  snippet: string;
  verified: boolean;
}

const OPENALEX_API = "https://api.openalex.org/works";

export async function searchOpenAlex(
  query: string,
  { limit = 5 }: { limit?: number } = {}
): Promise<SourceSearchResult[]> {
  const encoded = encodeURIComponent(query);
  const url = `${OPENALEX_API}?filter=has_abstract:true&search=${encoded}&per-page=${limit}&sort=cited_by_count:desc`;

  try {
    const response = await fetch(url, { headers: { Accept: "application/json" } });
    if (!response.ok) {
      console.warn("OpenAlex request failed:", response.status);
      return [];
    }
    const data = await response.json();
    const works: OpenAlexWork[] = data.results || [];

    return works.map((work) => ({
      title: work.display_name,
      authors: work.authorships?.map((a) => a.author?.display_name).filter(Boolean) || [],
      year: work.publication_year || new Date().getFullYear(),
      doi: work.doi,
      url: work.open_access?.url || (work.doi ? `https://doi.org/${work.doi}` : undefined),
      sourceType: work.host_venue ? "journal" : "web",
      snippet: work.display_name,
      verified: true,
    }));
  } catch (error) {
    console.error("OpenAlex search error:", error);
    return [];
  }
}

/**
 * Determines whether to skip Google Search Grounding based on provider type.
 * Spec: skip grounding and use OpenAlex only if active provider is openai_compatible.
 */
export function shouldUseOpenAlexOnly(providerType: string): boolean {
  return providerType === "openai_compatible";
}