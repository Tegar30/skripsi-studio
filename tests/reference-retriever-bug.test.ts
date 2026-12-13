import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { retrieveReferences } from "../src/lib/academic/reference-retriever";
import { runManuscriptGeneration } from "../src/lib/academic/manuscript-engine";
import type { Project } from "../src/lib/types";

describe("reference-retriever regression: generic headings & cross-language refs", () => {
  it("keeps minYear-valid references as fallback when bestScore is 0, while ranking matches first", () => {
    const refs = [
      {
        id: "ref-en",
        extracted_text:
          "Machine learning algorithms improve student retention prediction in higher education.",
        metadata: {
          title: "Student Retention Prediction with ML",
          authors: ["Jane Doe"],
          year: 2023,
          sourceType: "journal",
        },
        is_verified: false,
      },
      {
        id: "ref-id-match",
        extracted_text:
          "Latar belakang masalah pendidikan tinggi di Indonesia menunjukkan tren peningkatan.",
        metadata: {
          title: "Pendidikan Tinggi Indonesia",
          authors: ["Budi Santoso"],
          year: 2024,
          sourceType: "journal",
        },
        is_verified: false,
      },
    ];

    const selected = retrieveReferences({
      references: refs,
      chapterTitle: "BAB I PENDAHULUAN",
      subchapterTitle: "1.1 Latar Belakang",
      prompt: "",
      minYear: 2015,
    });

    assert.equal(selected.length, 2);
    assert.equal(selected[0].id, "ref-id-match");
    assert.equal(selected[1].id, "ref-en");
  });

  it("includes project.title in refQuery and passes [REF-1] to AI prompt instead of empty corpus warning", async () => {
    let capturedPrompt = "";
    const project = {
      id: "proj-1",
      title: "Implementasi Machine Learning untuk Prediksi Kelulusan Mahasiswa",
      method: "kuantitatif",
      citation_style: "APA 7th",
      chapters: [],
    } as unknown as Project;

    await runManuscriptGeneration(
      {
        action: "auto_write",
        project,
        chapterTitle: "BAB I PENDAHULUAN",
        chapterNumber: 1,
        subchapterTitle: "1.1 Latar Belakang",
        subchapterId: "1.1",
        dbRefs: [
          {
            id: "ref-1",
            extracted_text:
              "Machine learning models can predict student graduation rates accurately.",
            metadata: {
              title: "Predicting Student Graduation with Machine Learning",
              authors: ["Alice Smith"],
              year: 2023,
              sourceType: "journal",
            },
            is_verified: false,
          },
        ],
        minYear: 2015,
      },
      {
        runParagraphAi: async ({ prompt }) => {
          capturedPrompt = prompt;
          return { text: "Paragraf dengan sitasi [REF-1]." };
        },
      }
    );

    assert.match(capturedPrompt, /\[REF-1\]/);
    assert.doesNotMatch(capturedPrompt, /Belum ada korpus referensi/);
  });
});
