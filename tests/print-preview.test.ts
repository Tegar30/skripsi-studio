import test from "node:test";
import assert from "node:assert/strict";
import { buildPrintableHtml } from "@/lib/print-preview";

const chapters = [
  {
    id: "1",
    chapter_number: 1,
    title: "Pendahuluan",
    subchapters: [],
    is_locked: false,
    content: "## 1.1 Latar Belakang\nParagraf pertama <b>tebal</b>.",
  },
] as never;

test("buildPrintableHtml emits A4 print CSS, title, and chapter body", () => {
  const html = buildPrintableHtml({ title: "Skripsi Uji" }, chapters);
  assert.match(html, /@page \{ size: A4;/);
  assert.match(html, /BAB 1 Pendahuluan/);
  assert.match(html, /Paragraf pertama/);
  assert.match(html, /Skripsi Uji/);
});

test("buildPrintableHtml honors F4 paper and can skip the title", () => {
  const html = buildPrintableHtml({ title: "Skripsi Uji" }, chapters, {
    paperSize: "F4 / Folio",
    includeTitle: false,
  });
  assert.match(html, /size: 215mm 330mm/);
  assert.doesNotMatch(html, /class="cover-title"/);
});

test("buildPrintableHtml escapes project title", () => {
  const html = buildPrintableHtml({ title: "<script>x</script>" }, chapters);
  assert.ok(!html.includes("<script>x</script>"));
  assert.ok(html.includes("&lt;script&gt;"));
});
