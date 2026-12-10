import test from "node:test";
import assert from "node:assert/strict";
import {
  buildFullDocSections,
  updateFullDocSection,
  syncFullDocSectionsAsync,
  type FullScrollSection,
} from "@/lib/full-doc-sync";
import type { Chapter } from "@/lib/types";

function makeChapter(
  overrides: Partial<Chapter> & { id: string; chapter_number: number }
): Chapter {
  return {
    title: `Bab ${overrides.chapter_number}`,
    subchapters: [],
    content: "",
    is_locked: false,
    ...overrides,
  };
}

test("build: urutkan chapter berdasarkan chapter_number", () => {
  const sections = buildFullDocSections(
    [
      makeChapter({
        id: "c2",
        chapter_number: 2,
        subchapters: [{ id: "2.1", title: "Dua" }],
      }),
      makeChapter({
        id: "c1",
        chapter_number: 1,
        subchapters: [{ id: "1.1", title: "Satu" }],
      }),
    ],
    new Map()
  );
  assert.deepEqual(
    sections.map((s) => s.subId),
    ["1.1", "2.1"]
  );
});

test("build: skip subchapter enabled=false", () => {
  const sections = buildFullDocSections(
    [
      makeChapter({
        id: "c1",
        chapter_number: 1,
        subchapters: [
          { id: "1.1", title: "Aktif" },
          { id: "1.2", title: "Nonaktif", enabled: false },
        ],
      }),
    ],
    new Map()
  );
  assert.deepEqual(
    sections.map((s) => s.subId),
    ["1.1"]
  );
});

test("build: content kosong pakai placeholder italic", () => {
  const sections = buildFullDocSections(
    [
      makeChapter({
        id: "c1",
        chapter_number: 1,
        subchapters: [{ id: "1.1", title: "Satu" }],
      }),
    ],
    new Map()
  );
  assert.match(sections[0].html, /Belum ada isi/);
});

test("build: content terisi pakai academicTextToHtml", () => {
  const sections = buildFullDocSections(
    [
      makeChapter({
        id: "c1",
        chapter_number: 1,
        subchapters: [{ id: "1.1", title: "Satu" }],
      }),
    ],
    new Map([["1.1", "Paragraf isi"]])
  );
  assert.match(sections[0].html, /Paragraf isi/);
  assert.doesNotMatch(sections[0].html, /Belum ada isi/);
});

test("build: isLocked true bila chapter terkunci", () => {
  const sections = buildFullDocSections(
    [
      makeChapter({
        id: "c1",
        chapter_number: 1,
        is_locked: true,
        subchapters: [{ id: "1.1", title: "Satu" }],
      }),
    ],
    new Map()
  );
  assert.equal(sections[0].isLocked, true);
});

test("build: isLocked true bila subchapter terkunci", () => {
  const sections = buildFullDocSections(
    [
      makeChapter({
        id: "c1",
        chapter_number: 1,
        subchapters: [{ id: "1.1", title: "Satu", locked: true }],
      }),
    ],
    new Map()
  );
  assert.equal(sections[0].isLocked, true);
});

test("update: ganti html hanya pada subId target", () => {
  const sections: FullScrollSection[] = [
    {
      chapterNumber: 1,
      chapterTitle: "Bab 1",
      subId: "1.1",
      subTitle: "A",
      html: "<p>lama</p>",
      isLocked: false,
    },
    {
      chapterNumber: 1,
      chapterTitle: "Bab 1",
      subId: "1.2",
      subTitle: "B",
      html: "<p>tetap</p>",
      isLocked: false,
    },
  ];
  const next = updateFullDocSection(sections, "1.1", "baru");
  assert.match(next[0].html, /baru/);
  assert.equal(next[1].html, "<p>tetap</p>");
  // immutability: array asli tidak berubah
  assert.equal(sections[0].html, "<p>lama</p>");
});

test("update: teks kosong jatuh ke placeholder", () => {
  const sections: FullScrollSection[] = [
    {
      chapterNumber: 1,
      chapterTitle: "Bab 1",
      subId: "1.1",
      subTitle: "A",
      html: "<p>lama</p>",
      isLocked: false,
    },
  ];
  const next = updateFullDocSection(sections, "1.1", "");
  assert.match(next[0].html, /Belum ada isi/);
});

test("syncAsync: pakai live text untuk current subchapter tanpa load", async () => {
  const loaded: string[] = [];
  const sections = await syncFullDocSectionsAsync(
    "proj",
    [
      makeChapter({
        id: "c1",
        chapter_number: 1,
        subchapters: [
          { id: "1.1", title: "A" },
          { id: "1.2", title: "B" },
        ],
      }),
    ],
    "1.1",
    "live text",
    async (_projectId, subId) => {
      loaded.push(subId);
      return "disk text";
    }
  );
  // current subchapter tidak di-load dari disk
  assert.deepEqual(loaded, ["1.2"]);
  assert.match(sections[0].html, /live text/);
  assert.match(sections[1].html, /disk text/);
});

import { sheetDimensions } from "@/components/studio/WordEditor";

test("buildFullDocSections carries subchapter landscape flag", () => {
  const sections = buildFullDocSections(
    [
      {
        id: "bab1",
        chapter_number: 1,
        title: "Pendahuluan",
        subchapters: [
          { id: "1.1", title: "Latar Belakang", landscape: true },
          { id: "1.2", title: "Rumusan", landscape: false },
        ],
        is_locked: false,
        content: "",
      },
    ],
    new Map()
  );
  assert.equal(sections[0].landscape, true);
  assert.equal(sections[1].landscape, false);
});

test("sheetDimensions swaps width and height for landscape preview", () => {
  assert.deepEqual(sheetDimensions({ widthPx: 794, heightPx: 1123 }, false), {
    widthPx: 794,
    heightPx: 1123,
  });
  assert.deepEqual(sheetDimensions({ widthPx: 794, heightPx: 1123 }, true), {
    widthPx: 1123,
    heightPx: 794,
  });
});

import {
  collectSearchText,
  searchFromPos,
  toPmRange,
} from "@/components/studio/WordEditor";

function fakeEditor() {
  const nodes = [
    { isText: true, text: "alpha " },
    { isText: true, text: "beta alpha" },
  ];
  const positions = [0, 10];
  return {
    state: {
      doc: {
        descendants(
          cb: (n: { isText: boolean; text?: string }, pos: number) => void
        ) {
          nodes.forEach((n, i) => cb(n, positions[i]));
        },
      },
    },
  };
}

test("collectSearchText flattens text nodes and maps back to PM positions", () => {
  const { text, map } = collectSearchText(fakeEditor() as never);
  assert.equal(text, "alpha \nbeta alpha\n");
  assert.deepEqual(toPmRange(0, map), { from: 0, to: 0 });
  assert.deepEqual(toPmRange(0, map, 3), { from: 0, to: 3 });
  const second = toPmRange(12, map);
  assert.equal(second?.from, 15);
  assert.equal(searchFromPos(text, map, 15), 12);
});
