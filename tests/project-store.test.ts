import test from "node:test";
import assert from "node:assert/strict";
import {
  getDefaultChapters,
  normalizeChapterTitle,
  renumberChapterSubchapters,
  extractSubchapterContent,
  mergeChapterContent,
  extractPreviousChapterContext,
  collectDescendantSubchapters,
  toRomanNumeral,
} from "@/lib/project-store";
import type { Chapter, Project } from "@/lib/types";

test("getDefaultChapters returns standard Bab I-V", () => {
  const chapters = getDefaultChapters();
  assert.equal(chapters.length, 5);
  assert.ok(
    chapters.every((c) => c.chapter_number >= 1 && c.chapter_number <= 5)
  );
});

test("normalizeChapterTitle strips repeated BAB prefixes", () => {
  assert.equal(
    normalizeChapterTitle("BAB I: BAB 1 - PENDAHULUAN"),
    "PENDAHULUAN"
  );
  assert.equal(
    normalizeChapterTitle("Bab IV. Hasil dan Pembahasan"),
    "Hasil dan Pembahasan"
  );
});

test("renumberChapterSubchapters renumbers nested hierarchy and produces idMap", () => {
  const chapter: Chapter = {
    id: "bab1",
    chapter_number: 1,
    title: "PENDAHULUAN",
    content: "",
    is_locked: false,
    subchapters: [
      { id: "old-a", title: "Latar Belakang", order: 1 },
      { id: "old-b", title: "Konteks", parent_id: "old-a", level: 3, order: 1 },
      { id: "old-c", title: "Rumusan Masalah", order: 2 },
    ],
  };

  const { chapter: next, idMap } = renumberChapterSubchapters(chapter);
  assert.deepEqual(
    next.subchapters.map((s) => s.id),
    ["1.1", "1.1.1", "1.2"]
  );
  assert.equal(next.subchapters[1].parent_id, "1.1");
  assert.equal(idMap["old-a"], "1.1");
  assert.equal(idMap["old-b"], "1.1.1");
  assert.equal(idMap["old-c"], "1.2");
});

test("mergeChapterContent and extractSubchapterContent round-trip subchapter text", () => {
  const chapter: Chapter = {
    id: "bab1",
    chapter_number: 1,
    title: "PENDAHULUAN",
    content: "",
    is_locked: false,
    subchapters: [
      { id: "1.1", title: "Latar Belakang", order: 1 },
      { id: "1.2", title: "Rumusan Masalah", order: 2 },
    ],
  };

  const merged = mergeChapterContent(
    chapter,
    "1.1",
    "Paragraf latar belakang.",
    {
      "1.2": "Bagaimana pengaruh X terhadap Y?",
    }
  );
  const updated = { ...chapter, content: merged };

  assert.equal(
    extractSubchapterContent(updated, "1.1"),
    "Paragraf latar belakang."
  );
  assert.equal(
    extractSubchapterContent(updated, "1.2"),
    "Bagaimana pengaruh X terhadap Y?"
  );
});

test("mergeChapterContent handles landscape flag idempotently", () => {
  const chapter: Chapter = {
    id: "bab4",
    chapter_number: 4,
    title: "HASIL",
    content: "## 4.1 Tabel\n[LANDSCAPE]\nIsi lama",
    is_locked: false,
    subchapters: [{ id: "4.1", title: "Tabel", order: 1, landscape: true }],
  };
  const merged = mergeChapterContent(
    chapter,
    "4.1",
    "[LANDSCAPE]\nIsi baru",
    {}
  );
  assert.equal((merged.match(/\[LANDSCAPE\]/g) ?? []).length, 1);
});

