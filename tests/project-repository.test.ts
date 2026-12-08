import test from "node:test";
import assert from "node:assert/strict";
import {
  createInMemoryProjectRepository,
  mapChapterRows,
} from "../src/lib/project-repository";
import type { Project } from "../src/lib/types";

test("mapChapterRows handles null/non-array and normalizes missing fields", () => {
  assert.deepEqual(mapChapterRows(null), []);
  assert.deepEqual(mapChapterRows("invalid"), []);
  assert.deepEqual(
    mapChapterRows([{ id: "c1", chapter_number: 1, title: "BAB I" }]),
    [
      {
        id: "c1",
        chapter_number: 1,
        title: "BAB I",
        subchapters: [],
        content: "",
        is_locked: false,
      },
    ]
  );
});

test("in-memory repository enforces userId and includeGuideline on get", async () => {
  const seed = [
    {
      id: "p1",
      user_id: "u1",
      title: "Skripsi A",
      method: "Kuantitatif",
      stage: "drafting",
      chapters: [],
    } as unknown as Project,
  ];
  const repo = createInMemoryProjectRepository(seed);

  assert.equal(await repo.get("missing"), null);
  assert.equal(await repo.get("p1", { userId: "u2" }), null);

  const found = await repo.get("p1", { userId: "u1", includeGuideline: true });
  assert.ok(found);
  assert.equal(found.title, "Skripsi A");
  assert.ok(found.guideline);
});

test("in-memory repository saveChapters upserts, drops orphans, and preserves content", async () => {
  const seed = [
    {
      id: "p1",
      title: "Skripsi A",
      method: "Kuantitatif",
      stage: "drafting",
      chapters: [
        {
          id: "c1",
          chapter_number: 1,
          title: "BAB I",
          subchapters: [],
          content: "Isi lama",
          is_locked: false,
        },
        {
          id: "c2",
          chapter_number: 2,
          title: "BAB II",
          subchapters: [],
          content: "Akan dihapus",
          is_locked: false,
        },
      ],
    } as unknown as Project,
  ];
  const repo = createInMemoryProjectRepository(seed);

  await repo.saveChapters("p1", [
    {
      chapter_number: 1,
      title: "BAB I: Pendahuluan",
      subchapters: [],
      is_locked: true,
    },
  ]);

  const updated = await repo.get("p1");
  assert.equal(updated?.chapters?.length, 1);
  assert.equal(updated?.chapters?.[0].title, "BAB I: Pendahuluan");
  assert.equal(updated?.chapters?.[0].content, "Isi lama");
  assert.equal(updated?.chapters?.[0].is_locked, true);

  await repo.saveChapters("p1", []);
  const cleared = await repo.get("p1");
  assert.equal(cleared?.chapters?.length, 0);
});

test("mapChapterRows sorts chapters ascending by chapter_number", () => {
  const mapped = mapChapterRows([
    { id: "c5", chapter_number: 5, title: "BAB V" },
    { id: "c1", chapter_number: 1, title: "BAB I" },
    { id: "c3", chapter_number: 3, title: "BAB III" },
    { id: "c2", chapter_number: 2, title: "BAB II" },
    { id: "c4", chapter_number: 4, title: "BAB IV" },
  ]);
  assert.deepEqual(
    mapped.map((c) => c.chapter_number),
    [1, 2, 3, 4, 5]
  );
});
