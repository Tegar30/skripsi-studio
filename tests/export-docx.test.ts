import test from "node:test";
import assert from "node:assert/strict";
import { Packer } from "docx";
import { buildDocxDocument } from "@/lib/exportDocx";
import { CAPTION_LINE, academicTextToHtml } from "@/lib/rich-text";
import type { Project } from "@/lib/types";

test("buildDocxDocument handles null/missing project fields without crashing", async () => {
  const minimalProject = {
    id: "p-empty",
    chapters: [
      {
        id: "bab1",
        chapter_number: 1,
        title: "Pendahuluan",
        subchapters: [],
        content: "## 1.1 Latar Belakang\nParagraf awal.\n\nB. Poin kedua\n\n| Kolom A | Kolom B |\n| --- | --- |\n| Nilai 1 | Nilai 2 |",
        is_locked: false,
      },
    ],
  } as unknown as Project;

  const doc = await buildDocxDocument(minimalProject, undefined, undefined, [
    {
      authors: ["Sugiyono"],
      year: 2022,
      title: "Metode Penelitian Kuantitatif",
      journal: "Alfabeta",
    },
  ]);

  const buffer = await Packer.toBuffer(doc);
  assert.ok(buffer.byteLength > 1000);
});

test("buildDocxDocument supports F4 / Folio paper size and chapter_arabic_arabic", async () => {
  const project = {
    id: "p-f4",
    title: "Uji F4",
    research_type: "Skripsi",
    student_name: "Budi",
    student_nim: "12345",
    major: "Informatika",
    faculty: "Teknik",
    university_name: "Universitas Uji",
    layout_preferences: {
      paper_size: "F4 / Folio",
      body_page_start: "chapter_arabic_arabic",
      chapter_number_format: "arab",
      page_number_position: "bottom_center_all",
    },
    chapters: [
      {
        id: "bab1",
        chapter_number: 1,
        title: "PENDAHULUAN",
        subchapters: [],
        content: "Isi bab 1.",
        is_locked: false,
      },
    ],
  } as unknown as Project;

  const doc = await buildDocxDocument(project);
  const buffer = await Packer.toBuffer(doc);
  assert.ok(buffer.byteLength > 1000);
});

test("CAPTION_LINE matches formal table/figure captions but not prose sentences", () => {
  assert.ok(CAPTION_LINE.test("Tabel 1.1 Distribusi Responden"));
  assert.ok(CAPTION_LINE.test("Gambar 2.3 Kerangka Pemikiran"));
  assert.ok(!CAPTION_LINE.test("Tabel tersebut menunjukkan peningkatan signifikan."));
  assert.ok(!CAPTION_LINE.test("Gambar di atas menjelaskan alur penelitian."));

  const proseHtml = academicTextToHtml("Tabel tersebut menunjukkan peningkatan.");
  assert.ok(!proseHtml.includes('text-align:center'));
});