test("extractPreviousChapterContext pulls prior chapter sections only", () => {
  const project = {
    id: "p1",
    title: "Uji",
    chapters: [
      {
        id: "bab1",
        chapter_number: 1,
        title: "PENDAHULUAN",
        is_locked: false,
        subchapters: [{ id: "1.1", title: "Rumusan Masalah" }],
        content: "## 1.1 Rumusan Masalah\nApakah ada pengaruh signifikan?",
      },
      {
        id: "bab2",
        chapter_number: 2,
        title: "TINJAUAN PUSTAKA",
        is_locked: false,
        subchapters: [{ id: "2.1", title: "Teori" }],
        content: "## 2.1 Teori\nIsi bab 2.",
      },
    ],
  } as Project;

  const ctx = extractPreviousChapterContext(project, 2);
  assert.match(ctx, /Rumusan masalah/i);
  assert.match(ctx, /pengaruh signifikan/i);
  assert.doesNotMatch(ctx, /Isi bab 2/);
  assert.equal(toRomanNumeral(6), "VI");
});

test("extractPreviousChapterContext clips long Latar Belakang and includes Bab IV for Bab V", () => {
  const longBg = "A".repeat(800);
  const project = {
    id: "p2",
    title: "Uji",
    chapters: [
      {
        id: "bab1",
        chapter_number: 1,
        title: "PENDAHULUAN",
        is_locked: false,
        subchapters: [
          { id: "1.1", title: "Latar Belakang" },
          { id: "1.2", title: "Rumusan Masalah" },
        ],
        content: `## 1.1 Latar Belakang\n${longBg}\n\n## 1.2 Rumusan Masalah\nBagaimana X?`,
      },
      {
        id: "bab4",
        chapter_number: 4,
        title: "HASIL DAN PEMBAHASAN",
        is_locked: false,
        subchapters: [{ id: "4.1", title: "Hasil Penelitian" }],
        content:
          "## 4.1 Hasil Penelitian\nTemuan utama menunjukkan peningkatan 20%.",
      },
    ],
  } as Project;

  const ctx = extractPreviousChapterContext(project, 5);
  assert.ok(ctx.includes("…"), "long section should be clipped");
  assert.match(ctx, /Bagaimana X\?/);
  assert.match(ctx, /Temuan utama menunjukkan peningkatan 20%/);
});

test("collectDescendantSubchapters returns enabled descendants in depth-first order", () => {
  const subs = [
    { id: "1.5", title: "Ruang Lingkup", order: 5, parent_id: null },
    { id: "1.5.2", title: "Ruang Lingkup Materi", order: 2, parent_id: "1.5" },
    { id: "1.5.1", title: "Ruang Lingkup Wilayah", order: 1, parent_id: "1.5" },
    { id: "1.5.1.1", title: "Lokasi Khusus", order: 1, parent_id: "1.5.1" },
    {
      id: "1.5.3",
      title: "Nonaktif",
      order: 3,
      parent_id: "1.5",
      enabled: false,
    },
    { id: "1.6", title: "Sistematika", order: 6, parent_id: null },
  ];

  const descendants = collectDescendantSubchapters(subs, "1.5");
  assert.deepEqual(
    descendants.map((s) => s.id),
    ["1.5.1", "1.5.1.1", "1.5.2"]
  );
  assert.deepEqual(collectDescendantSubchapters(subs, "1.6"), []);
});

test("sortSubchaptersHierarchically places child subchapters right under their parent", async () => {
  const { sortSubchaptersHierarchically } =
    await import("../src/lib/project-store");
  const sorted = sortSubchaptersHierarchically([
    { id: "1.5", title: "Ruang Lingkup", level: 2, order: 5, enabled: true },
    {
      id: "1.6",
      title: "Kerangka Pemikiran",
      level: 2,
      order: 6,
      enabled: true,
    },
    {
      id: "1.7",
      title: "Sistematika Penulisan",
      level: 2,
      order: 7,
      enabled: true,
    },
    {
      id: "1.5.1",
      title: "Ruang Lingkup Wilayah",
      parent_id: "1.5",
      level: 3,
      order: 1,
      enabled: true,
    },
    {
      id: "1.5.2",
      title: "Ruang Lingkup Materi",
      parent_id: "1.5",
      level: 3,
      order: 2,
      enabled: true,
    },
  ]);
  assert.deepEqual(
    sorted.map((s) => s.id),
    ["1.5", "1.5.1", "1.5.2", "1.6", "1.7"]
  );
});
