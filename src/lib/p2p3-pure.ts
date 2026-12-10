/** Pure helpers for P2/P3 features: version history, find & replace, citation insertion, rate limiting. */

export interface ProjectVersion {
  id: string;
  createdAt: string;
  label: string;
  /** Serialized full project (Project JSON). ponytail: localStorage only, cap N. */
  snapshot: string;
}

export const MAX_VERSIONS = 10;

export function makeVersion(
  snapshot: string,
  now: string,
  label = "Tersimpan otomatis"
): ProjectVersion {
  return {
    id: `v-${now.replace(/[^0-9]/g, "").slice(0, 14)}-${snapshot.length}`,
    createdAt: now,
    label,
    snapshot,
  };
}

/** Newest first, capped; identical snapshot is kept once (no duplicate on re-save). */
export function prependVersion(
  versions: ProjectVersion[],
  version: ProjectVersion,
  max = MAX_VERSIONS
): ProjectVersion[] {
  if (versions[0]?.snapshot === version.snapshot) return versions;
  return [version, ...versions].slice(0, max);
}

export function parseVersions(
  raw: string | null | undefined
): ProjectVersion[] {
  if (!raw) return [];
  try {
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (v): v is ProjectVersion =>
        typeof v === "object" &&
        v !== null &&
        typeof (v as ProjectVersion).snapshot === "string" &&
        typeof (v as ProjectVersion).createdAt === "string"
    );
  } catch {
    return [];
  }
}

/** Find occurrences of query starting after `from`, wrapping around. */
export function findNextMatch(
  text: string,
  query: string,
  from: number
): { from: number; to: number; wrapped: boolean } | null {
  if (!query) return null;
  const idx = text.indexOf(query, Math.max(0, from));
  if (idx !== -1) return { from: idx, to: idx + query.length, wrapped: false };
  const head = text.indexOf(query);
  if (head !== -1 && head < from) {
    return { from: head, to: head + query.length, wrapped: true };
  }
  return null;
}

export function findPrevMatch(
  text: string,
  query: string,
  from: number
): { from: number; to: number; wrapped: boolean } | null {
  if (!query) return null;
  const before = from > 0 ? text.lastIndexOf(query, from - 1) : -1;
  if (before !== -1)
    return { from: before, to: before + query.length, wrapped: false };
  const tail = text.lastIndexOf(query);
  return tail === -1
    ? null
    : { from: tail, to: tail + query.length, wrapped: true };
}

export function countOccurrences(text: string, query: string): number {
  if (!query) return 0;
  let count = 0;
  let idx = text.indexOf(query);
  while (idx !== -1) {
    count += 1;
    idx = text.indexOf(query, idx + query.length);
  }
  return count;
}

export interface CitationRef {
  title?: string;
  authors?: string[];
  year?: number;
}

/** Structured in-text citation from reference metadata (APA-style default). */
export function buildStructuredCitation(
  ref: CitationRef,
  style = "APA 7th",
  page?: string
): string {
  const first =
    ref.authors?.[0]?.trim().split(/\s+/).pop() ||
    ref.title?.split(/\s+/).slice(0, 2).join(" ") ||
    "Anonim";
  const authorPart =
    (ref.authors?.length ?? 0) >= 3
      ? `${first} et al.`
      : ref.authors?.length === 2
        ? `${first} & ${ref.authors[1].trim().split(/\s+/).pop()}`
        : first;
  const styleLower = style.toLowerCase();
  const pagePart = page?.trim()
    ? `, hlm. ${page.trim().replace(/^hlm\.\s*/i, "")}`
    : "";
  if (styleLower.includes("ieee") || styleLower.includes("vancouver")) {
    return `[${authorPart}, ${ref.year ?? "n.d."}]`;
  }
  if (styleLower.includes("mla")) return `(${authorPart}${pagePart})`;
  if (styleLower.includes("chicago") || styleLower.includes("harvard")) {
    return `(${authorPart} ${ref.year ?? "n.d."}${pagePart})`;
  }
  return `(${authorPart}, ${ref.year ?? "n.d."}${pagePart})`;
}

export interface RateLimitResult {
  allowed: boolean;
  retryAfterSeconds: number;
  remaining: number;
}

/** Fixed-window rate limiter state (pure; caller persists). */
export interface RateWindow {
  windowStart: number;
  count: number;
}

export function checkRateLimit(
  window: RateWindow | null,
  now: number,
  max: number,
  windowMs: number
): { allowed: boolean; next: RateWindow; retryAfterSeconds: number } {
  if (!window || now - window.windowStart >= windowMs) {
    return {
      allowed: true,
      next: { windowStart: now, count: 1 },
      retryAfterSeconds: 0,
    };
  }
  if (window.count >= max) {
    return {
      allowed: false,
      next: window,
      retryAfterSeconds: Math.max(
        1,
        Math.ceil((window.windowStart + windowMs - now) / 1000)
      ),
    };
  }
  return {
    allowed: true,
    next: { windowStart: window.windowStart, count: window.count + 1 },
    retryAfterSeconds: 0,
  };
}
