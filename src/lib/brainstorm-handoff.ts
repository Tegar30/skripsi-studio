import { normalizeResearchBlueprint, type ResearchBlueprint } from "./research-blueprint";

export interface BrainstormHandoffSource {
  title: string;
  authors: string[];
  year: number;
  journal?: string;
  doi?: string;
  url?: string;
  snippet?: string;
}

export interface BrainstormHandoffPackage {
  title: string;
  description: string;
  topic: string;
  field: string;
  location: string;
  method: string;
  sources: BrainstormHandoffSource[];
}

export const BRAINSTORM_HANDOFF_KEY = "skripsi_brainstorm_handoff";

function asStr(val: unknown): string {
  return typeof val === "string" ? val.trim() : "";
}

function normalizeSources(raw: unknown): BrainstormHandoffSource[] {
  if (!Array.isArray(raw)) return [];
  const out: BrainstormHandoffSource[] = [];
  for (const item of raw) {
    if (!item || typeof item !== "object") continue;
    const obj = item as Record<string, unknown>;
    const title = asStr(obj.title);
    if (!title) continue;
    const authors = Array.isArray(obj.authors)
      ? obj.authors.map((a) => asStr(a)).filter(Boolean)
      : [];
    const year = typeof obj.year === "number" && Number.isFinite(obj.year) ? obj.year : new Date().getFullYear();
    out.push({
      title,
      authors,
      year,
      journal: asStr(obj.journal) || undefined,
      doi: asStr(obj.doi) || undefined,
      url: asStr(obj.url) || undefined,
      snippet: asStr(obj.snippet) || undefined,
    });
  }
  return out.slice(0, 15);
}

export function serializeBrainstormHandoff(pkg: BrainstormHandoffPackage): string {
  return JSON.stringify({
    title: asStr(pkg.title),
    description: asStr(pkg.description),
    topic: asStr(pkg.topic),
    field: asStr(pkg.field),
    location: asStr(pkg.location),
    method: asStr(pkg.method),
    sources: normalizeSources(pkg.sources),
  });
}

export function deserializeBrainstormHandoff(
  raw: string | null | undefined,
  queryFallback?: { title?: string | null; method?: string | null }
): BrainstormHandoffPackage | null {
  if (raw && typeof raw === "string") {
    try {
      const parsed = JSON.parse(raw) as Record<string, unknown>;
      const title = asStr(parsed.title) || asStr(queryFallback?.title);
      if (title) {
        return {
          title,
          description: asStr(parsed.description),
          topic: asStr(parsed.topic),
          field: asStr(parsed.field),
          location: asStr(parsed.location),
          method: asStr(parsed.method) || asStr(queryFallback?.method),
          sources: normalizeSources(parsed.sources),
        };
      }
    } catch {
      // Fallback ke queryFallback di bawah
    }
  }

  const fbTitle = asStr(queryFallback?.title);
  if (!fbTitle) return null;

  return {
    title: fbTitle,
    description: "",
    topic: "",
    field: "",
    location: "",
    method: asStr(queryFallback?.method),
    sources: [],
  };
}

export function seedBlueprintFromHandoff(pkg: BrainstormHandoffPackage): ResearchBlueprint {
  return normalizeResearchBlueprint(
    {
      topik: asStr(pkg.topic) || asStr(pkg.title),
      latarBelakangSingkat: asStr(pkg.description),
      objekLokasi: asStr(pkg.location),
      metodePenelitian: asStr(pkg.method),
    },
    asStr(pkg.method)
  );
}

export function saveBrainstormHandoff(pkg: BrainstormHandoffPackage): void {
  if (typeof window === "undefined") return;
  try {
    window.sessionStorage.setItem(BRAINSTORM_HANDOFF_KEY, serializeBrainstormHandoff(pkg));
  } catch {
    // Abaikan jika sessionStorage penuh atau diblokir
  }
}

export function consumeBrainstormHandoff(
  queryFallback?: { title?: string | null; method?: string | null }
): BrainstormHandoffPackage | null {
  let raw: string | null = null;
  if (typeof window !== "undefined") {
    try {
      raw = window.sessionStorage.getItem(BRAINSTORM_HANDOFF_KEY);
      if (raw !== null) {
        window.sessionStorage.removeItem(BRAINSTORM_HANDOFF_KEY);
      }
    } catch {
      raw = null;
    }
  }
  return deserializeBrainstormHandoff(raw, queryFallback);
}
