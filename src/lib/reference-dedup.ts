/**
 * Deduplicate references by DOI or title.
 */

export interface ReferenceMetadata {
  doi?: string | null;
  title?: string | null;
  [key: string]: unknown;
}

function normalizeTitle(title: string): string {
  return title
    .toLowerCase()
    .replace(/[^a-z0-9]/g, "")
    .slice(0, 200);
}

function normalizeDoi(doi: string): string {
  return doi.toLowerCase().trim();
}

/**
 * Build deduplication sets from existing references.
 */
export function buildDeduplicationSets(
  existing: Array<{ metadata?: ReferenceMetadata | null }>
): { seenDoi: Set<string>; seenTitle: Set<string> } {
  const seenDoi = new Set<string>();
  const seenTitle = new Set<string>();

  for (const row of existing) {
    const meta = row.metadata ?? {};
    const doi = String(meta.doi ?? "")
      .toLowerCase()
      .trim();
    const title = normalizeTitle(String(meta.title ?? ""));
    if (doi) seenDoi.add(doi);
    if (title) seenTitle.add(title);
  }

  return { seenDoi, seenTitle };
}

/**
 * Filter out duplicates from new references.
 */
export function filterDuplicates<
  T extends { doi?: string | null; title: string },
>(items: T[], seenDoi: Set<string>, seenTitle: Set<string>): T[] {
  return items.filter((item) => {
    const doi = normalizeDoi(item.doi ?? "");
    const title = normalizeTitle(item.title);
    if (doi && seenDoi.has(doi)) return false;
    if (!doi && title && seenTitle.has(title)) return false;
    if (doi) seenDoi.add(doi);
    if (title) seenTitle.add(title);
    return true;
  });
}
