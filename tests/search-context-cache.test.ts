import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import {
  readCachedCategories,
  writeCachedCategories,
  normalizeQueryKey,
  type CacheAdapter,
  type SearchCacheRow,
} from "../src/lib/search/cache";
import type { SearchPlanCategory } from "../src/lib/search/types";
import type { CategoryResult } from "../src/lib/search/router";

type Stored = { results: SearchCacheRow["results"]; expires_at: string };

function memoryAdapter(
  rows: Map<string, Stored>,
  log: string[] = []
): CacheAdapter {
  return {
    async get(category, queryKey) {
      log.push(`get:${category}:${queryKey}`);
      const row = rows.get(`${category}:${queryKey}`);
      if (!row) return null;
      return { category, query_key: queryKey, ...row };
    },
    async upsert(row) {
      log.push(`upsert:${row.category}:${row.query_key}`);
      rows.set(`${row.category}:${row.query_key}`, {
        results: row.results,
        expires_at: row.expires_at,
      });
    },
  };
}

function category(
  name: SearchPlanCategory["name"],
  keywords: string
): SearchPlanCategory {
  return { name, keywords };
}

const future = () => new Date(Date.now() + 3600_000).toISOString();

test("cache array kosong dihitung sebagai hit dan tidak menjadi miss", async () => {
  const rows = new Map<string, Stored>();
  const planned = category("news", "Kemacetan Jakarta");
  rows.set(`news:${normalizeQueryKey(planned.keywords)}`, {
    results: [],
    expires_at: future(),
  });
  const adapter = memoryAdapter(rows);

  const { cached, misses } = await readCachedCategories(adapter, [planned]);

  assert.deepEqual(misses, []);
  assert.equal(cached.length, 1);
  assert.equal(cached[0].status, "empty");
  assert.equal(cached[0].fromCache, true);
  assert.deepEqual(cached[0].sources, []);
});

test("kunci cache memakai normalizeQueryKey bersama", async () => {
  const log: string[] = [];
  const adapter = memoryAdapter(new Map(), log);
  const planned = category("academic", "Literasi Keuangan UMKM!");
  await readCachedCategories(adapter, [planned]);
  await writeCachedCategories(
    adapter,
    [planned],
    [
      {
        category: "academic",
        status: "ok",
        sources: [{ category: "academic", title: "A", url: "https://a/1" }],
      },
    ]
  );
  const key = normalizeQueryKey(planned.keywords);
  assert.deepEqual(log, [`get:academic:${key}`, `upsert:academic:${key}`]);
});

test("kategori campuran: cache hit dilewati, sisanya menjadi miss", async () => {
  const rows = new Map<string, Stored>();
  const cachedCategory = category("bps", "Inflasi");
  const freshCategory = category("news", "Kemacetan");
  rows.set(`bps:${normalizeQueryKey(cachedCategory.keywords)}`, {
    results: [{ category: "bps", title: "Statistik", url: "https://bps/1" }],
    expires_at: future(),
  });
  const adapter = memoryAdapter(rows);

  const { cached, misses } = await readCachedCategories(adapter, [
    cachedCategory,
    freshCategory,
  ]);

  assert.deepEqual(
    cached.map((c) => c.category),
    ["bps"]
  );
  assert.equal(cached[0].status, "ok");
  assert.deepEqual(misses, [freshCategory]);
});

test("penulisan cache hanya untuk status ok dan empty", async () => {
  const rows = new Map<string, Stored>();
  const log: string[] = [];
  const adapter = memoryAdapter(rows, log);
  const categories: SearchPlanCategory[] = [
    category("academic", "a"),
    category("news", "b"),
    category("regulation", "c"),
    category("bps", "d"),
  ];
  const results: CategoryResult[] = [
    {
      category: "academic",
      status: "ok",
      sources: [{ category: "academic", title: "A", url: "https://a/1" }],
    },
    { category: "news", status: "empty", sources: [] },
    { category: "regulation", status: "error", sources: [], error: "403" },
    {
      category: "bps",
      status: "rate_limited",
      sources: [],
      error: "429",
    },
  ];

  await writeCachedCategories(adapter, categories, results);

  assert.deepEqual(log, ["upsert:academic:a", "upsert:news:b"]);
  assert.deepEqual(rows.get("news:b")?.results, []);
});

test("route konteks memakai hitungan cache yang sadar status", async () => {
  const route = await readFile(
    new URL("../src/app/api/search/context/route.ts", import.meta.url),
    "utf8"
  );
  const contextSearch = await readFile(
    new URL("../src/lib/search/context-search.ts", import.meta.url),
    "utf8"
  );
  assert.match(contextSearch, /readCachedCategories/);
  assert.match(contextSearch, /writeCachedCategories/);
  assert.match(contextSearch, /runSearchPlan/);
  assert.match(contextSearch, /categories/);
  assert.doesNotMatch(contextSearch, /cached\?\.length/);
  assert.match(route, /createServiceRoleClient/);
});
