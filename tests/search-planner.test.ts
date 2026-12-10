import test from "node:test";
import assert from "node:assert/strict";
import {
  parseSearchPlan,
  heuristicPlan,
  buildPlannerPrompt,
  type SearchPlan,
} from "../src/lib/search/query-planner";

const VALID_JSON = JSON.stringify({
  categories: [
    { name: "academic", keywords: "literasi keuangan UMKM" },
    { name: "bps", keywords: "inflasi", regionCode: "0000" },
  ],
});

const JSON_WITH_FENCE = `\`\`\`json\n${VALID_JSON}\n\`\`\``;

const INVALID_JSON = '{"categories": [{"name": "academic", "keywords": "test"';

test("parseSearchPlan JSON valid mengembalikan plan dengan ≤3 kategori", () => {
  const plan = parseSearchPlan(VALID_JSON);
  assert.ok(plan);
  assert.ok(Array.isArray(plan.categories));
  assert.ok(plan.categories.length <= 3);
  assert.equal(plan.categories[0].name, "academic");
  assert.equal(plan.categories[1].name, "bps");
  assert.equal(plan.categories[1].regionCode, "0000");
});

test("parseSearchPlan blok kode \`\`\`json diparsing dengan benar", () => {
  const plan = parseSearchPlan(JSON_WITH_FENCE);
  assert.ok(plan);
  assert.equal(plan.categories.length, 2);
});

test("parseSearchPlan JSON rusak mengembalikan null (fallback ke heuristik)", () => {
  const plan = parseSearchPlan(INVALID_JSON);
  assert.equal(plan, null);
});

test("parseSearchPlan kategori tidak dikenal dibuang", () => {
  const weird = JSON.stringify({
    categories: [
      { name: "academic", keywords: "test" },
      { name: "unknown", keywords: "test" },
    ],
  });
  const plan = parseSearchPlan(weird);
  assert.ok(plan);
  assert.equal(plan.categories.length, 1);
  assert.equal(plan.categories[0].name, "academic");
});

test("parseSearchPlan lebih dari 3 kategori dipotong ke 3 teratas", () => {
  const many = JSON.stringify({
    categories: [
      { name: "academic", keywords: "1" },
      { name: "news", keywords: "2" },
      { name: "bps", keywords: "3" },
      { name: "regulation", keywords: "4" },
      { name: "bmkg", keywords: "5" },
    ],
  });
  const plan = parseSearchPlan(many);
  assert.ok(plan);
  assert.equal(plan.categories.length, 3);
});

test("heuristicPlan mendeteksi kata kunci bps/regulation/news/bmkg/academic", () => {
  const plan = heuristicPlan("inflasi BPS statistik");
  assert.ok(plan.categories.some((c) => c.name === "bps"));
  assert.ok(plan.categories.some((c) => c.name === "academic"));

  const plan2 = heuristicPlan("undang-undang pajak peraturan bpk");
  assert.ok(plan2.categories.some((c) => c.name === "regulation"));

  const plan3 = heuristicPlan("gempa cuaca BMKG");
  assert.ok(plan3.categories.some((c) => c.name === "bmkg"));

  const plan4 = heuristicPlan("berita terbaru harga minyak");
  assert.ok(plan4.categories.some((c) => c.name === "news"));

  const plan5 = heuristicPlan("literasi keuangan UMKM jurnal");
  assert.ok(plan5.categories.some((c) => c.name === "academic"));
});

test("heuristicPlan regionCode default 0000 untuk bps, opsional untuk bmkg", () => {
  const plan = heuristicPlan("inflasi BPS Jakarta 31.71.01");
  const bpsCat = plan.categories.find((c) => c.name === "bps");
  assert.ok(bpsCat?.regionCode);
});

test("buildPlannerPrompt mengandung topik, subbab, dan kategori yang tersedia", () => {
  const prompt = buildPlannerPrompt({
    topic: "Inflasi dan UMKM",
    subchapterTitle: "Latar Belakang",
    field: "Ekonomi",
    location: "Jakarta",
  });
  assert.match(prompt, /Inflasi dan UMKM/);
  assert.match(prompt, /Latar Belakang/);
  assert.match(prompt, /Ekonomi/);
  assert.match(prompt, /Jakarta/);
  assert.match(prompt, /academic|bps|news|regulation|bmkg/);
});

test("buildPlannerPrompt menginstruksikan output JSON ketat tanpa teks tambahan", () => {
  const prompt = buildPlannerPrompt({
    topic: "Test",
    subchapterTitle: "Test",
    field: "Test",
    location: "Test",
  });
  assert.match(prompt, /JSON/);
  assert.match(prompt, /tanpa teks|hanya JSON|no text/i);
});
