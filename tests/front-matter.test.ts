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

test("Roman caption patterns detect Bab VI (not just V)", () => {
  const text = "Tabel VI.1 Data\nGambar VI.2 Peta";
  const fm = generateFrontMatter([], text, "roman_dot");
  assert.ok(fm.lot.some((e) => e.label.includes("VI.1")));
  assert.ok(fm.lof.some((e) => e.label.includes("VI.2")));
});

test("lot only lists tables and lof only lists figures", () => {
  const chapters = [{ id: "1", chapter_number: 1, title: "BAB I", subchapters: [], is_locked: false, content: "" }];
  const fm = generateFrontMatter(chapters, "Tabel 1.1 Data\nGambar 1.2 Peta", "arab_dot");
  assert.ok(fm.lot.every((e) => e.label.startsWith("Tabel")));
  assert.ok(fm.lof.every((e) => e.label.startsWith("Gambar")));
});

test("buildToc includes 4 nested levels and locked items", () => {
  const chapters = [{
    id: "2",
    chapter_number: 2,
    title: "BAB II",
    is_locked: false,
    content: "",
    subchapters: [
      { id: "2.1", title: "A", parent_id: null, order: 1, level: 2 as const, locked: true },
      { id: "2.1.1", title: "B", parent_id: "2.1", order: 1, level: 3 as const },
      { id: "2.1.1.1", title: "C", parent_id: "2.1.1", order: 1, level: 4 as const },
      { id: "2.2", title: "D", parent_id: null, order: 2, level: 2 as const, enabled: false },
    ],
  }];
  const fm = generateFrontMatter(chapters, "", "arab_dot");
  const levels = fm.toc.map((e) => e.level);
  assert.ok(levels.includes(4));
  assert.ok(fm.toc.some((e) => e.id === "2.1"));
  assert.ok(!fm.toc.some((e) => e.id === "2.2"));
});
