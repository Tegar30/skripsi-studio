import test from "node:test";
import assert from "node:assert/strict";
import { generateFrontMatter } from "../src/lib/academic/front-matter-generator";

test("generateFrontMatter builds TOC from active chapters", () => {
  const chapters = [{ id: "1", chapter_number: 1, title: "PENDAHULUAN", subchapters: [{ id: "1.1", title: "Latar Belakang" }], is_locked: false, content: "" }];
  const fm = generateFrontMatter(chapters, "", "roman_dash");
  assert.equal(fm.toc.length, 2); // chapter + subchapter
  assert.ok(fm.toc[0].label.includes("BAB I"));
});

test("extractCaptions finds Tabel and Gambar with consistent numbering", () => {
  const text = "Tabel 1.1 Data\nGambar 2.1 Peta";
  const fm = generateFrontMatter([], text, "arab_dot");
  assert.ok(fm.lot.some(e => e.label.includes("Tabel 1.1")));
  assert.ok(fm.lof.some(e => e.label.includes("Gambar 2.1")));
});

test("generateFrontMatter applies numbering style correctly", () => {
  const chapters = [{ id: "1", chapter_number: 1, title: "PENDAHULUAN", subchapters: [], is_locked: false, content: "" }];
  const fm = generateFrontMatter(chapters, "", "arab_dot");
  assert.equal(fm.frontMatterPageStart, "lower_roman"); // default fallback
  // front matter page numbering should use lower_roman style
});
