import test from "node:test";
import assert from "node:assert/strict";
import { segmentChapterContent } from "@/lib/landscape-segments";

const wide = (cols: number) =>
  [
    `| ${Array.from({ length: cols }, (_, i) => `K${i + 1}`).join(" | ")} |`,
    `| ${Array.from({ length: cols }, () => "---").join(" | ")} |`,
    `| ${Array.from({ length: cols }, () => "v").join(" | ")} |`,
  ].join("\n");

test("segment: tanpa marker/tabel -> satu segmen portrait utuh", () => {
  const content = "## A\nparagraf\n\nparagraf dua";
  assert.deepEqual(segmentChapterContent(content), [
    { landscape: false, content },
  ]);
});

test("segment: marker di atas caption memindahkan caption+tabel+sumber", () => {
  const content = [
    "Paragraf portrait.",
    "[LANDSCAPE]",
    "Tabel 4.1 Perbandingan",
    wide(3),
    "Sumber: Olahan Peneliti",
    "Paragraf penutup.",
  ].join("\n");
  const segments = segmentChapterContent(content);
  assert.deepEqual(
    segments.map((s) => s.landscape),
    [false, true, false]
  );
  assert.match(segments[1].content, /Tabel 4\.1/);
  assert.match(segments[1].content, /Sumber: Olahan Peneliti/);
  assert.ok(!segments[1].content.includes("[LANDSCAPE]"));
  assert.equal(segments[0].content, "Paragraf portrait.");
});

test("segment: marker tepat di atas tabel menarik caption sebelumnya", () => {
  const content = ["Tabel 4.2 X", "[LANDSCAPE]", wide(3)].join("\n");
  const segments = segmentChapterContent(content);
  assert.equal(segments.length, 1);
  assert.equal(segments[0].landscape, true);
  assert.match(segments[0].content, /^Tabel 4\.2 X/);
});

test("segment: safety net kolom > 8 jadi landscape tanpa marker", () => {
  const segments = segmentChapterContent(`Intro.\n${wide(9)}`);
  assert.deepEqual(
    segments.map((s) => s.landscape),
    [false, true]
  );
});

test("segment: marker manual setelah heading melandscape isi sampai heading berikut", () => {
  const content = [
    "## 4.1 Data",
    "[LANDSCAPE]",
    "Paragraf pembuka.",
    wide(3),
    "## 4.2 Berikutnya",
    "Paragraf portrait.",
  ].join("\n");
  const segments = segmentChapterContent(content);
  assert.deepEqual(
    segments.map((s) => s.landscape),
    [true, false]
  );
  assert.match(segments[0].content, /^## 4\.1 Data/);
  assert.match(segments[1].content, /Paragraf portrait/);
});

test("segment: 8 kolom tetap portrait", () => {
  const segments = segmentChapterContent(wide(8));
  assert.deepEqual(
    segments.map((s) => s.landscape),
    [false]
  );
});
