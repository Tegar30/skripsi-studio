import test from "node:test";
import assert from "node:assert/strict";
import { searchNews } from "../src/lib/search/news";

const RSS_ONE = `<rss><channel><item><title>Berita Satu</title><link>https://news.google.com/rss/articles/abc</link><source url="https://media.example">Media Uji</source><description>Ringkasan berita</description><pubDate>Wed, 09 Dec 2026 00:00:00 GMT</pubDate></item></channel></rss>`;
const RSS_EMPTY = "<rss><channel></channel></rss>";
const DDG_ONE = `<div id="links"><a class="result__a" href="https://media.example/berita">Berita Web</a><div class="result__snippet">Snippet web</div></div>`;

async function withMockFetch(
  mock: (
    input: string | URL | Request,
    init?: RequestInit
  ) => Promise<Response>,
  run: (calls: string[]) => Promise<void>
) {
  const originalFetch = globalThis.fetch;
  const previousBase = process.env.SEARXNG_BASE_URL;
  delete process.env.SEARXNG_BASE_URL;
  const calls: string[] = [];
  globalThis.fetch = async (input, init) => {
    calls.push(String(input));
    return mock(input, init);
  };
  try {
    await run(calls);
  } finally {
    globalThis.fetch = originalFetch;
    if (previousBase === undefined) delete process.env.SEARXNG_BASE_URL;
    else process.env.SEARXNG_BASE_URL = previousBase;
  }
}

test("news memakai RSS dan tidak memanggil web bila hasil tersedia", async () => {
  await withMockFetch(
    async () => new Response(RSS_ONE),
    async (calls) => {
      const outcome = await searchNews("UMKM");
      assert.equal(outcome.status, "ok");
      assert.equal(outcome.sources.length, 1);
      assert.equal(outcome.sources[0].sourceName, "Media Uji");
      assert.equal(outcome.sources[0].isGoogleNewsRedirect, true);
      assert.equal(calls.length, 1);
      assert.match(calls[0], /news\.google\.com\/rss\/search/);
    }
  );
});

test("news jatuh ke web saat RSS gagal dan mempertahankan status fallback", async () => {
  await withMockFetch(
    async (input) =>
      String(input).includes("news.google.com")
        ? new Response("down", { status: 503 })
        : new Response(DDG_ONE),
    async (calls) => {
      const outcome = await searchNews("UMKM", { limit: 1 });
      assert.equal(outcome.status, "ok");
      assert.equal(outcome.sources[0].url, "https://media.example/berita");
      assert.equal(calls.length, 2);
    }
  );
  await withMockFetch(
    async (input) =>
      String(input).includes("news.google.com")
        ? new Response(RSS_EMPTY)
        : new Response("limited", { status: 429 }),
    async (calls) => {
      const outcome = await searchNews("UMKM");
      assert.equal(outcome.status, "rate_limited");
      assert.equal(outcome.sources.length, 0);
      assert.equal(calls.length, 3);
    }
  );
});

test("news valid empty mencoba web dan empty valid tetap empty", async () => {
  await withMockFetch(
    async (input) =>
      String(input).includes("news.google.com")
        ? new Response(RSS_EMPTY)
        : new Response('<div id="links"></div>'),
    async () => {
      assert.equal((await searchNews("topik kosong")).status, "empty");
    }
  );
});

test("news meneruskan abort ke request RSS", async () => {
  const controller = new AbortController();
  await withMockFetch(
    async (_input, init) => {
      controller.abort();
      assert.equal(init?.signal?.aborted, true);
      return new Response(RSS_ONE);
    },
    async () => {
      await searchNews("UMKM", { signal: controller.signal, timeoutMs: 50 });
    }
  );
});
