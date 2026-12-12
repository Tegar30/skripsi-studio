/** Pembaca excerpt halaman ringan dengan proteksi SSRF dan batas I/O. */

import {
  assertSafeExternalUrlWithDns,
  type HostResolver,
} from "../server-ssrf";

const MAX_BYTES = 500 * 1024;
const MAX_REDIRECTS = 3;
const MAX_TEXT = 2_500;
const USER_AGENT =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36";

export type WebfetchDeps = {
  fetch?: (
    input: string | URL | Request,
    init?: RequestInit
  ) => Promise<Response>;
  lookup?: HostResolver;
};

const NAMED_ENTITIES: Record<string, string> = {
  amp: "&",
  apos: "'",
  gt: ">",
  lt: "<",
  nbsp: " ",
  quot: '"',
};

function decodeCodePoint(value: number): string {
  return Number.isInteger(value) && value >= 0 && value <= 0x10ffff
    ? String.fromCodePoint(value)
    : "";
}

function decodeEntities(value: string): string {
  return value
    .replace(/&#(\d+);/g, (_, code: string) => decodeCodePoint(Number(code)))
    .replace(/&#x([\da-f]+);/gi, (_, code: string) =>
      decodeCodePoint(parseInt(code, 16))
    )
    .replace(/&([a-z]+);/gi, (match, name: string) => {
      const entity = NAMED_ENTITIES[name.toLowerCase()];
      return entity ?? match;
    });
}

/** Parser teks utama; tidak melakukan I/O dan tidak pernah melempar. */
export function extractMainText(html: string): string {
  const withoutBlocks = html
    .replace(/<!--[\s\S]*?-->/g, " ")
    .replace(
      /<(head|script|style|noscript|nav|header|footer|aside|svg)\b[^>]*>[\s\S]*?<\/\1\s*>/gi,
      " "
    )
    .replace(/<(?:br|\/p|\/div|\/li|\/h[1-6]|\/tr)\b[^>]*>/gi, " ");
  const text = decodeEntities(withoutBlocks.replace(/<[^>]*>/g, " "))
    .replace(/\s+/g, " ")
    .trim();
  return text.slice(0, MAX_TEXT);
}

async function validateUrl(
  raw: string,
  lookup?: HostResolver
): Promise<string | null> {
  try {
    const parsed = new URL(raw);
    if (parsed.protocol !== "http:" && parsed.protocol !== "https:")
      return null;
    if (parsed.username || parsed.password) return null;
    const probe =
      parsed.protocol === "http:"
        ? new URL(parsed.toString().replace(/^http:/, "https:"))
        : parsed;
    const safe = await assertSafeExternalUrlWithDns(probe.toString(), lookup);
    return parsed.protocol === "http:"
      ? safe.replace(/^https:/, "http:")
      : safe;
  } catch {
    return null;
  }
}

function isHtmlResponse(response: Response): boolean {
  const contentType = response.headers.get("content-type")?.toLowerCase() ?? "";
  return (
    contentType.startsWith("text/html") ||
    contentType.startsWith("application/xhtml+xml")
  );
}

async function readBounded(response: Response): Promise<string | null> {
  const reader = response.body?.getReader();
  if (!reader) return "";
  const decoder = new TextDecoder();
  let received = 0;
  let text = "";
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      received += value.byteLength;
      if (received > MAX_BYTES) {
        await reader.cancel().catch(() => undefined);
        return null;
      }
      text += decoder.decode(value, { stream: true });
    }
    return text + decoder.decode();
  } catch {
    await reader.cancel().catch(() => undefined);
    return null;
  }
}

/**
 * Ambil teks halaman publik. Null berarti URL tidak aman, gagal, timeout,
 * respons bukan HTML, atau body melewati batas.
 */
export async function fetchPageExcerpt(
  url: string,
  timeoutMs = 3_000,
  deps: WebfetchDeps = {}
): Promise<string | null> {
  const doFetch = deps.fetch ?? globalThis.fetch;
  const controller = new AbortController();
  const timer = setTimeout(
    () => controller.abort(new Error("Webfetch timeout")),
    Math.max(1, timeoutMs)
  );

  try {
    let current = url;
    let redirects = 0;
    while (true) {
      const safe = await validateUrl(current, deps.lookup);
      if (!safe) return null;
      const response = await doFetch(safe, {
        redirect: "manual",
        signal: controller.signal,
        headers: {
          Accept: "text/html,application/xhtml+xml",
          "User-Agent": USER_AGENT,
        },
      });

      if (response.status >= 300 && response.status < 400) {
        if (redirects >= MAX_REDIRECTS) return null;
        const location = response.headers.get("location");
        if (!location) return null;
        current = new URL(location, safe).toString();
        redirects += 1;
        await response.body?.cancel().catch(() => undefined);
        continue;
      }

      if (!response.ok || !isHtmlResponse(response)) {
        await response.body?.cancel().catch(() => undefined);
        return null;
      }
      const contentLength = Number(response.headers.get("content-length"));
      if (Number.isFinite(contentLength) && contentLength > MAX_BYTES) {
        await response.body?.cancel().catch(() => undefined);
        return null;
      }

      const html = await readBounded(response);
      if (html === null) return null;
      return extractMainText(html) || null;
    }
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}
