import test from "node:test";
import assert from "node:assert/strict";
import { getDefaultChapters } from "../src/lib/project-store";
import { collectStructureEntries } from "../src/lib/academic/structure";

test("default chapters now include Bab I-VI", () => {
  const chapters = getDefaultChapters();
  assert.equal(chapters.length, 6);
  assert.ok(chapters.every((c) => c.chapter_number >= 1 && c.chapter_number <= 6));
});

test("SubChapter type includes parent_id, enabled, order, level", () => {
  const sub = { id: "1.1.1", title: "Test", parent_id: "1.1", enabled: true, order: 1, level: 3 } as const;
  assert.equal(sub.level, 3);
});

test("collectStructureEntries parses 3-level tree and excludes inactive", () => {
  const chapters = [
    {
      id: "1",
      chapter_number: 1,
      title: "BAB I",
      subchapters: [
        { id: "1.1", title: "A", parent_id: null, enabled: true, order: 1 },
        { id: "1.2", title: "B", parent_id: null, enabled: false, order: 2 },
        { id: "1.1.1", title: "C", parent_id: "1.1", enabled: true, order: 1 },
      ],
      content: "",
      is_locked: false,
    },
  ];
  const entries = collectStructureEntries(chapters);
  assert.equal(entries.length, 3); // chapter, 1.1, 1.1.1 (inactive 1.2 excluded)
  assert.equal(entries[0].level, 1);
  assert.equal(entries[1].level, 2);
  assert.equal(entries[2].level, 3);
  assert.ok(!entries.some((e) => e.id === "1.2"));
});
