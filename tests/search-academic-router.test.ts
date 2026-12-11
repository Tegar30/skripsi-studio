import test from "node:test";
import assert from "node:assert/strict";
import type { NormalizedSource } from "../src/lib/search/types";

const source = (n: number): NormalizedSource => ({
  category: "academic",
  title: `Artikel ${n}`,
  url: `https://example.com/${n}`,
  authors: ["Peneliti"],
  year: 2024,
  sourceType: "journal",
});

test("pencarian akademik manual memakai batas dan hasil router", async () => {
  const academic = await import("../src/lib/search/academic");
  assert.equal(typeof academic.searchAcademicViaRouter, "function");
  const found = await academic.searchAcademicViaRouter(
    "transportasi umum",
    { minYear: 2020, language: "Indonesia", limit: 5 },
    async () => [1, 2, 3, 4, 5, 6].map(source)
  );
  assert.equal(found.length, 5);
  assert.deepEqual(
    found.map((item) => item.title),
    ["Artikel 1", "Artikel 2", "Artikel 3", "Artikel 4", "Artikel 5"]
  );
});
