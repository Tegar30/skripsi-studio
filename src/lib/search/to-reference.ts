/**
 * Konversi sumber ternormalisasi → baris project_references.
 * Penulis korporasi APA 7 diisi dari sourceName/hostname agar tidak jatuh
 * ke fallback "Anonim"; tautan redirect news.google.com ditandai agar UI
 * bisa menampilkan catatan verifikasi sebelum ekspor DOCX.
 */

import type { NormalizedSource, ReferenceRow, SourceCategory } from "./types";

/** Nama korporasi APA 7 per kategori; tidak pernah "Anonim". */
export function corporateAuthorFor(
  category: SourceCategory,
  sourceName: string | undefined,
  url?: string
): string {
  switch (category) {
    case "bps":
      return "Badan Pusat Statistik";
    case "bmkg":
      return "BMKG";
    case "regulation":
      return (sourceName ?? "").trim() || "Republik Indonesia";
    case "news":
      return (
        (sourceName ?? "").trim() || hostnameFromUrl(url) || "Media Berita"
      );
    default:
      return "";
  }
}

function hostnameFromUrl(url?: string): string {
  if (!url) return "";
  try {
    return new URL(url).hostname.replace(/^www\./, "");
  } catch {
    const m = url.match(/^https?:\/\/([^/]+)/i);
    return m ? m[1].replace(/^www\./, "") : "";
  }
}

const GOOGLE_NEWS_REDIRECT_RE =
  /^https?:\/\/news\.google\.com\/rss\/articles\//i;

function slugify(s: string): string {
  return s
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 80);
}

/** source_type valid DB (referensi/route.ts): journal, book, regulation, web. */
export function mapSourceType(category: SourceCategory): string {
  switch (category) {
    case "regulation":
      return "regulation";
    case "academic":
      return "journal";
    default:
      return "web";
  }
}

/** Konversi sumber → baris siap insert. */
export function sourceToReference(source: NormalizedSource): ReferenceRow {
  const url = source.url?.trim() || null;
  const isRedirect = url !== null && GOOGLE_NEWS_REDIRECT_RE.test(url);

  const corporate = corporateAuthorFor(
    source.category,
    source.sourceName,
    source.url
  );
  const authors =
    source.category === "academic" && source.authors?.length
      ? source.authors
      : corporate
        ? [corporate]
        : [];

  // file_url NOT NULL di DB: sumber tanpa URL memakai virtual://category/slug.
  const fileUrl =
    url ?? `virtual://${source.category}/${slugify(source.title)}`;

  return {
    file_url: fileUrl,
    url,
    source_type: mapSourceType(source.category),
    extracted_text:
      source.extractedText?.trim().slice(0, 2_500) ||
      source.snippet?.trim() ||
      null,
    metadata: {
      title: source.title,
      authors,
      year: source.year ?? null,
      doi: source.doi || undefined,
      journal: source.journal,
      url: url ?? undefined,
      sourceName: source.sourceName,
      category: source.category,
      regionCode: source.regionCode,
      isGoogleNewsRedirect: isRedirect || source.isGoogleNewsRedirect,
      redirectNote: isRedirect
        ? "Tautan ini adalah redirect news.google.com. Verifikasi URL asli sumber berita sebelum mengutip atau mengekspor DOCX."
        : source.redirectNote,
    },
  };
}
