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
      hasData: false,
      selectedRefs: [],
      minYear: 2015,
      prefsInstruction: "Gunakan bahasa Indonesia akademik.",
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
      hasData: false,
      selectedRefs: [],
      minYear: 2015,
      prefsInstruction: "",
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
