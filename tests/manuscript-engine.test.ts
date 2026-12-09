import test from "node:test";
import assert from "node:assert/strict";
import { runManuscriptGeneration } from "../src/lib/academic/manuscript-engine";
import type { Project } from "../src/lib/types";

test("runManuscriptGeneration auto_write injects Research Blueprint at most once and sanitizes output", async () => {
  let capturedPrompt = "";
  let capturedSystem = "";

  const output = await runManuscriptGeneration(
    {
      action: "auto_write",
      project: {
        id: "proj-1",
        title: "Pengaruh Curah Hujan terhadap Kebakaran Gambut",
        method: "Kuantitatif",
        research_blueprint: {
          rumusanMasalah: ["Bagaimana pengaruh curah hujan?"],
          variabel: {
            independen: "Curah hujan",
            dependen: "Risiko kebakaran",
            intervening: "",
          },
        },
      } as unknown as Project,
      chapterTitle: "BAB I: PENDAHULUAN",
      chapterNumber: 1,
      subchapterTitle: "Latar Belakang",
      subchapterId: "1.1",
      dbRefs: [],
      minYear: 2015,
    },
    {
      runParagraphAi: async ({ systemInstruction, prompt }) => {
        capturedSystem = systemInstruction;
        capturedPrompt = prompt;
        return {
          text: "Curah hujan memengaruhi risiko kebakaran — terutama pada musim kemarau.",
          activeProvider: "mock",
          usedModel: "mock-1",
        };
      },
    }
  );

  const blueprintMatches = capturedPrompt.match(/=== ACUAN PENELITIAN/g) ?? [];
  assert.equal(blueprintMatches.length, 1);
  assert.match(capturedSystem, /jangan mengarang penulis atau tahun/i);
  assert.equal(output.text.includes("—"), false);
  assert.equal(output.activeProvider, "mock");
});

test("runManuscriptGeneration revise_selection passes selectedText and returns sanitized replacement", async () => {
  let capturedPrompt = "";

  const output = await runManuscriptGeneration(
    {
      action: "revise_selection",
      project: {
        id: "proj-1",
        title: "Skripsi Uji",
        method: "Kuantitatif",
      } as unknown as Project,
      chapterTitle: "BAB II: TINJAUAN PUSTAKA",
      chapterNumber: 2,
      subchapterTitle: "Landasan Teori",
      selectedText: "Teks lama.",
      surroundingText: "Paragraf sekitar.",
      instruction: "Perjelas kalimatnya.",
      dbRefs: [],
      minYear: 2015,
    },
    {
      runParagraphAi: async ({ prompt }) => {
        capturedPrompt = prompt;
        return { text: "Teks baru yang lebih jelas." };
      },
    }
  );

  assert.match(capturedPrompt, /Teks lama\./);
  assert.match(capturedPrompt, /Paragraf sekitar\./);
  assert.equal(output.text, "Teks baru yang lebih jelas.");
});

test("runManuscriptGeneration revise_instruction numbers paragraphs and warns on count change", async () => {
  const output = await runManuscriptGeneration(
    {
      action: "revise_instruction",
      project: {
        id: "proj-2",
        title: "Test",
        method: "Kualitatif",
      } as unknown as Project,
      chapterTitle: "BAB III",
      chapterNumber: 3,
      subchapterTitle: "Metode",
      currentContent: "Para 1.\n\nPara 2.",
      instruction: "Gabungkan jadi satu paragraf.",
      dbRefs: [],
      minYear: 2015,
    },
    {
      runParagraphAi: async () => ({
        text: "[P1] Para 1 dan 2 digabung.",
      }),
    }
  );

  assert.equal(output.text, "Para 1 dan 2 digabung.");
  assert.ok(output.warnings.some((w) => /berubah dari 2 menjadi 1/i.test(w)));
});

test("runManuscriptGeneration legacy mode uses buildPrompt and sanitizes", async () => {
  const output = await runManuscriptGeneration(
    {
      action: "legacy",
      project: null,
      chapterTitle: "BAB IV",
      chapterNumber: 4,
      subchapterTitle: "Hasil",
      legacyPrompt: "Tulis hasil penelitian",
      dbRefs: [],
      minYear: 2010,
    },
    {
      runParagraphAi: async () => ({
        text: "Hasil — menunjukkan pola.",
      }),
    }
  );

  assert.equal(output.text.includes("—"), false);
  assert.ok(output.text.includes("Hasil"));
});
