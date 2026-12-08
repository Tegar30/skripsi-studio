import { getMethodProfile } from "@/lib/ai-client";
import { buildAiContext, chapterRulesToResolved } from "@/lib/ai-context";
import { buildPrompt } from "@/lib/academic/prompt-builder";
import { getChapterRules } from "@/lib/academic/chapter-rules";
import {
  formatSectionBlueprint,
  getSectionBlueprint,
} from "@/lib/academic/section-prompts";
import { buildSectionRecipeBlock } from "@/lib/academic/section-recipes";
import {
  validateOutput,
  type ValidationResult,
} from "@/lib/academic/output-validator";
import type { ReferenceContext } from "@/lib/academic/reference-retriever";
import {
  buildParagraphSystemInstruction,
  sanitizeParagraphOutput,
} from "@/lib/writing-rules";
import type { Project, SubChapter } from "@/lib/types";

export type ManuscriptActionMode =
  "auto_write" | "revise_selection" | "revise_instruction" | "legacy";

export interface ManuscriptEngineInput {
  action: ManuscriptActionMode;
  project: Project | null;
  chapterTitle: string;
  chapterNumber?: number;
  subchapterTitle: string;
  subchapterId?: string;
  subchapters?: SubChapter[];
  hierarchy?: string;
  instruction?: string;
  selectedText?: string;
  surroundingText?: string;
  dataBlock?: string;
  webGroundingNote?: string;
  previousContext?: string;
  previousSubchapterText?: string;
  hasData: boolean;
  selectedRefs: ReferenceContext[];
  citationStyle?: string;
  minYear: number;
  prefsInstruction: string;
  allowTables?: boolean;
  /** Prompt legacy jika action === "legacy". */
  legacyPrompt?: string;
  /** Konteks referensi untuk mode legacy jika sudah disusun. */
  refSettingsBlock?: string;
}

export interface ManuscriptEngineDeps {
  runParagraphAi: (params: {
    systemInstruction: string;
    prompt: string;
  }) => Promise<{
    text: string;
    activeProvider?: string;
    usedModel?: string;
  }>;
}

export interface ManuscriptEngineOutput {
  text: string;
  warnings: string[];
  stats: ValidationResult["stats"];
  activeProvider?: string;
  usedModel?: string;
}

/**
 * Mesin Penulisan Naskah: mengorkestrasi aturan akademik, Research Blueprint,
 * resep bagian, eksekusi AI melalui seam runner, dan validasi output.
 */
