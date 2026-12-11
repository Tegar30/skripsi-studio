/** Peraturan dari domain resmi melalui pencarian web gratis. */

import type { SearchOutcome } from "./types";
import { searchWeb } from "./web-search";

export interface RegulationSearchOptions {
  limit?: number;
  signal?: AbortSignal;
  timeoutMs?: number;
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
  const primary = `${keywords} (site:peraturan.bpk.go.id OR site:jdih.bpk.go.id OR site:jdihn.go.id)`;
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
  return searchWeb(`${keywords} site:peraturan.bpk.go.id`, "regulation", {
    signal,
    timeoutMs: remaining,
    maxResults: options.limit ?? 3,
  });
}
