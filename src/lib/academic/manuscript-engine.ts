import { getMethodProfile } from "@/lib/ai-client";
import { buildAiContext, chapterRulesToResolved } from "@/lib/ai-context";
import { buildPrompt } from "@/lib/academic/prompt-builder";
import { getChapterRules } from "@/lib/academic/chapter-rules";
import { resolveRules } from "@/lib/academic/rule-resolver";
import {
  formatSectionBlueprint,
  getSectionBlueprint,
} from "@/lib/academic/section-prompts";
import { buildSectionRecipeBlock } from "@/lib/academic/section-recipes";
import {
  validateOutput,
  type ValidationResult,
} from "@/lib/academic/output-validator";
import {
  retrieveReferences,
  type ReferenceContext,
  type ReferenceRecord,
} from "@/lib/academic/reference-retriever";
import {
  buildParagraphSystemInstruction,
  sanitizeParagraphOutput,
} from "@/lib/writing-rules";
import { extractPreviousChapterContext } from "@/lib/chapter-tree";
import { parseRefSettings } from "@/lib/preferences";
import type { Project, SubChapter } from "@/lib/types";

export type ManuscriptActionMode =
  "auto_write" | "revise_selection" | "revise_instruction" | "legacy";

export interface ManuscriptEngineInput {
  action: ManuscriptActionMode;
  project: Project | null;
  accountSettings?: {
    layout_preferences?: unknown;
    writing_style_prompts?: unknown;
  } | null;
  chapterTitle: string;
  chapterNumber?: number;
  subchapterTitle: string;
  subchapterId?: string;
  subchapters?: SubChapter[];
  instruction?: string;
  selectedText?: string;
  surroundingText?: string;
  currentContent?: string;
  previousSubchapterText?: string;
  dbRefs: ReferenceRecord[];
  citationStyle?: string;
  minYear: number;
  legacyPrompt?: string;
  webGroundingNote?: string;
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

function buildHierarchy(
  subchapters: SubChapter[],
  subchapterId: string | undefined
): string {
  if (!subchapterId) return "";
  const byId = new Map(subchapters.map((sub) => [sub.id, sub]));
  const chain: string[] = [];
  let cursor = byId.get(subchapterId);
  const guard = new Set<string>();
  while (cursor && !guard.has(cursor.id)) {
    guard.add(cursor.id);
    chain.unshift(`${cursor.id} ${cursor.title}`);
    cursor = cursor.parent_id ? byId.get(cursor.parent_id) : undefined;
  }
  return chain.join(" > ");
}

function stripParagraphMarkers(text: string): string {
  return text.replace(/^\s*\[P\d+\]\s*/gm, "").trim();
}

function stripLeadingSubchapterHeading(
  text: string,
  subchapterId: string,
  subchapterTitle: string
): string {
  const lines = text.replace(/\r\n/g, "\n").split("\n");
  const norm = (s: string) =>
    s
      .replace(/^#{1,6}\s*/, "")
      .replace(/^\*+|\*+$/g, "")
      .replace(/^_+|_+$/g, "")
      .replace(/\s+/g, " ")
      .trim()
      .toLowerCase();

  const targetTitle = norm(subchapterTitle);
  const targetWithId = norm(`${subchapterId} ${subchapterTitle}`);
  const targetWithDot = norm(`${subchapterId}. ${subchapterTitle}`);

  while (lines.length > 0 && !lines[0].trim()) lines.shift();
  if (lines.length > 0) {
    const first = norm(lines[0]);
    if (
      (targetTitle && first === targetTitle) ||
      (subchapterId && (first === targetWithId || first === targetWithDot))
    ) {
      lines.shift();
      while (lines.length > 0 && !lines[0].trim()) lines.shift();
    }
  }
  return lines.join("\n").trim();
}

function countParagraphs(text: string): number {
  return text
    .split(/\n\s*\n|\r?\n/)
    .map((part) => part.trim())
    .filter(Boolean).length;
}

function numberParagraphs(text: string): string {
  const paragraphs = text
    .split(/\n\s*\n|\r?\n/)
    .map((part) => part.trim())
    .filter(Boolean);
  return paragraphs
    .map((paragraph, index) => `[P${index + 1}] ${paragraph}`)
    .join("\n\n");
}

/**
 * Mesin Penulisan Naskah: mengorkestrasi aturan akademik, Research Blueprint,
 * Blok Konteks AI, resep bagian, eksekusi AI melalui seam runner, dan validasi output.
 */
export async function runManuscriptGeneration(
  input: ManuscriptEngineInput,
  deps: ManuscriptEngineDeps
): Promise<ManuscriptEngineOutput> {
  const {
    action,
    project,
    accountSettings,
    chapterTitle,
    chapterNumber,
    subchapterTitle,
    subchapterId,
    subchapters = [],
    instruction = "",
    selectedText = "",
    surroundingText = "",
    currentContent = "",
    previousSubchapterText = "",
    dbRefs,
    citationStyle,
    minYear,
    legacyPrompt = "",
    webGroundingNote = "",
  } = input;

  const resolvedChapterNumber = chapterNumber ?? 1;

  // Compute hasData
  const hasData = Boolean(
    (project?.data_awal && project.data_awal.trim()) ||
    (project?.initial_data_text && project.initial_data_text.trim()) ||
    project?.initial_data_file_url
  );

  // Compute previousContext
  const basePreviousContext = project
    ? extractPreviousChapterContext(project, resolvedChapterNumber).slice(
        0,
        3000
      )
    : "";
  const previousContext = webGroundingNote
    ? `${basePreviousContext}\n\n${webGroundingNote}`
    : basePreviousContext;

  // Retrieve references
  const { minYear: parsedMinYear } = parseRefSettings(
    project?.ref_settings,
    project?.sumber_referensi
  );
  const effectiveMinYear = minYear ?? parsedMinYear;
  const refQuery = [
    project?.title,
    chapterTitle,
    subchapterTitle,
    instruction,
    legacyPrompt,
    selectedText,
  ]
    .filter(Boolean)
    .join(" ");
  const selectedRefs: ReferenceContext[] = retrieveReferences({
    references: dbRefs,
    chapterTitle: chapterTitle || `BAB ${resolvedChapterNumber}`,
    subchapterTitle,
    prompt: refQuery,
    minYear: effectiveMinYear,
  });

  const methodProfile = getMethodProfile(project?.method);
  const chapterRules = getChapterRules({
    chapterNumber: resolvedChapterNumber,
    subchapterTitle,
    method: methodProfile,
    hasData,
  });

  const totalChapters = project?.chapters?.length;
  const activeCh = project?.chapters?.find(
    (ch) => ch.chapter_number === resolvedChapterNumber
  );
  const isClosingChapter = Boolean(
    (totalChapters &&
      totalChapters >= 5 &&
      resolvedChapterNumber === totalChapters) ||
    (activeCh && /penutup|kesimpulan|simpulan/i.test(activeCh.title))
  );

  const resolvedRuleSet = resolveRules({
    project: project || ({} as Project),
    guideline: project?.guideline,
    method: methodProfile.id,
    chapterNumber: resolvedChapterNumber,
    subchapterTitle,
    hasData,
    hasReferences: selectedRefs.length > 0,
    authorInstruction: instruction || legacyPrompt || "",
  });

  const allResolvedRules = [
    ...resolvedRuleSet.rules,
    ...chapterRulesToResolved(chapterRules),
  ];

  const ai = buildAiContext({
    project,
    accountSettings,
    chapterNumber: resolvedChapterNumber,
    totalChapters,
    isClosingChapter,
    blueprintAction:
      action === "revise_selection" || action === "revise_instruction"
        ? "revise"
        : action === "legacy"
          ? undefined
          : "write",
    resolvedRules: allResolvedRules,
    previousContext: previousContext || undefined,
    references: selectedRefs,
  });

  const prefsInstruction = ai.preferenceBlock;
  const allowTables =
    /sintesis|terdahulu|empiris|relevan|definisi operasional|desain/i.test(
      subchapterTitle
    );

  let systemInstruction = "";
  let prompt = "";
  let warnings: string[] = [];

  if (action === "revise_selection") {
    const blueprint = getSectionBlueprint(
      subchapterTitle || chapterTitle,
      resolvedChapterNumber
    );
    const contractBlock = ai.blueprintBlock ? `\n\n${ai.blueprintBlock}` : "";

    systemInstruction = buildParagraphSystemInstruction(
      `${prefsInstruction}\n\nKamu merevisi HANYA potongan teks yang dipilih pengguna. Kembalikan HANYA teks pengganti untuk bagian terpilih tersebut, tanpa menulis ulang paragraf lain, tanpa pengantar, dan tanpa penutup.`,
      true
    );
    prompt = `${formatSectionBlueprint(blueprint)}${ai.rulesBlock}${contractBlock}\n\n=== TEKS DI SEKITAR (KONTEKS SAJA, JANGAN DITULIS ULANG) ===\n${surroundingText}\n\n=== TEKS TERPILIH (REVISI BAGIAN INI SAJA) ===\n${selectedText}\n\n=== INSTRUKSI REVISI ===\n${instruction}${ai.contextBlock}${ai.refBlock}`;

    const result = await deps.runParagraphAi({ systemInstruction, prompt });
    const validated = validateOutput({
      text: result.text,
      usedReferences: selectedRefs,
      minYear: effectiveMinYear,
      citationStyle,
      chapterNumber: resolvedChapterNumber,
    });

    return {
      text: sanitizeParagraphOutput(validated.cleanedText),
      warnings: validated.warnings,
      stats: validated.stats,
      activeProvider: result.activeProvider,
      usedModel: result.usedModel,
    };
  }

  if (action === "revise_instruction") {
    const numbered = numberParagraphs(currentContent);
    const firstCount = countParagraphs(currentContent);

    const blueprint = getSectionBlueprint(
      subchapterTitle || chapterTitle,
      resolvedChapterNumber
    );
    const contractBlock = ai.blueprintBlock ? `\n\n${ai.blueprintBlock}` : "";

    systemInstruction = buildParagraphSystemInstruction(
      `${prefsInstruction}\n\nKamu merevisi satu bagian sub-bab berdasarkan instruksi pengguna. Pertahankan isi yang masih relevan dan perbaiki hanya bagian yang diminta.`,
      true,
      {
        allowStructuredLists: blueprint.allowStructuredLists,
        allowTables,
      }
    );
    prompt = `${formatSectionBlueprint(blueprint)}${ai.rulesBlock}${contractBlock}\n\n=== DRAF SAAT INI ===\n${numbered}\n\n=== INSTRUKSI REVISI ===\n${instruction}${ai.contextBlock}${ai.refBlock}`;

    const result = await deps.runParagraphAi({ systemInstruction, prompt });
    const revised = stripParagraphMarkers(result.text);
    const secondCount = countParagraphs(revised);
    const validated = validateOutput({
      text: revised,
      usedReferences: selectedRefs,
      minYear,
      citationStyle,
      chapterNumber: resolvedChapterNumber,
    });

    warnings = [...validated.warnings];
    if (secondCount !== firstCount) {
      warnings.push(
        `Jumlah paragraf berubah dari ${firstCount} menjadi ${secondCount}. Perubahan dipertahankan; gunakan "Batalkan Perubahan AI Terakhir" bila tidak diinginkan.`
      );
    }

    return {
      text: sanitizeParagraphOutput(validated.cleanedText),
      warnings,
      stats: validated.stats,
      activeProvider: result.activeProvider,
      usedModel: result.usedModel,
    };
  }

  if (action === "auto_write") {
    const blueprint = getSectionBlueprint(
      subchapterTitle || chapterTitle,
      resolvedChapterNumber
    );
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

    const hierarchy = buildHierarchy(subchapters, subchapterId);
    const dataBlock = hasData
      ? `Data awal proyek: ${(project?.data_awal || project?.initial_data_text || "").slice(0, 4000) || "(terlampir sebagai berkas)"}`
      : resolvedChapterNumber <= 3
        ? "Belum ada data lapangan pribadi. Gunakan referensi terverifikasi dan data sekunder; dilarang menyelipkan penanda [PERLU DATA LAPANGAN: ...] atau mengarang angka."
        : "Belum ada data lapangan pribadi. Jangan mengarang angka atau temuan fiktif; sajikan kerangka analisis yang terstruktur.";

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
        previousContext ? `Konteks antarbab:\n${previousContext}` : "",
      ]
        .filter(Boolean)
        .join("\n\n"),
      action: "generate_content",
      method: methodProfile,
      hasData,
      references: selectedRefs,
      rules: allResolvedRules,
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

    const result = await deps.runParagraphAi({ systemInstruction, prompt });
    const validated = validateOutput({
      text: result.text,
      usedReferences: selectedRefs,
      minYear: effectiveMinYear,
      citationStyle,
      chapterNumber: resolvedChapterNumber,
    });

    return {
      text: stripLeadingSubchapterHeading(
        sanitizeParagraphOutput(validated.cleanedText),
        subchapterId || "",
        subchapterTitle
      ),
      warnings: validated.warnings,
      stats: validated.stats,
      activeProvider: result.activeProvider,
      usedModel: result.usedModel,
    };
  }

  // legacy
  const bundle = buildPrompt({
    project: project || ({} as Project),
    chapterNumber: resolvedChapterNumber,
    chapterTitle,
    subchapterTitle,
    prompt: legacyPrompt,
    action: "generate_content",
    method: methodProfile,
    hasData,
    references: selectedRefs,
    rules: allResolvedRules,
  });

  systemInstruction = buildParagraphSystemInstruction(
    `${prefsInstruction}\n\n${bundle.systemInstruction}`,
    true
  );
  prompt = bundle.userPrompt;

  const result = await deps.runParagraphAi({ systemInstruction, prompt });
  const validated = validateOutput({
    text: result.text,
    usedReferences: selectedRefs,
    minYear,
    citationStyle,
    chapterNumber: resolvedChapterNumber,
  });

  return {
    text: sanitizeParagraphOutput(validated.cleanedText),
    warnings: validated.warnings,
    stats: validated.stats,
    activeProvider: result.activeProvider,
    usedModel: result.usedModel,
  };
}
