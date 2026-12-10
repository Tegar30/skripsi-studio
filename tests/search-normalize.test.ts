import test from "node:test";
import assert from "node:assert/strict";
import {
  normalizeQueryKey,
  dedupeByUrl,
  limitPerCategory,
  type NormalizedSource,
} from "../src/lib/search/normalize";

function src(overrides: Partial<NormalizedSource> = {}): NormalizedSource {
  return {
    category: "academic",
    title: "Judul",
    url: "https://example.com/a",
    year: 2024,
    sourceName: "Example",
    snippet: "snippet",
    ...overrides,
  };
}

test("normalizeQueryKey menormalkan spasi, huruf, dan tanda baca", () => {
  assert.equal(
    normalizeQueryKey("  Inflasi   BPS & Pajak!! "),
    "inflasi bps pajak"
  );
  assert.equal(normalizeQueryKey("A"), "a");
  assert.equal(normalizeQueryKey(""), "");
});

test("normalizeQueryKey memotong panjang berlebih", () => {
  const long = "kata ".repeat(200);
  assert.ok(normalizeQueryKey(long).length <= 200);
});

test("dedupeByUrl menghapus duplikat dengan trailing slash dan http/https", () => {
  const result = dedupeByUrl([
    src({ url: "https://example.com/a/" }),
    src({ url: "https://example.com/a" }),
    src({ url: "http://example.com/a" }),
    src({ url: "https://example.com/b" }),
  ]);
  assert.equal(result.length, 2);
});

test("dedupeByUrl mempertahankan urutan kemunculan pertama", () => {
  const result = dedupeByUrl([
    src({ title: "Pertama", url: "https://example.com/x" }),
    src({ title: "Kedua", url: "https://example.com/x/" }),
  ]);
  assert.equal(result.length, 1);
  assert.equal(result[0].title, "Pertama");
});

test("dedupeByUrl membuang entri tanpa URL", () => {
  const result = dedupeByUrl([
    src({ url: "" }),
    src({ url: "https://example.com/ok" }),
  ]);
  assert.equal(result.length, 1);
  assert.equal(result[0].url, "https://example.com/ok");
});

test("limitPerCategory membatasi per kategori", () => {
  const list = [
    ...Array.from({ length: 10 }, (_, i) =>
      src({ category: "academic", url: `https://a/${i}` })
    ),
    ...Array.from({ length: 10 }, (_, i) =>
      src({ category: "news", url: `https://n/${i}` })
    ),
  ];
  const result = limitPerCategory(list, { academic: 5, news: 3 });
  assert.equal(result.filter((s) => s.category === "academic").length, 5);
  assert.equal(result.filter((s) => s.category === "news").length, 3);
});

test("limitPerCategory memakai batas default 3 untuk kategori tak dikenal", () => {
  const list = Array.from({ length: 10 }, (_, i) =>
    src({ category: "bmkg", url: `https://b/${i}` })
  );
  const result = limitPerCategory(list, { academic: 5 });
  assert.equal(result.length, 3);
});
