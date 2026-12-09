import test from "node:test";
import assert from "node:assert/strict";
import {
  parseChapterSections,
  toRomanNumeral,
  splitGeneratedSubsections,
} from "@/lib/chapter-tree";

test("parseChapterSections: pisahkan section berdasarkan heading ## - ####", () => {
  const map = parseChapterSections(
    "## Latar Belakang\nIsi latar\n\n### Tujuan\nIsi tujuan\n"
  );
  assert.equal(map.get("Latar Belakang"), "Isi latar");
  assert.equal(map.get("Tujuan"), "Isi tujuan");
});

test("parseChapterSections: heading level 1 (#) bukan pemisah", () => {
  const map = parseChapterSections("# Judul\n## Bab A\nisi\n");
  // teks sebelum heading pertama dibuang (tidak ada key aktif)
  assert.equal(map.get("Bab A"), "isi");
});

test("parseChapterSections: content tanpa heading -> map kosong", () => {
  assert.equal(parseChapterSections("teks biasa tanpa heading").size, 0);
});

test("parseChapterSections: handle CRLF", () => {
  const map = parseChapterSections("## A\r\nisi a\r\n");
  assert.equal(map.get("A"), "isi a");
});

test("toRomanNumeral: 1-10 benar", () => {
  assert.equal(toRomanNumeral(1), "I");
  assert.equal(toRomanNumeral(4), "IV");
  assert.equal(toRomanNumeral(9), "IX");
  assert.equal(toRomanNumeral(10), "X");
});

test("toRomanNumeral: di luar 1-10 fallback ke string angka", () => {
  assert.equal(toRomanNumeral(11), "11");
  assert.equal(toRomanNumeral(0), "0");
});

test("splitGeneratedSubsections: pisahkan intro + sub-bab", () => {
  const result = splitGeneratedSubsections(
    "Pendahuluan bab.\n\n## 1.1 Sub A\nIsi A\n\n## 1.2 Sub B\nIsi B\n"
  );
  assert.ok(result);
  assert.equal(result.intro, "Pendahuluan bab.");
  assert.equal(result.subsections.length, 2);
  assert.equal(result.subsections[0].title, "Sub A");
  assert.equal(result.subsections[0].body, "Isi A");
  assert.equal(result.subsections[1].title, "Sub B");
});

test("splitGeneratedSubsections: strip prefix nomor dari judul", () => {
  const result = splitGeneratedSubsections(
    "## 2.3.1 Judul Bersih\nisi\n\n## 2.3.2 Lain\nisi2"
  );
  assert.ok(result);
  assert.equal(result.subsections[0].title, "Judul Bersih");
});

test("splitGeneratedSubsections: < 2 sub-bab valid -> null", () => {
  assert.equal(splitGeneratedSubsections("## 1.1 Hanya Satu\nisi\n"), null);
});

test("splitGeneratedSubsections: sub-bab tanpa body dibuang", () => {
  const result = splitGeneratedSubsections(
    "## 1.1 Kosong\n\n## 1.2 Isi\nada isi\n"
  );
  // hanya 1 sub-bab valid -> null (butuh >= 2)
  assert.equal(result, null);
});

test("splitGeneratedSubsections: depth relatif terhadap heading terdangkal", () => {
  const result = splitGeneratedSubsections(
    "intro\n\n### A\nisi a\n\n#### A1\nisi a1\n\n### B\nisi b\n"
  );
  assert.ok(result);
  assert.deepEqual(
    result.subsections.map((s) => [s.title, s.depth]),
    [
      ["A", 1],
      ["A1", 2],
      ["B", 1],
    ]
  );
});

test("splitGeneratedSubsections: semua heading sama dalam -> depth 1", () => {
  const result = splitGeneratedSubsections("### A\nisi a\n\n### B\nisi b\n");
  assert.ok(result);
  assert.deepEqual(
    result.subsections.map((s) => s.depth),
    [1, 1]
  );
});
