import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  deduplicateNormalizedSources,
  runContextSearch,
} from "../src/lib/search/context-search";
import type { CacheAdapter, SearchCacheRow } from "../src/lib/search/cache";
import type { NormalizedSource } from "../src/lib/search/types";
import type { SearchPlan } from "../src/lib/search/query-planner";

function makeSource(
  title: string,
  opts: Partial<NormalizedSource> = {}
): NormalizedSource {
  return {
    title,
    category: "academic",
    sourceType: "journal",
    authors: ["Penulis A"],
    year: 2024,
    url: `https://example.com/${encodeURIComponent(title)}`,
    snippet: "Ringkasan",
    ...opts,
  };
}

function createMemoryCache(): CacheAdapter & {
  store: Map<string, SearchCacheRow>;
} {
  const store = new Map<string, SearchCacheRow>();
  return {
    store,
    async get(category: string, queryKey: string) {
      return store.get(`${category}:${queryKey}`) ?? null;
    },
    async upsert(row: SearchCacheRow) {
      store.set(`${row.category}:${row.query_key}`, row);
    },
  };
}

describe("context-search", () => {
  it("deduplicates NormalizedSource by DOI, URL, and title and respects limit", () => {
    const cached = [
      makeSource("Paper A", { doi: "10.1000/A" }),
      makeSource("Paper B", { url: "https://example.com/b" }),
    ];
    const fresh = [
      makeSource("Paper A Duplicate", { doi: "10.1000/a" }),
      makeSource("Paper B Duplicate", { url: "https://example.com/b" }),
      makeSource("  paper c  ", { url: undefined }),
      makeSource("Paper C", { url: undefined }),
      makeSource("Paper D"),
    ];

    const deduped = deduplicateNormalizedSources(cached, fresh, 4);
    assert.equal(deduped.length, 4);
    assert.deepEqual(
      deduped.map((s) => s.title),
      ["Paper A", "Paper B", "  paper c  ", "Paper D"]
    );
  });

  it("runs full cache miss, writes cache, and returns ordered categories", async () => {
    const cache = createMemoryCache();
    const plan: SearchPlan = {
      categories: [
        { name: "academic", keywords: "ai pendidikan" },
        { name: "news", keywords: "ai sekolah" },
      ],
    };

    let providerCalls = 0;
    const res = await runContextSearch(
      {
        topic: "AI Pendidikan",
        subchapterTitle: "Latar Belakang",
        field: "Informatika",
      },
      {
        planSearch: async () => plan,
        cache,
        providers: {
          academic: async () => {
            providerCalls++;
            return { status: "ok", sources: [makeSource("Paper 1")] };
          },
          news: async () => {
            providerCalls++;
            return {
              status: "ok",
              sources: [
                makeSource("Berita 1", { category: "news", sourceType: "web" }),
              ],
            };
          },
        },
      }
    );

    assert.equal(res.ok, true);
    assert.equal(providerCalls, 2);
    assert.equal(cache.store.size, 2);
    if (res.ok) {
      assert.deepEqual(res.plan, ["academic", "news"]);
      assert.equal(res.categories.length, 2);
      assert.equal(res.sources.length, 2);
    }
  });

  it("skips providers on cache hit and only runs misses", async () => {
    const cache = createMemoryCache();
    const plan: SearchPlan = {
      categories: [
        { name: "academic", keywords: "ai pendidikan" },
        { name: "news", keywords: "ai sekolah" },
      ],
    };

    // Pre-populate academic in cache
    await runContextSearch(
      { topic: "AI", subchapterTitle: "Bab 1", field: "TI" },
      {
        planSearch: async () => ({ categories: [plan.categories[0]] }),
        cache,
        providers: {
          academic: async () => ({
            status: "ok",
            sources: [makeSource("Cached Paper")],
          }),
        },
      }
    );

    const called: string[] = [];
    const res = await runContextSearch(
      { topic: "AI", subchapterTitle: "Bab 1", field: "TI" },
      {
        planSearch: async () => plan,
        cache,
        providers: {
          academic: async () => {
            called.push("academic");
            return { status: "ok", sources: [] };
          },
          news: async () => {
            called.push("news");
            return {
              status: "ok",
              sources: [
                makeSource("Fresh News", {
                  category: "news",
                  sourceType: "web",
                }),
              ],
            };
          },
        },
      }
    );

    assert.deepEqual(called, ["news"]);
    assert.equal(res.ok, true);
    if (res.ok) {
      assert.deepEqual(
        res.categories.map((c) => c.category),
        ["academic", "news"]
      );
      assert.equal(res.sources.length, 2);
    }
  });

  it("returns 502 when planner returns null or empty categories", async () => {
    const res = await runContextSearch(
      { topic: "AI", subchapterTitle: "Bab 1", field: "TI" },
      {
        planSearch: async () => null,
        cache: createMemoryCache(),
        providers: {},
      }
    );
    assert.deepEqual(res, {
      ok: false,
      status: 502,
      error: "Gagal membuat rencana pencarian",
    });
  });
});