export async function runManuscriptGeneration(
  input: ManuscriptEngineInput,
  deps: ManuscriptEngineDeps
): Promise<ManuscriptEngineOutput> {
  const {
    action,
    project,
    chapterTitle,
    chapterNumber,
    subchapterTitle,
    subchapterId,
    subchapters = [],
    hierarchy = "",
    instruction = "",
    selectedText = "",
    surroundingText = "",
    dataBlock = "",
    webGroundingNote = "",
    previousContext = "",
    previousSubchapterText = "",
    hasData,
    selectedRefs,
    citationStyle,
    minYear,
    prefsInstruction,
    allowTables = false,
    legacyPrompt = "",
    refSettingsBlock = "",
  } = input;

  const resolvedChapterNumber = chapterNumber ?? 1;
  const methodProfile = getMethodProfile(project?.method);
  const chapterRules = getChapterRules({
    chapterNumber: resolvedChapterNumber,
    subchapterTitle,
    method: methodProfile,
    hasData,
  });

  const resolvedRules = chapterRulesToResolved(chapterRules);
  const ai = buildAiContext({
    project,
    chapterNumber: resolvedChapterNumber,
    isClosingChapter: /penutup|kesimpulan|simpulan/i.test(chapterTitle),
    resolvedRules,
    previousContext: previousContext || undefined,
    references: selectedRefs,
  });

  let systemInstruction = "";
  let prompt = "";

  if (action === "revise_selection" || action === "revise_instruction") {
    const blueprint = getSectionBlueprint(
      subchapterTitle || chapterTitle,
      chapterNumber
    );
    const contractBlock = ai.blueprintBlock ? `\n\n${ai.blueprintBlock}` : "";

    if (action === "revise_selection") {
      systemInstruction = buildParagraphSystemInstruction(
        `${prefsInstruction}\n\nKamu merevisi HANYA potongan teks yang dipilih pengguna. Kembalikan HANYA teks pengganti untuk bagian terpilih tersebut, tanpa menulis ulang paragraf lain, tanpa pengantar, dan tanpa penutup.`,
        true
      );
      prompt = `${formatSectionBlueprint(blueprint)}${ai.rulesBlock}${contractBlock}\n\n=== TEKS DI SEKITAR (KONTEKS SAJA, JANGAN DITULIS ULANG) ===\n${surroundingText}\n\n=== TEKS TERPILIH (REVISI BAGIAN INI SAJA) ===\n${selectedText}\n\n=== INSTRUKSI REVISI ===\n${instruction}${ai.contextBlock}${ai.refBlock}`;
    } else {
      systemInstruction = buildParagraphSystemInstruction(
        `${prefsInstruction}\n\nKamu merevisi satu bagian sub-bab berdasarkan instruksi pengguna. Pertahankan isi yang masih relevan dan perbaiki hanya bagian yang diminta.`,
        true,
        {
          allowStructuredLists: blueprint.allowStructuredLists,
          allowTables,
        }
      );
      prompt = `${formatSectionBlueprint(blueprint)}${ai.rulesBlock}${contractBlock}\n\n=== DRAF SAAT INI ===\n${selectedText}\n\n=== INSTRUKSI REVISI ===\n${instruction}${ai.contextBlock}${ai.refBlock}`;
    }
  } else if (action === "auto_write") {
    const blueprint = getSectionBlueprint(
      subchapterTitle || chapterTitle,
      chapterNumber
    );
    // Hindari suntikan ganda Research Blueprint: ai.blueprintBlock dipakai bila
    // recipeBlock belum menyertakannya (atau sebaliknya, tanpa dobel).
    const activeSub = subchapters.find((s) => s.id === subchapterId) ?? {
      id: subchapterId || "",
      title: subchapterTitle || chapterTitle,
      order: 0,
      enabled: true,
    };
    const recipeBlock = buildSectionRecipeBlock({
      project,
      chapterNumber: resolvedChapterNumber,
      chapterTitle,
      subchapterTitle: subchapterTitle || chapterTitle,
      subchapter: activeSub,
      previousSubchapterText,
    });

    const bundle = buildPrompt({
      project:
        project ??
        ({
          id: "draft",
          title: chapterTitle,
          method: "Kuantitatif",
        } as Project),
      chapterTitle,
      chapterNumber: resolvedChapterNumber,
      subchapterTitle: subchapterTitle || chapterTitle,
      prompt: [
        instruction,
        recipeBlock || ai.blueprintBlock,
        formatSectionBlueprint(blueprint),
        hierarchy ? `Hierarki bagian: ${hierarchy}` : "",
        dataBlock,
        webGroundingNote,
        previousContext ? `Konteks antarbab:\n${previousContext}` : "",
      ]
        .filter(Boolean)
        .join("\n\n"),
      action: "generate_content",
      method: methodProfile,
      hasData,
      references: selectedRefs,
      rules: resolvedRules,
    });

    systemInstruction = buildParagraphSystemInstruction(
      `${prefsInstruction}\n\n${bundle.systemInstruction}`,
      true,
      {
        allowStructuredLists: blueprint.allowStructuredLists,
        allowTables,
      }
    );
    prompt = bundle.userPrompt;
  } else {
    systemInstruction = buildParagraphSystemInstruction(prefsInstruction, true);
    prompt = `${ai.rulesBlock}${ai.blueprintBlock ? `\n\n${ai.blueprintBlock}` : ""}\n\n${legacyPrompt}${refSettingsBlock ? `\n\n${refSettingsBlock}` : ""}${ai.contextBlock}${ai.refBlock}`;
  }

  const result = await deps.runParagraphAi({ systemInstruction, prompt });
  const validated = validateOutput({
    text: result.text,
    usedReferences: selectedRefs,
    minYear,
    citationStyle,
    chapterNumber,
  });

  return {
    text: sanitizeParagraphOutput(validated.cleanedText),
    warnings: validated.warnings,
    stats: validated.stats,
    activeProvider: result.activeProvider,
    usedModel: result.usedModel,
  };
}
