import test from "node:test";
import assert from "node:assert/strict";
import {
  isAutoMethod,
  normalizeRecommendedMethod,
  validateCombineInput,
  mergeAndDeduplicateSources,
  buildCombineSearchQuery,
} from "../src/lib/brainstorm-combine";

test("isAutoMethod detects none, auto, belum tahu, and empty values", () => {
  assert.equal(isAutoMethod("auto"), true);
  assert.equal(isAutoMethod("none"), true);
  assert.equal(isAutoMethod("Belum Tahu"), true);
  assert.equal(isAutoMethod(""), true);
  assert.equal(isAutoMethod("Kuantitatif"), false);
  assert.equal(isAutoMethod("Mixed Method"), false);
});

test("normalizeRecommendedMethod maps AI outputs to valid method options", () => {
  assert.equal(normalizeRecommendedMethod("kuantitatif"), "Kuantitatif");
  assert.equal(normalizeRecommendedMethod("Mixed Method (Campuran)"), "Mixed Method");
  assert.equal(normalizeRecommendedMethod("Research and Development"), "R&D");
  assert.equal(normalizeRecommendedMethod("tidak dikenal", "Eksperimen"), "Eksperimen");
  assert.equal(normalizeRecommendedMethod("tidak dikenal"), "Kualitatif");
});

test("validateCombineInput enforces 2..5 selected titles and clamps output count", () => {
  assert.equal(validateCombineInput([], 3).ok, false);
  assert.equal(validateCombineInput([{ title: "A" }], 3).ok, false);
  assert.equal(validateCombineInput([1, 2, 3, 4, 5, 6], 3).ok, false);

  const ok3 = validateCombineInput([{ title: "A" }, { title: "B" }], 3);
  assert.deepEqual(ok3, { ok: true, count: 3 });

  const okClamp = validateCombineInput([{ title: "A" }, { title: "B" }], 4);
  assert.deepEqual(okClamp, { ok: true, count: 3 });

  assert.deepEqual(validateCombineInput([{ title: "A" }, { title: "B" }], 1), { ok: true, count: 1 });
  assert.deepEqual(validateCombineInput([{ title: "A" }, { title: "B" }], 5), { ok: true, count: 5 });
});

test("mergeAndDeduplicateSources merges existing and fresh sources without duplicates", () => {
  const merged = mergeAndDeduplicateSources(
    [
      [{ title: "Paper A", authors: ["Budi"], year: 2023, doi: "https://doi.org/10.1000/a" }],
      [{ title: "Paper B", authors: ["Ani"], year: 2024 }],
    ],
    [
      { title: "Paper A Duplicate", authors: ["Budi"], year: 2023, doi: "10.1000/A" },
      { title: "paper b", authors: ["Ani"], year: 2024 },
      { title: "Paper C Baru", authors: ["Cici"], year: 2025, doi: "10.1000/c" },
    ],
    20
  );

  assert.equal(merged.length, 3);
  assert.deepEqual(
    merged.map((s) => s.title),
    ["Paper A", "Paper B", "Paper C Baru"]
  );
});

test("buildCombineSearchQuery builds bounded search query", () => {
  const q = buildCombineSearchQuery(
    ["Pengaruh Literasi Digital pada UMKM", "Kesiapan Adopsi AI Sektor Kuliner"],
    "Fokus di Bandung",
    "Manajemen",
    "Kota Bandung"
  );
  assert.ok(q.includes("Literasi Digital"));
  assert.ok(q.includes("Manajemen"));
  assert.ok(q.length <= 220);
});
