import test from "node:test";
import assert from "node:assert/strict";
import {
  decodeDuckDuckGoUrl,
  parseDuckDuckGoHtml,
  parseSearxngResponse,
  searchWeb,
} from "../src/lib/search/web-search";

const DDG_RESULTS = `<html><body><div id="links">
  <div class="result results_links results_links_deep web-result">
    <h2 class="result__title"><a class="result__a" href="//duckduckgo.com/l/?uddg=https%3A%2F%2Fperaturan.bpk.go.id%2Fuu%2F123%3Fx%3D1%26y%3D2">UU &amp; Kebijakan</a></h2>
    <a class="result__snippet">Ringkasan &quot;peraturan&quot; &#39;baru&#39;.</a>
  </div>
  <div class="result results_links web-result">
    <h2 class="result__title"><a class="result__a" href="https://jdihn.go.id/peraturan/2">Peraturan Kedua</a></h2>
    <div class="result__snippet">Snippet kedua</div>
  </div>
</div></body></html>`;

async function withMockFetch(
  mock: (
    input: string | URL | Request,
    init?: RequestInit
  ) => Promise<Response>,
  run: (calls: string[]) => Promise<void>
) {
  const originalFetch = globalThis.fetch;
  const previousBase = process.env.SEARXNG_BASE_URL;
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

test("decodeDuckDuckGoUrl mengambil URL tujuan asli dan menolak URL tidak valid", () => {
  assert.equal(
    decodeDuckDuckGoUrl(
      "//duckduckgo.com/l/?uddg=https%3A%2F%2Fexample.com%2Fa%3Fx%3D1%26y%3D2"
    ),
    "https://example.com/a?x=1&y=2"
  );
  assert.equal(
    decodeDuckDuckGoUrl("https://example.com/a"),
    "https://example.com/a"
  );
  assert.equal(decodeDuckDuckGoUrl("javascript:alert(1)"), null);
});

test("parser DuckDuckGo mengambil judul, snippet, entity, dan tujuan asli", () => {
  const outcome = parseDuckDuckGoHtml(DDG_RESULTS, "regulation");
  assert.equal(outcome.status, "ok");
  assert.equal(outcome.sources.length, 2);
  assert.deepEqual(outcome.sources[0], {
    category: "regulation",
    title: "UU & Kebijakan",
    url: "https://peraturan.bpk.go.id/uu/123?x=1&y=2",
    year: null,
    sourceName: "peraturan.bpk.go.id",
    sourceType: "web",
    snippet: "Ringkasan \"peraturan\" 'baru'.",
  });
  assert.equal(outcome.sources[1].url, "https://jdihn.go.id/peraturan/2");
});

test("parser DuckDuckGo membedakan kosong sah dan verifikasi bot", () => {
  assert.equal(
    parseDuckDuckGoHtml(
      '<html><body><div id="links"></div></body></html>',
      "news"
    ).status,
    "empty"
  );
  assert.equal(
    parseDuckDuckGoHtml(
      '<html><div class="anomaly-modal">Verify you are human</div></html>',
      "news"
    ).status,
    "error"
  );
  assert.equal(
    parseDuckDuckGoHtml("bukan halaman hasil", "news").status,
    "error"
  );
});

test("parser SEARXNG defensif dan mengembalikan empty untuk JSON valid tanpa hasil", () => {
  const parsed = parseSearxngResponse(
    {
      results: [
        { title: "Berita A", url: "https://news.example/a", content: "Isi A" },
        { title: "Tanpa URL" },
      ],
    },
    "news"
  );
  assert.equal(parsed.status, "ok");
  assert.equal(parsed.sources.length, 1);
  assert.equal(parsed.sources[0].snippet, "Isi A");
  assert.equal(parseSearxngResponse({ results: [] }, "news").status, "empty");
  assert.equal(
    parseSearxngResponse({ results: "salah" }, "news").status,
    "error"
  );
});

test("searchWeb memakai SEARXNG lebih dulu dan valid empty tidak jatuh ke DuckDuckGo", async () => {
  process.env.SEARXNG_BASE_URL = "https://search.example/";
  await withMockFetch(
    async () => Response.json({ results: [] }),
    async (calls) => {
      const outcome = await searchWeb("berita", "news");
      assert.equal(outcome.status, "empty");
      assert.equal(calls.length, 1);
      assert.match(calls[0], /^https:\/\/search\.example\/search\?/);
      assert.match(calls[0], /format=json/);
    }
  );
});

test("searchWeb jatuh ke DuckDuckGo saat SEARXNG gagal", async () => {
  process.env.SEARXNG_BASE_URL = "https://search.example";
  await withMockFetch(
    async (input) => {
      if (String(input).startsWith("https://search.example"))
        throw new Error("down");
      return new Response(DDG_RESULTS, { status: 200 });
    },
    async (calls) => {
      const outcome = await searchWeb("peraturan", "regulation", {
        maxResults: 1,
      });
      assert.equal(outcome.status, "ok");
      assert.equal(outcome.sources.length, 1);
      assert.equal(calls.length, 2);
      assert.match(calls[1], /^https:\/\/html\.duckduckgo\.com\/html\/\?q=/);
    }
  );
});

test("searchWeb mengklasifikasi HTTP 403, 429, dan kegagalan jaringan", async () => {
  delete process.env.SEARXNG_BASE_URL;
  for (const [status, expected] of [
    [403, "error"],
    [429, "rate_limited"],
  ] as const) {
    await withMockFetch(
      async () => new Response("blocked", { status }),
      async () => {
        const outcome = await searchWeb("peraturan", "regulation");
        assert.equal(outcome.status, expected);
        assert.equal(outcome.sources.length, 0);
      }
    );
  }
  await withMockFetch(
    async () => {
      throw new Error("offline");
    },
    async () => {
      const outcome = await searchWeb("peraturan", "regulation");
      assert.equal(outcome.status, "error");
      assert.match(outcome.error ?? "", /offline/);
    }
  );
});
