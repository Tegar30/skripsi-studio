import { getMethodProfile } from "./academic/methods";
import type { ChapterRule } from "./academic/chapter-rules";
import type { ResolvedRule } from "./academic/rule-resolver";
import {
  parseLayoutPreferences,
  parseWritingStylePrompts,
} from "./preferences";
import { buildSystemInstruction } from "./preference-prompt";
import { formatBlueprintContract } from "./research-blueprint-prompt";
import type { Project } from "./types";

/**
 * Perakit bekal AI yang murni (tanpa I/O).
 * Setiap "rak" satu tanggung jawab; tiap pintu AI mengambil rak yang dibutuhkannya.
 * Pemanggil yang membaca database/settings; fungsi ini hanya menyusun teks.
 */

export interface AiContextReference {
  citeKey: string;
  authors: string[];
  year?: number | string | null;
  title: string;
  snippet?: string;
}

export interface AiContextInput {
  project?: Project | null;
  /** Baris `user_account_settings` mentah, sebagai cadangan bila proyek tak punya preferensi. */
  accountSettings?: {
    layout_preferences?: unknown;
    writing_style_prompts?: unknown;
  } | null;
  /** Timpa metode proyek (mis. saran subbab memakai metode dari body). */
  method?: string;
  chapterNumber?: number;
  totalChapters?: number;
  isClosingChapter?: boolean;
  blueprintAction?: "write" | "revise" | "suggest";
  resolvedRules?: ResolvedRule[];
  chapterRules?: ChapterRule[];
  previousContext?: string;
  references?: AiContextReference[];
}

export interface AiContextBlocks {
  blueprintBlock: string;
  methodLabel: string;
  preferenceBlock: string;
  rulesBlock: string;
  contextBlock: string;
  refBlock: string;
}

/** Longgarkan ChapterRule menjadi ResolvedRule (aturan bawaan, bukan dari pedoman/proyek). */
export function chapterRulesToResolved(rules: ChapterRule[]): ResolvedRule[] {
  return rules.map((rule) => ({
    id: rule.id,
    source: "default" as const,
    severity: rule.severity,
    text: rule.instruction,
    locked: rule.severity === "locked",
  }));
}

export function buildAiContext(input: AiContextInput): AiContextBlocks {
  const {
    project,
    accountSettings,
    method,
    chapterNumber,
    totalChapters,
    isClosingChapter,
    blueprintAction,
    resolvedRules = [],
    chapterRules = [],
    previousContext,
    references = [],
  } = input;

  const effectiveMethod = method ?? project?.method;

  const blueprintBlock = formatBlueprintContract(project?.research_blueprint, {
    chapterNumber,
    totalChapters,
    isClosingChapter,
    method: effectiveMethod,
    action: blueprintAction,
  });

  const methodLabel = getMethodProfile(effectiveMethod).label;

  const preferenceBlock = buildSystemInstruction(
    parseLayoutPreferences(
      project?.layout_preferences ?? accountSettings?.layout_preferences
    ),
    parseWritingStylePrompts(
      project?.writing_style_prompts ?? accountSettings?.writing_style_prompts
    )
  );

  const allRules = [...resolvedRules, ...chapterRulesToResolved(chapterRules)];
  const rulesBlock = allRules.length
    ? `\n\n=== ATURAN AKTIF ===\n${allRules.map((rule) => `- ${rule.text}`).join("\n")}`
    : "";

  const contextBlock = previousContext
    ? `\n\n=== KONTEKS BAB SEBELUMNYA ===\n${previousContext}`
    : "";

  const refBlock = references.length
    ? `\n\n=== REFERENSI ===\n${references
        .map(
          (r) =>
            `${r.citeKey} ${r.authors.join(", ")} (${r.year ?? "tanpa tahun"}). ${r.title}.${r.snippet ? `\n  ${r.snippet.slice(0, 400)}` : ""}`
        )
        .join("\n")}`
    : "";

  return {
    blueprintBlock,
    methodLabel,
    preferenceBlock,
    rulesBlock,
    contextBlock,
    refBlock,
  };
}
