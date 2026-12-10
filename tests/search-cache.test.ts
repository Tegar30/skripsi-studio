import test from "node:test";
import assert from "node:assert/strict";
import {
  buildCacheKey,
  shouldReadCache,
  makeCacheRow,
  isExpired,
  type SearchCacheRow,
} from "../src/lib/search/cache";

test("buildCacheKey deterministik per kategori dan query", () => {
  assert.equal(
    buildCacheKey("academic", "literasi keuangan UMKM"),
    buildCacheKey("academic", "LITERASI KEUANGAN UMKM")
  );
  assert.notEqual(
    buildCacheKey("academic", "test"),
    buildCacheKey("news", "test")
  );
});

test("shouldReadCache true hanya bila expires_at > now", () => {
  const now = Date.now();
  const future = new Date(now + 3600_000).toISOString();
  const past = new Date(now - 3600_000).toISOString();
  const row: SearchCacheRow = {
    category: "academic",
    query_key: "test",
    results: [],
    expires_at: future,
  };
  assert.equal(shouldReadCache(row, now), true);
  row.expires_at = past;
  assert.equal(shouldReadCache(row, now), false);
});

test("makeCacheRow menghitung expires_at dari TTL per kategori", () => {
  const row = makeCacheRow("news", "query1", [], 60_000);
  const now = Date.now();
  assert.ok(new Date(row.expires_at).getTime() >= now + 55_000);
  assert.ok(new Date(row.expires_at).getTime() <= now + 65_000);
});

test("TTL hasil kosong 6 jam (default)", () => {
  const rowEmpty = makeCacheRow("news", "empty", []);
  const rowFull = makeCacheRow("news", "full", [
    { category: "news", title: "A", url: "https://a" },
  ]);
  const now = Date.now();
  const sixHours = 6 * 3600_000;
  assert.ok(new Date(rowEmpty.expires_at).getTime() >= now + sixHours - 1000);
  assert.ok(new Date(rowFull.expires_at).getTime() >= now + 30 * 60_000 - 1000);
});

test("isExpired true bila expires_at <= now", () => {
  const now = Date.now();
  assert.equal(isExpired(new Date(now + 1000).toISOString(), now), false);
  assert.equal(isExpired(new Date(now - 1000).toISOString(), now), true);
});

test("kunci cache unik per kategori+query_key (untuk upsert)", () => {
  const key1 = buildCacheKey("academic", "test");
  const key2 = buildCacheKey("academic", "test");
  const key3 = buildCacheKey("news", "test");
  assert.equal(key1, key2);
  assert.notEqual(key1, key3);
});
