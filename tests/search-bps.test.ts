import test from "node:test";
import assert from "node:assert/strict";
import {
  buildBpsUrl,
  parseBpsResponse,
  searchBps,
} from "../src/lib/search/bps";

const DDG_BPS = `<div id="links"><a class="result__a" href="https://bps.go.id/statistik/inflasi">Inflasi Nasional 2024</a><div class="result__snippet">Badan Pusat Statistik mencatat inflasi tahun 2024.</div></div>`;

async function withMockFetch(
  mock: (input: string | URL | Request) => Promise<Response>,
  run: (calls: string[]) => Promise<void>
) {
  const originalFetch = globalThis.fetch;
  const previousBase = process.env.SEARXNG_BASE_URL;
  delete process.env.SEARXNG_BASE_URL;
  const calls: string[] = [];
  globalThis.fetch = async (input) => {
    calls.push(String(input));
    return mock(input);
  };
  try {
    await run(calls);
  } finally {
    globalThis.fetch = originalFetch;
    if (previousBase === undefined) delete process.env.SEARXNG_BASE_URL;
    else process.env.SEARXNG_BASE_URL = previousBase;
  }
}

test("buildBpsUrl mengembalikan null bila apiKey tidak ada", () => {
  assert.equal(buildBpsUrl("inflasi", {}), null);
  assert.equal(buildBpsUrl("inflasi", { apiKey: "" }), null);
  assert.equal(buildBpsUrl("inflasi", { apiKey: "  " }), null);
});

test("buildBpsUrl membangun URL dengan parameter baku BPS", () => {
  const url = buildBpsUrl("inflasi 2024", {
    apiKey: "kunci-bps",
    regionCode: "31.71.01",
    limit: 10,
  });
  assert.ok(url);
  assert.match(url, /^https:\/\/webapi\.bps\.go\.id/);
  assert.match(url, /key=kunci-bps/);
  assert.match(url, /region=31\.71\.01/);
  assert.match(url, /limit=10/);
  assert.match(url, /q=inflasi(\+|%20)2024/);
});

test("parseBpsResponse menangani response kosong/malformed", () => {
  assert.deepEqual(parseBpsResponse({}), []);
  assert.deepEqual(parseBpsResponse({ data: null }), []);
  assert.deepEqual(parseBpsResponse({ data: "bukan array" }), []);
  assert.deepEqual(parseBpsResponse({ data: [] }), []);
});

test("parseBpsResponse memetakan ke NormalizedSource", () => {
  const resp = {
    data: [
      {
        title: "Statistik Inflasi 2024",
        link: "https://bps.go.id/statistik/123",
        pubDate: "2024-06-15",
        description: "Data inflasi...",
      },
    ],
  };
  const result = parseBpsResponse(resp, "31.71.01");
  assert.equal(result.length, 1);
  assert.equal(result[0].category, "bps");
  assert.equal(result[0].sourceName, "Badan Pusat Statistik");
  assert.equal(result[0].regionCode, "31.71.01");
  assert.ok(result[0].year === 2024);
  assert.ok(result[0].url?.includes("bps.go.id"));
});

test("BPS tanpa key tidak pernah menghubungi WebAPI BPS", async () => {
  await withMockFetch(
    async () => new Response(DDG_BPS),
    async (calls) => {
      const outcome = await searchBps("inflasi", { apiKey: "" });
      assert.equal(outcome.status, "ok");
      assert.equal(calls.length, 1);
      assert.doesNotMatch(calls[0], /webapi\.bps\.go\.id/i);
      assert.match(decodeURIComponent(calls[0]), /site:bps\.go\.id/);
      assert.equal(
        outcome.sources[0].sourceName,
        "Badan Pusat Statistik (BPS)"
      );
      assert.deepEqual(outcome.sources[0].authors, [
        "Badan Pusat Statistik (BPS)",
      ]);
      assert.equal(outcome.sources[0].year, 2024);
    }
  );
});

for (const scenario of [
  { name: "API gagal", primary: new Response("down", { status: 503 }) },
  {
    name: "API rate limited",
    primary: new Response("limited", { status: 429 }),
  },
  { name: "API valid empty", primary: Response.json({ data: [] }) },
]) {
  test(`BPS ${scenario.name} tetap mencoba fallback situs resmi`, async () => {
    await withMockFetch(
      async (input) =>
        String(input).includes("webapi.bps.go.id")
          ? scenario.primary.clone()
          : new Response(DDG_BPS),
      async (calls) => {
        const outcome = await searchBps("inflasi", { apiKey: "kunci" });
        assert.equal(outcome.status, "ok");
        assert.equal(calls.length, 2);
        assert.match(decodeURIComponent(calls[1]), /site:bps\.go\.id/);
      }
    );
  });
}

test("BPS mempertahankan rate limit dan error bila fallback juga gagal", async () => {
  for (const status of [429, 503]) {
    await withMockFetch(
      async () => new Response("gagal", { status }),
      async () => {
        const outcome = await searchBps("inflasi", { apiKey: "kunci" });
        assert.equal(outcome.status, status === 429 ? "rate_limited" : "error");
        assert.deepEqual(outcome.sources, []);
      }
    );
  }
});

test("BPS tanpa key melaporkan kegagalan web-search, bukan WebAPI", async () => {
  await withMockFetch(
    async () => {
      throw new Error("fetch failed");
    },
    async (calls) => {
      const outcome = await searchBps("inflasi", { apiKey: "" });
      assert.equal(outcome.status, "error");
      assert.doesNotMatch(calls[0], /webapi\.bps\.go\.id/i);
      assert.match(outcome.error ?? "", /pencarian web/i);
      assert.doesNotMatch(outcome.error ?? "", /webapi|WebAPI BPS/i);
    }
  );
});

test("BPS kegagalan API tidak berubah menjadi empty saat fallback kosong", async () => {
  await withMockFetch(
    async (input) =>
      String(input).includes("webapi.bps.go.id")
        ? new Response("down", { status: 503 })
        : new Response('<div id="links"></div>'),
    async () => {
      assert.equal(
        (await searchBps("inflasi", { apiKey: "kunci" })).status,
        "error"
      );
    }
  );
});
