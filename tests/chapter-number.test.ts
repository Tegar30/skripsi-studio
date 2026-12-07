import test from "node:test";
import assert from "node:assert/strict";
import { parseChapterNumber } from "../src/lib/academic/chapter-number";

test("parseChapterNumber reads Roman numerals", () => {
  assert.equal(parseChapterNumber("BAB IV PENDAHULUAN"), 4);
  assert.equal(parseChapterNumber("BAB VI"), 6);
  assert.equal(parseChapterNumber("BAB I"), 1);
});

test("parseChapterNumber reads Arabic and numbers", () => {
  assert.equal(parseChapterNumber("BAB 4"), 4);
  assert.equal(parseChapterNumber("Bab 2: Model X"), 2);
  assert.equal(parseChapterNumber("Bab 3: Lampiran C"), 3);
  assert.equal(parseChapterNumber(5), 5);
  assert.equal(parseChapterNumber("3"), 3);
});

test("parseChapterNumber falls back to 1", () => {
  assert.equal(parseChapterNumber(undefined), 1);
  assert.equal(parseChapterNumber(""), 1);
});
