import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { heuristicPlan } from "../src/lib/search/query-planner";

describe("heuristicPlan Latar Belakang multi-source", () => {
  it("selects bps, academic, and regulation for economic/land-use Latar Belakang", () => {
    const plan = heuristicPlan(
      "Pengaruh Alih Fungsi Lahan Pertanian terhadap Struktur Ekonomi Wilayah di Kota Pekanbaru",
      "1.1 Latar Belakang"
    );
    const names = plan.categories.map((c) => c.name);
    assert.equal(names.length, 3);
    assert.ok(names.includes("bps"));
    assert.ok(names.includes("academic"));
    assert.ok(names.includes("regulation"));
  });

  it("adds news and regulation alongside academic for general Latar Belakang", () => {
    const plan = heuristicPlan(
      "Analisis Sentimen Media Sosial",
      "1.1 Latar Belakang"
    );
    assert.deepEqual(
      plan.categories.map((c) => c.name),
      ["academic", "news", "regulation"]
    );
  });

  it("keeps backward-compatible academic-only plan when subchapterTitle is omitted", () => {
    const plan = heuristicPlan("Analisis Sentimen Media Sosial");
    assert.deepEqual(
      plan.categories.map((c) => c.name),
      ["academic"]
    );
  });
});
