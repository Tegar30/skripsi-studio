import test from "node:test";
import assert from "node:assert/strict";
import { Packer } from "docx";
import {
  areAllChaptersComplete,
  buildAutoAbstractLines,
  buildAutoEnglishAbstractLines,
  buildBibliographyParagraphs,
  buildCoverSection,
  buildDocxDocument,
  buildFrontMatterSection,
  extractSyncedCaptions,
  formatAutoSourceLine,
  hasFollowingSourceLine,
  landscapePageSize,
  stripPlaceholderMarkers,
} from "@/lib/exportDocx";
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
        content:
          "## 1.1 Latar Belakang\nParagraf awal.\n\nB. Poin kedua\n\n| Kolom A | Kolom B |\n| --- | --- |\n| Nilai 1 | Nilai 2 |",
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

test("landscapePageSize menukar lebar dan tinggi hanya saat landscape", () => {
  assert.deepEqual(landscapePageSize(false, 11906, 16838), {
    width: 11906,
    height: 16838,
  });
  assert.deepEqual(landscapePageSize(true, 11906, 16838), {
    width: 16838,
    height: 11906,
  });
});

test("landscape section carries LANDSCAPE orientation and swapped size", async () => {
  const { PageOrientation } = await import("docx");
  const doc = await buildDocxDocument({
    id: "p",
    title: "Uji",
    chapters: [
      {
        id: "1",
        chapter_number: 1,
        title: "Pendahuluan",
        subchapters: [],
        is_locked: false,
        content:
          "Portrait awal.\n[LANDSCAPE]\nTabel 1.1 Data\n| A | B |\n| --- | --- |\n| 1 | 2 |\nSumber: Olahan (2026)\nPortrait akhir.",
      },
    ],
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
  } as any);

  // Reaches into docx internals to assert OOXML page size, which has no public API.
  /* eslint-disable @typescript-eslint/no-explicit-any */
  const body = (doc as any).Document.View.Body;
  const allSections = [
    ...(body.sectionParagraphs?.values() || []),
    ...(body.sections || []),
  ];
  const pageSizeAttrs = (section: any) => {
    const pgSz = section.root.find((e: any) => e.rootKey === "w:pgSz");
    return Object.fromEntries(
      Object.values(pgSz.root[0].root).map((v: any) => [v.key, v.value])
    );
  };

  const landscapeSection = allSections.find(
    (s: any) => pageSizeAttrs(s)["w:orient"] === PageOrientation.LANDSCAPE
  );
  /* eslint-enable @typescript-eslint/no-explicit-any */
  assert.ok(landscapeSection);
  const landscapeAttrs = pageSizeAttrs(landscapeSection);
  assert.equal(landscapeAttrs["w:w"], 16838);
  assert.equal(landscapeAttrs["w:h"], 11906);

  const portraitAttrs = pageSizeAttrs(allSections[0]);
  assert.equal(portraitAttrs["w:w"], 11906);
  assert.equal(portraitAttrs["w:h"], 16838);
  assert.equal(portraitAttrs["w:orient"], PageOrientation.PORTRAIT);
});

test("CAPTION_LINE matches formal table/figure captions but not prose sentences", () => {
  assert.ok(CAPTION_LINE.test("Tabel 1.1 Distribusi Responden"));
  assert.ok(CAPTION_LINE.test("Gambar 2.3 Kerangka Pemikiran"));
  assert.ok(
    !CAPTION_LINE.test("Tabel tersebut menunjukkan peningkatan signifikan.")
  );
  assert.ok(!CAPTION_LINE.test("Gambar di atas menjelaskan alur penelitian."));

  const proseHtml = academicTextToHtml(
    "Tabel tersebut menunjukkan peningkatan."
  );
  assert.ok(!proseHtml.includes("text-align:center"));
});

test("extractSyncedCaptions collects full table and figure captions without prose", () => {
  const result = extractSyncedCaptions([
    {
      id: "4",
      chapter_number: 4,
      title: "Hasil",
      subchapters: [],
      is_locked: false,
      content:
        "<p>Tabel 4.1 Karakteristik Responden</p><p>Tabel tersebut menjelaskan data.</p><p>Gambar 4.1 Diagram Alur</p>",
    },
  ]);

  assert.deepEqual(result.tables, ["Tabel 4.1 Karakteristik Responden"]);
  assert.deepEqual(result.figures, ["Gambar 4.1 Diagram Alur"]);
});

