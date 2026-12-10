import { checkRateLimit, type RateWindow } from "@/lib/p2p3-pure";

/**
 * Limiter in-memory per instance (cukup untuk proteksi abuse dasar di satu server).
 * ponytail: ganti ke Upstash/Redis saat deploy multi-instance.
 */
const windows = new Map<string, RateWindow>();

export function enforceRateLimit(
  key: string,
  max = 20,
  windowMs = 60_000
): { allowed: boolean; retryAfterSeconds: number } {
  const now = Date.now();
  const result = checkRateLimit(windows.get(key) ?? null, now, max, windowMs);
  windows.set(key, result.next);
  if (windows.size > 5_000) {
    for (const [k, w] of windows) {
      if (now - w.windowStart >= windowMs) windows.delete(k);
    }
  }
  return {
    allowed: result.allowed,
    retryAfterSeconds: result.retryAfterSeconds,
  };
}
