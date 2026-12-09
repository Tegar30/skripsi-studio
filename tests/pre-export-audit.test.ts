import test from "node:test";
import assert from "node:assert/strict";
import { runPreExportAudit } from "../src/lib/pre-export-audit";
import type { Chapter, Project } from "../src/lib/types";

function makeBaseProject(overrides: Partial<Project> = {}): Project {
  return {
    id: "proj-1",
    user_id: "user-1",
    title: "Pengaruh Literasi Digital terhadap Prestasi Mahasiswa",
    research_type: "Skripsi S1",
    method: "kuantitatif",
    stage: "full",
    student_name: "Tegar Pratama",
    student_nim: "2021001",
    university_name: "Universitas Nusantara",
    major: "Teknik Informatika",
    faculty: "Fakultas Teknik",
    citation_style: "APA 7th",
    ref_settings: {},
    research_blueprint: {
      rumusanMasalah: [
        "Apakah literasi digital berpengaruh terhadap prestasi?",
      ],
      variabel: {
        independen: "Literasi Digital",
        dependen: "Prestasi Mahasiswa",
        intervening: "",
      },
      metodePenelitian: "Survei kuantitatif regresi linear",
    },
    layout_preferences: { numbering_style: "arab_dot" },
    ...overrides,
  };
}

function makeChapter(chapterNumber: number, content: string): Chapter {
  return {
    id: `ch-${chapterNumber}`,
    chapter_number: chapterNumber,
    title: `BAB ${chapterNumber}`,
    subchapters: [],
    is_locked: false,
    content,
  };
}

const LONG_TEXT =
  "Penelitian mengenai literasi digital dan prestasi mahasiswa menunjukkan hubungan yang signifikan dalam konteks pembelajaran modern di perguruan tinggi saat ini. ".repeat(
    3
  );

test("runPreExportAudit gives high score for clean and complete manuscript", () => {
  const report = runPreExportAudit({
    project: makeBaseProject(),
    chapters: [
      makeChapter(1, `<p>${LONG_TEXT}</p>`),
      makeChapter(2, `<p>${LONG_TEXT}</p>`),
      makeChapter(3, `<p>${LONG_TEXT}</p>`),
      makeChapter(
        4,
        `<p>${LONG_TEXT}</p><p>Tabel 4.1 Hasil Uji</p><p>Gambar 4.1 Grafik</p>`
      ),
      makeChapter(5, `<p>${LONG_TEXT}</p>`),
    ],
    references: [{ title: "Studi Literasi Digital 2024" }],
  });

  assert.equal(report.criticalCount, 0);
  assert.equal(report.warningCount, 0);
  assert.equal(report.score, 100);
  assert.equal(report.stats.tablesCount, 1);
  assert.equal(report.stats.figuresCount, 1);
  assert.equal(report.stats.referencesCount, 1);
});

test("runPreExportAudit counts real tables even without LOT captions", () => {
  const report = runPreExportAudit({
    project: makeBaseProject(),
    chapters: [
      makeChapter(
        1,
        `<p>${LONG_TEXT}</p><table><tbody><tr><td>A</td><td>B</td></tr></tbody></table>`
      ),
    ],
    references: [],
  });
  assert.equal(report.stats.tablesCount, 1);
});

test("runPreExportAudit flags unresolved [REF-N] as critical", () => {
  const report = runPreExportAudit({
    project: makeBaseProject(),
    chapters: [
      makeChapter(1, `<p>${LONG_TEXT} Menurut [REF-1] hal ini penting.</p>`),
    ],
    references: [{ title: "Ref 1" }],
  });

  assert.equal(report.criticalCount, 1);
  assert.ok(
    report.items.some(
      (i) => i.id === "citations-unresolved" && i.severity === "critical"
    )
  );
});

test("runPreExportAudit flags leftover placeholder in Bab IV as warning", () => {
  const report = runPreExportAudit({
    project: makeBaseProject(),
    chapters: [
      makeChapter(1, `<p>${LONG_TEXT}</p>`),
      makeChapter(
        4,
        `<p>${LONG_TEXT} [PERLU DATA LAPANGAN: hasil kuesioner]</p>`
      ),
    ],
    references: [{ title: "Ref 1" }],
  });

  assert.ok(
    report.items.some(
      (i) => i.id === "bab4-placeholders" && i.severity === "warning"
    )
  );
});

test("runPreExportAudit flags skipped table numbering as warning", () => {
  const report = runPreExportAudit({
    project: makeBaseProject(),
    chapters: [
      makeChapter(
        4,
        `<p>${LONG_TEXT}</p><p>Tabel 4.1 Pertama</p><p>Tabel 4.3 Ketiga</p>`
      ),
    ],
    references: [{ title: "Ref 1" }],
  });

  assert.ok(
    report.items.some(
      (i) => i.id === "captions-sequence" && i.severity === "warning"
    )
  );
});

test("runPreExportAudit flags missing cover fields as warning", () => {
  const report = runPreExportAudit({
    project: makeBaseProject({ student_name: "", student_nim: "" }),
    chapters: [makeChapter(1, `<p>${LONG_TEXT}</p>`)],
    references: [{ title: "Ref 1" }],
  });

  assert.ok(
    report.items.some(
      (i) => i.id === "cover-missing" && i.severity === "warning"
    )
  );
});