test("areAllChaptersComplete and buildAutoAbstractLines work for completed 5-chapter manuscript", async () => {
  const sampleText =
    "<p>Penelitian ini menganalisis pengaruh literasi digital terhadap produktivitas belajar mahasiswa di perguruan tinggi secara komprehensif dan terstruktur.</p>".repeat(
      2
    );
  const incomplete = [1, 2, 3, 4].map((n) => ({
    id: String(n),
    chapter_number: n,
    title: `BAB ${n}`,
    subchapters: [],
    is_locked: false,
    content: sampleText,
  }));
  assert.equal(areAllChaptersComplete(incomplete), false);

  const complete = [
    ...incomplete,
    {
      id: "5",
      chapter_number: 5,
      title: "BAB 5",
      subchapters: [],
      is_locked: false,
      content: sampleText,
    },
  ];
  assert.equal(areAllChaptersComplete(complete), true);

  const project = {
    id: "p-full",
    user_id: "u1",
    title: "Literasi Digital Mahasiswa",
    research_type: "Skripsi S1",
    method: "kuantitatif",
    stage: "full",
    student_name: "Tegar",
    student_nim: "2021001",
    university_name: "Universitas Nusantara",
    major: "Teknik Informatika",
    faculty: "Fakultas Teknik",
    citation_style: "APA 7th",
    ref_settings: {},
    research_blueprint: {
      rumusanMasalah: ["Bagaimana pengaruh literasi digital?"],
      tujuanPenelitian: [
        "menganalisis pengaruh literasi digital terhadap hasil belajar",
      ],
      metodePenelitian: "Survei kuantitatif",
      variabel: {
        independen: "Literasi Digital",
        dependen: "Hasil Belajar",
        intervening: "",
      },
    },
    chapters: complete,
  } as unknown as Project;

  const abs = buildAutoAbstractLines(project, complete);
  assert.ok(abs.body.includes("Literasi Digital Mahasiswa"));
  assert.ok(abs.keywords.includes("Literasi Digital"));

  const absEn = buildAutoEnglishAbstractLines(project, complete);
  assert.ok(absEn.body.includes("Literasi Digital Mahasiswa"));
  assert.ok(absEn.keywords.includes("Literasi Digital"));

  const doc = await buildDocxDocument(project);
  const buffer = await Packer.toBuffer(doc);
  assert.ok(buffer.byteLength > 2000);
});

test("formatAutoSourceLine and hasFollowingSourceLine handle Sumber:/Source: below tables/figures", () => {
  assert.equal(
    formatAutoSourceLine("Sumber:", 2026),
    "Sumber: Olahan Peneliti (2026)"
  );
  assert.equal(
    formatAutoSourceLine("Source:", 2026),
    "Source: Author's Analysis (2026)"
  );

  assert.equal(
    hasFollowingSourceLine(
      ["| A | B |", "| 1 | 2 |", "Paragraf berikutnya."],
      1
    ),
    false
  );
  assert.equal(
    hasFollowingSourceLine(
      [
        "[IMG:w=75]data:image/png;base64,AAA[/IMG]",
        "Gambar 4.1 Alur",
        "Sumber: Olahan Peneliti (2026)",
      ],
      0
    ),
    true
  );
  assert.equal(
    hasFollowingSourceLine(["| A | B |", "Source: BPS (2025)"], 0),
    true
  );
});

test("buildBibliographyParagraphs returns empty for no valid refs and formats sorted refs", () => {
  assert.deepEqual(buildBibliographyParagraphs({ references: [] }), []);
  assert.deepEqual(buildBibliographyParagraphs({ references: [{}] }), []);

  const paragraphs = buildBibliographyParagraphs({
    references: [
      { authors: ["Zainal"], year: 2022, title: "Buku Z" },
      { authors: ["Andi"], year: 2024, title: "Artikel A", doi: "10.1234/a" },
    ],
  });
  // 1 heading ("DAFTAR PUSTAKA") + 2 sorted reference paragraphs
  assert.equal(paragraphs.length, 3);
});

test("buildCoverSection produces a titlePage section with cover paragraphs", async () => {
  const section = await buildCoverSection({
    project: {
      id: "p1",
      title: "Analisis Sistem",
      student_name: "Budi",
      student_nim: "12345",
      major: "Informatika",
      faculty: "Teknik",
      university_name: "Universitas Nusantara",
    } as Project,
  });
  assert.equal(section.properties?.titlePage, true);
  assert.ok(Array.isArray(section.children) && section.children.length >= 9);
});

test("buildFrontMatterSection produces front matter children with ToC", () => {
  const section = buildFrontMatterSection({
    project: { id: "p1", title: "Skripsi" } as Project,
    sortedChapters: [],
    syncedCaptions: { tables: [], figures: [] },
    includeAbstract: false,
  });
  assert.ok(Array.isArray(section.children) && section.children.length > 0);
});

async function unzipDocx(buffer: Buffer): Promise<typeof import("jszip")> {
  const JSZip = (await import("jszip")).default;
  return new JSZip().loadAsync(buffer);
}

