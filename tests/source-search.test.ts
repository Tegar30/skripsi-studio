import test from "node:test";
import assert from "node:assert/strict";
import { normalizeDoi } from "@/lib/academic/source-search";

test("normalizeDoi strips URL/prefix and lowercases DOI", () => {
  assert.equal(normalizeDoi("https://doi.org/10.1234/ABC"), "10.1234/abc");
  assert.equal(normalizeDoi("http://dx.doi.org/10.5678/XyZ"), "10.5678/xyz");
  assert.equal(normalizeDoi("doi: 10.1000/Test"), "10.1000/test");
  assert.equal(normalizeDoi("  10.1234/ABC  "), "10.1234/abc");
  assert.equal(normalizeDoi(""), undefined);
  assert.equal(normalizeDoi(undefined), undefined);
});
