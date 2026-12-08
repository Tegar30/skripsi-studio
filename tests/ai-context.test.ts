import test from "node:test";
import assert from "node:assert/strict";
import { buildAiContext, chapterRulesToResolved } from "../src/lib/ai-context";
import { getChapterRules } from "../src/lib/academic/chapter-rules";
import { getMethodProfile } from "../src/lib/academic/methods";

test("empty project yields empty blueprint block but still has preference defaults", () => {
  const ctx = buildAiContext({ project: null, accountSettings: null });
  assert.equal(ctx.blueprintBlock, "");
  assert.equal(ctx.methodLabel, getMethodProfile(null).label);
  assert.ok(ctx.preferenceBlock.includes("Preferensi Tata Letak"));
  assert.equal(ctx.rulesBlock, "");
  assert.equal(ctx.contextBlock, "");
  assert.equal(ctx.refBlock, "");
});

test("blueprint block carries the ADR-0001 source-of-truth header", () => {
  const project = {
    research_blueprint: {
      topik: "Media sosial",
      rumusanMasalah: ["Apakah berpengaruh?"],
      metodePenelitian: "Kuantitatif",
    },
    method: "Kuantitatif",
  } as never;
  const ctx = buildAiContext({
    project,
    chapterNumber: 4,
    blueprintAction: "write",
  });
  assert.ok(ctx.blueprintBlock.includes("SUMBER KEBENARAN"));
  assert.ok(ctx.blueprintBlock.includes("ATURAN BAB HASIL & PEMBAHASAN"));
});

test("rules block merges resolved rules and chapter rules", () => {
  const ctx = buildAiContext({
    resolvedRules: [
      {
        id: "int",
        source: "integrity",
        severity: "locked",
        text: "Dilarang mengarang sitasi.",
        locked: true,
      },
    ],
    chapterRules: getChapterRules({
      chapterNumber: 1,
      subchapterTitle: "Latar Belakang",
      method: getMethodProfile("Kuantitatif"),
      hasData: false,
    }),
  });
  assert.ok(ctx.rulesBlock.includes("=== ATURAN AKTIF ==="));
  assert.ok(ctx.rulesBlock.includes("Dilarang mengarang sitasi."));
});

test("previous context and references render only when provided", () => {
  const ctx = buildAiContext({
    previousContext: "Bab sebelumnya membahas X.",
    references: [
      { citeKey: "Smith2020", authors: ["Smith"], year: 2020, title: "Foo" },
    ],
  });
  assert.ok(ctx.contextBlock.includes("=== KONTEKS BAB SEBELUMNYA ==="));
  assert.ok(ctx.refBlock.includes("Smith2020"));
  assert.ok(ctx.refBlock.includes("Smith"));
});

test("chapterRulesToResolved marks locked severity as locked", () => {
  const rules = getChapterRules({
    chapterNumber: 1,
    subchapterTitle: "Latar Belakang",
    method: getMethodProfile("Kualitatif"),
    hasData: false,
  });
  const resolved = chapterRulesToResolved(rules);
  assert.ok(resolved.length > 0);
  assert.ok(resolved.every((r) => r.source === "default"));
  assert.ok(resolved.every((r) => r.locked === (r.severity === "locked")));
});
