import test from "node:test";
import assert from "node:assert/strict";
import {
  collectSubtreeGeneration,
  materializeSubtreeGeneration,
  type SubtreeAiRequest,
} from "@/lib/ai-generation-engine";
import type { Chapter, SubChapter } from "@/lib/types";

test("collectSubtreeGeneration skips locked parent write and writes unlocked children", async () => {
  const calls: SubtreeAiRequest[] = [];
  const allSubchapters: SubChapter[] = [
    {
      id: "1.1",
      title: "Latar Belakang",
      level: 2,
      order: 1,
      enabled: true,
      locked: true,
    },
    {
      id: "1.1.1",
      title: "Konteks Masalah",
      parent_id: "1.1",
      level: 3,
      order: 1,
      enabled: true,
      locked: false,
    },
    {
      id: "1.1.2",
      title: "Urgensi",
      parent_id: "1.1",
      level: 3,
      order: 2,
      enabled: true,
      locked: true,
    },
  ];

  const result = await collectSubtreeGeneration({
    rootSub: allSubchapters[0],
    allSubchapters,
    deps: {
      callAi: async (req) => {
        calls.push(req);
        return `Teks untuk ${req.subchapterId}`;
      },
    },
  });

  assert.equal(calls.length, 1);
  assert.equal(calls[0].subchapterId, "1.1.1");
  assert.deepEqual(result.generatedTexts, {
    "1.1.1": "Teks untuk 1.1.1",
  });
  assert.equal(result.spawnRecords.length, 0);
  assert.equal(result.lastText, "Teks untuk 1.1.1");
});

test("collectSubtreeGeneration writes intro prompt for unlocked parent with children then recurses", async () => {
  const calls: SubtreeAiRequest[] = [];
  const allSubchapters: SubChapter[] = [
    {
      id: "2.1",
      title: "Kajian Teori",
      level: 2,
      order: 1,
      enabled: true,
      locked: false,
    },
    {
      id: "2.1.1",
      title: "Definisi",
      parent_id: "2.1",
      level: 3,
      order: 1,
      enabled: true,
      locked: false,
    },
  ];

  const result = await collectSubtreeGeneration({
    rootSub: allSubchapters[0],
    allSubchapters,
    deps: {
      callAi: async (req) => {
        calls.push(req);
        return `Isi ${req.subchapterId}`;
      },
    },
  });

  assert.equal(calls.length, 2);
  assert.equal(calls[0].subchapterId, "2.1");
  assert.match(calls[0].prompt ?? "", /1 paragraf pengantar singkat/);
  assert.equal(calls[1].subchapterId, "2.1.1");
  assert.equal(calls[1].previousSubchapterText, "Isi 2.1");
  assert.deepEqual(result.generatedTexts, {
    "2.1": "Isi 2.1",
    "2.1.1": "Isi 2.1.1",
  });
});

test("collectSubtreeGeneration + materializeSubtreeGeneration spawn H3 children, renumber once, and remap texts", async () => {
  const rootSub: SubChapter = {
    id: "2.1",
    title: "Tinjauan Pustaka",
    level: 2,
    order: 1,
    enabled: true,
    locked: false,
  };
  const baseChapter: Chapter = {
    id: "bab-2",
    chapter_number: 2,
    title: "Tinjauan Pustaka",
    content: "",
    is_locked: false,
    subchapters: [rootSub],
  };

  const collected = await collectSubtreeGeneration({
    rootSub,
    allSubchapters: baseChapter.subchapters,
    deps: {
      callAi: async () =>
        [
          "Paragraf pengantar utama.",
          "### Konsep Dasar",
          "Penjelasan konsep dasar.",
          "### Penelitian Terdahulu",
          "Ringkasan penelitian terdahulu.",
        ].join("\n\n"),
    },
  });

  assert.equal(collected.spawnRecords.length, 1);
  assert.equal(collected.generatedTexts["2.1"], "Paragraf pengantar utama.");

  const materialized = materializeSubtreeGeneration({
    baseChapter,
    generatedTexts: collected.generatedTexts,
    spawnRecords: collected.spawnRecords,
    createSeed: () => "seed1234",
  });

  assert.equal(materialized.spawnedCount, 2);
  assert.equal(materialized.renumberedChapter.subchapters.length, 3);
  assert.equal(materialized.remappedTexts["2.1"], "Paragraf pengantar utama.");
  assert.match(materialized.finalChapter.content, /Paragraf pengantar utama/);
});

test("collectSubtreeGeneration stores full text with empty spawnRecords when leaf has no H3/H4", async () => {
  const rootSub: SubChapter = {
    id: "1.2",
    title: "Rumusan Masalah",
    level: 2,
    order: 2,
    enabled: true,
    locked: false,
  };

  const collected = await collectSubtreeGeneration({
    rootSub,
    allSubchapters: [rootSub],
    deps: {
      callAi: async () => "Rumusan masalah penelitian ini adalah...",
    },
  });

  assert.equal(collected.spawnRecords.length, 0);
  assert.deepEqual(collected.generatedTexts, {
    "1.2": "Rumusan masalah penelitian ini adalah...",
  });
});
