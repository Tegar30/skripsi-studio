/** Peraturan dari domain resmi melalui pencarian web gratis. */

import type { SearchOutcome } from "./types";
import { searchWeb } from "./web-search";

export interface RegulationSearchOptions {
  limit?: number;
  signal?: AbortSignal;
  timeoutMs?: number;
}

const REG_STOPWORDS = new Set([
  "pengaruh",
  "analisis",
  "implementasi",
  "evaluasi",
  "efektivitas",
  "hubungan",
  "dampak",
  "strategi",
  "studi",
  "kasus",
  "terhadap",
  "pada",
  "di",
  "dalam",
  "tentang",
  "yang",
  "dan",
  "atau",
  "dengan",
  "untuk",
  "dari",
  "ke",
  "sebagai",
  "umum",
  "wilayah",
  "kota",
  "kabupaten",
  "provinsi",
  "indonesia",
]);

/** Ringkas judul skripsi panjang menjadi 3-5 kata kunci inti agar cocok di BPK/JDIH. */
export function compactRegulationKeywords(raw: string): string {
  const words = raw.trim().split(/\s+/).filter(Boolean);
  if (words.length <= 5) return raw.trim();

  const seen = new Set<string>();
  const core: string[] = [];
  for (const w of words) {
    const clean = w.replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}]+$/gu, "");
    const lower = clean.toLowerCase();
    if (!clean || REG_STOPWORDS.has(lower) || seen.has(lower)) continue;
    seen.add(lower);
    core.push(clean);
    if (core.length >= 5) break;
  }
  return core.length > 0 ? core.join(" ") : words.slice(0, 5).join(" ");
}

export async function searchRegulation(
  keywords: string,
  options: RegulationSearchOptions = {}
): Promise<SearchOutcome> {
  const timeoutMs = options.timeoutMs ?? 6_000;
  const deadline = Date.now() + timeoutMs;
  const timeout = AbortSignal.timeout(Math.max(1, timeoutMs));
  const signal = options.signal
    ? AbortSignal.any([options.signal, timeout])
    : timeout;
  const compact = compactRegulationKeywords(keywords);
  const primary = `${compact} (site:peraturan.bpk.go.id OR site:jdih.bpk.go.id OR site:jdihn.go.id)`;
  const first = await searchWeb(primary, "regulation", {
    signal,
    timeoutMs: Math.max(1, deadline - Date.now()),
    maxResults: options.limit ?? 3,
  });
  if (first.status !== "empty" || signal.aborted) return first;

  const remaining = deadline - Date.now();
  if (remaining <= 0) {
    return { status: "error", sources: [], error: "Regulation search timeout" };
  }
  return searchWeb(`${compact} site:peraturan.bpk.go.id`, "regulation", {
    signal,
    timeoutMs: remaining,
    maxResults: options.limit ?? 3,
  });
}
