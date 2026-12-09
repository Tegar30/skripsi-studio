// Self-check jembatan teks akademik <-> HTML (tanpa DOM: hanya arah teks->HTML).
import test from "node:test";
import assert from "node:assert/strict";
import {
  academicTextToHtml,
  withLandscapeMarker,
  LIST_MARKERS,
} from "../src/lib/rich-text";
import {
  parseLayoutPreferences,
  FONT_SIZE_OPTIONS,
} from "../src/lib/preferences";

test("subscript, superscript, color, size and font markers convert to safe HTML", () => {
  const html = academicTextToHtml(
    "H[sub]2[/sub]O dan x[sup]2[/sup] [st:color=#ff0000;size=14pt;font=Arial]merah[/st] [st:color=red;font=a<b]x[/st]"
  );
  assert.ok(html.includes("<sub>2</sub>"));
  assert.ok(html.includes("<sup>2</sup>"));
  assert.ok(html.includes("color:#ff0000"));
  assert.ok(html.includes("font-size:14pt"));
  assert.ok(html.includes("font-family:Arial"));
  assert.ok(!html.includes("[sub]") && !html.includes("[st:ff"));
  assert.ok(!html.includes("color:red"));
});

test("academicTextToHtml keeps inline marks, alignment, table, lists", () => {
  const md = [
    "## BAB I",
    "**tebal** dan *miring* serta __garis__",
    "[AL:center] paragraf tengah",
    "| No | Nama |",
    "| --- | --- |",
    "| 1 | Ani |",
    "A. poin pertama",
  ].join("\n");
  const html = academicTextToHtml(md);
  assert.ok(html.includes("<h2>BAB I</h2>"));
  assert.ok(html.includes("<strong>tebal</strong>"));
  assert.ok(html.includes("<em>miring</em>"));
  assert.ok(html.includes("<u>garis</u>"));
  assert.ok(html.includes('data-align="center"'));
  assert.ok(html.includes("<table"));
  assert.ok(html.includes("<th>No</th>"));
  assert.ok(html.includes("A. poin pertama"));
});

test("all five inline list markers are preserved verbatim", () => {
  assert.deepEqual([...LIST_MARKERS], ["A.", "a.", "1.", "•", "-"]);
  for (const marker of LIST_MARKERS) {
    const html = academicTextToHtml(`${marker} butir`);
    assert.ok(html.includes(`${marker} butir`), `marker ${marker} hilang`);
  }
});

test("font size options cover 8..20 pt", () => {
  assert.equal(FONT_SIZE_OPTIONS[0], 8);
  assert.ok(FONT_SIZE_OPTIONS.includes(12));
  assert.equal(FONT_SIZE_OPTIONS[FONT_SIZE_OPTIONS.length - 1], 20);
});

test("academicTextToHtml: [LANDSCAPE] menandai tabel berikutnya", () => {
  const html = academicTextToHtml(
    ["[LANDSCAPE]", "Tabel 4.1 X", "| A | B |", "|---|---|", "| 1 | 2 |"].join(
      "\n"
    )
  );
  assert.match(html, /<table[^>]*data-landscape="true"/);
  assert.ok(!html.includes("[LANDSCAPE]"));
  assert.match(html, /Tabel 4\.1 X/);
});

test("academicTextToHtml: tabel tanpa marker tidak berubah", () => {
  const html = academicTextToHtml("| A | B |\n|---|---|\n| 1 | 2 |");
  assert.ok(!html.includes("data-landscape"));
});

test("withLandscapeMarker: bolak-balik marker", () => {
  assert.equal(withLandscapeMarker("| A |", true), "[LANDSCAPE]\n| A |");
  assert.equal(withLandscapeMarker("| A |", false), "| A |");
});

test("layout preferences parser is stable for export priority", () => {
  const layout = parseLayoutPreferences({
    font_body: "Arial",
    size_body: 11,
    numbering_style: "arab_dot",
  });
  assert.equal(layout.font_body, "Arial");
  assert.equal(layout.size_body, 11);
  assert.equal(layout.numbering_style, "arab_dot");
});