test("heading paragraphs export with black text instead of docx default blue", async () => {
  const doc = await buildDocxDocument({
    id: "p-color",
    title: "Uji Warna",
    chapters: [
      {
        id: "1",
        chapter_number: 1,
        title: "Pendahuluan",
        subchapters: [],
        is_locked: false,
        content:
          "## 1.1 Latar Belakang\n### 1.1.1 Sub\n#### Rinci\nIsi paragraf.",
      },
    ],
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
  } as any);

  const zip = await unzipDocx(await Packer.toBuffer(doc));
  const xml = await zip.file("word/document.xml")!.async("string");
  const paragraphs = xml.match(/<w:p[ >][\s\S]*?<\/w:p>/g) ?? [];
  const headingParagraphs = paragraphs.filter((p) =>
    /<w:pStyle w:val="Heading[1-4]"\/>/.test(p)
  );

  assert.ok(headingParagraphs.length >= 4, "expected chapter + 3 headings");
  for (const p of headingParagraphs) {
    const runs = p.match(/<w:r[ >][\s\S]*?<\/w:r>/g) ?? [];
    const textRuns = runs.filter((r) => /<w:t[ >]/.test(r));
    assert.ok(textRuns.length > 0);
    for (const r of textRuns) {
      assert.match(r, /<w:color w:val="000000"\/>/);
    }
  }
  assert.ok(!xml.includes('w:val="2E74B5"'));
});

test("extractSyncedCaptions lists real tables that have no numbered caption", () => {
  const result = extractSyncedCaptions([
    {
      id: "4",
      chapter_number: 4,
      title: "Hasil",
      subchapters: [],
      is_locked: false,
      content:
        "## 4.1 Hasil\n\n| Tahun | Sampel | Skor |\n| --- | --- | --- |\n| 2022 | 120 | 42 |\n| 2023 | 150 | 58 |\n\nParagraf penutup.",
    },
    {
      id: "5",
      chapter_number: 5,
      title: "Penutup",
      subchapters: [],
      is_locked: false,
      content: "## 5.1 Simpulan\n\nTidak ada tabel di sini.",
    },
  ]);

  assert.equal(result.tables.length, 1);
  assert.match(result.tables[0], /^Tabel 4\.1\b/);
  assert.equal(result.figures.length, 0);
});

test("extractSyncedCaptions does not duplicate captioned tables and keeps uncaptioned auto entries", () => {
  const result = extractSyncedCaptions([
    {
      id: "4",
      chapter_number: 4,
      title: "Hasil",
      subchapters: [],
      is_locked: false,
      content:
        "Tabel 4.3 Data Utama\n| A | B |\n| --- | --- |\n| 1 | 2 |\n\n| C | D |\n| --- | --- |\n| 3 | 4 |",
    },
  ]);

  assert.deepEqual(result.tables, [
    "Tabel 4.3 Data Utama",
    "Tabel 4.1 Tanpa Judul",
  ]);
});

test("DAFTAR TABEL lists a real table without a numbered caption and never claims there is none", async () => {
  const doc = await buildDocxDocument({
    id: "p-lot",
    title: "Uji Daftar Tabel",
    chapters: [
      {
        id: "4",
        chapter_number: 4,
        title: "Hasil",
        subchapters: [],
        is_locked: false,
        content:
          "## 4.1 Hasil\n\n| Tahun | Sampel |\n| --- | --- |\n| 2022 | 120 |\n| 2023 | 150 |",
      },
    ],
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
  } as any);

  const zip = await unzipDocx(await Packer.toBuffer(doc));
  const xml = await zip.file("word/document.xml")!.async("string");
  assert.ok(xml.includes("Tabel 4.1 Tanpa Judul"));
  assert.ok(!xml.includes("Belum ada tabel pada naskah"));
});

test("export strips reference placeholders from DOCX body while audit still warns", async () => {
  const content =
    "## 1.1 Latar Belakang\nPendapatan naik [BUTUH REFERENSI: data BPS 2025] dan terus tumbuh.";
  const doc = await buildDocxDocument({
    id: "p-placeholder",
    title: "Uji Placeholder",
    chapters: [
      {
        id: "1",
        chapter_number: 1,
        title: "Pendahuluan",
        subchapters: [],
        is_locked: false,
        content,
      },
    ],
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
  } as any);

  const zip = await unzipDocx(await Packer.toBuffer(doc));
  const xml = await zip.file("word/document.xml")!.async("string");
  assert.ok(!xml.includes("BUTUH REFERENSI"));
  assert.ok(xml.includes("Pendapatan naik"));
  assert.ok(xml.includes("dan terus tumbuh"));
});

test("stripPlaceholderMarkers removes markers but keeps surrounding prose", () => {
  assert.equal(
    stripPlaceholderMarkers(
      "A [BUTUH REFERENSI: data] B [PERLU DATA LAPANGAN: x] C [MASUKKAN DATA HASIL OLAH: y]."
    ),
    "A B C."
  );
  assert.equal(stripPlaceholderMarkers("Tanpa penanda."), "Tanpa penanda.");
});
