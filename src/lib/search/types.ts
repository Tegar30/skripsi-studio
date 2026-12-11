/**
 * Tipe bersama untuk pencarian sumber multi-kategori.
 * Pure: tidak ada I/O. Dipakai oleh rss/normalize/query-planner/to-reference.
 */

export type SourceCategory =
  "academic" | "news" | "regulation" | "bps" | "bmkg";

export const SOURCE_CATEGORIES: readonly SourceCategory[] = [
  "academic",
  "news",
  "regulation",
  "bps",
  "bmkg",
] as const;

export type SearchStatus = "ok" | "empty" | "error" | "rate_limited";

export interface SearchOutcome {
  status: SearchStatus;
  sources: NormalizedSource[];
  error?: string;
}

export interface ProviderContext {
  signal: AbortSignal;
  /** Deadline absolut berbasis Date.now(). */
  deadline: number;
}

/** Item hasil parsing RSS Google News (atau feed lain). */
export interface RssItem {
  title: string;
  link: string;
  description: string;
  sourceName?: string;
  sourceUrl?: string;
  pubDate?: Date;
  /** true bila link adalah redirect news.google.com. */
  isGoogleNewsRedirect: boolean;
  /** Catatan untuk UI: tautan belum diverifikasi. */
  redirectNote?: string;
}

/** Sumber ternormalisasi lintas kategori (output provider). */
export interface NormalizedSource {
  category: SourceCategory;
  title: string;
  url?: string;
  year?: number | null;
  authors?: string[];
  journal?: string;
  doi?: string;
  sourceType?: "journal" | "book" | "web";
  sourceName?: string;
  snippet?: string;
  /** Isi halaman bersih hasil webfetch, maksimal 2.500 karakter. */
  extractedText?: string;
  /** Penanda redirect news.google.com (diteruskan dari RssItem). */
  isGoogleNewsRedirect?: boolean;
  redirectNote?: string;
  /** Kode wilayah (bps/bmkg) bila tersedia. */
  regionCode?: string;
}

/** Satu kategori dalam rencana pencarian. */
export interface SearchPlanCategory {
  name: SourceCategory;
  keywords: string;
  regionCode?: string;
}

export interface SearchPlan {
  categories: SearchPlanCategory[];
}

/** Baris siap insert ke tabel project_references. */
export interface ReferenceRow {
  file_url: string;
  url: string | null;
  source_type: string;
  extracted_text: string | null;
  metadata: ReferenceMetadataOut;
}

export interface ReferenceMetadataOut {
  title: string;
  authors: string[];
  year: number | null;
  doi?: string;
  journal?: string;
  url?: string;
  sourceName?: string;
  category: SourceCategory;
  regionCode?: string;
  isGoogleNewsRedirect?: boolean;
  redirectNote?: string;
  [key: string]: unknown;
}
