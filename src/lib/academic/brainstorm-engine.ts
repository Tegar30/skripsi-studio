import type { SourceSearchResult } from "./source-search";
import { resolveBrainstormResult } from "./brainstorm-sources";
import {
  BRAINSTORM_METHODS,
  buildCombineSearchQuery,
  isAutoMethod,
  mergeAndDeduplicateSources,
  normalizeRecommendedMethod,
  validateCombineInput,
} from "../brainstorm-combine";

const BRAINSTORM_TITLE_COUNT = 5;
const SOURCES_PER_TITLE = 5;

export interface BrainstormSource {
  title: string;
  authors: string[];
  year: number;
  journal?: string;
  doi?: string;
  url?: string;
  sourceType: string;
  snippet: string;
}

export interface BrainstormRecommendation {
  title: string;
  description: string;
  method?: string;
  sourceIds: string[];
  sources?: BrainstormSource[];
}

export interface BrainstormEngineDeps {
  searchSources: (
    query: string,
    opts: { minYear: number; limit: number }
  ) => Promise<SourceSearchResult[]>;
  runAi: (opts: {
    systemInstruction: string;
    prompt: string;
    temperature: number;
  }) => Promise<{
    text: string;
    activeProvider?: string;
    usedModel?: string;
  }>;
}

export interface GenerateBrainstormInput {
  topic: string;
  field: string;
  location: string;
  language: string;
  workType: string;
  method: string;
}

export interface CombineBrainstormInput {
  selected: unknown;
  count: unknown;
  focusNote: string;
  field: string;
  location: string;
  language: string;
  workType: string;
  method: string;
  selectedItems: Array<{
    title: string;
    description: string;
    method: string;
    sources: BrainstormSource[];
  }>;
}

export type BrainstormEngineResult =
  | {
      ok: true;
      recommendations: Array<
        Record<string, unknown> & {
          isCombined: boolean;
          sources: BrainstormSource[];
        }
      >;
      activeProvider?: string;
      usedModel?: string;
    }
  | {
      ok: false;
      status: number;
      error: string;
    };

const SOURCE_SELECTION_RULE = `Aturan pemilihan sourceIds untuk setiap judul:
- Pilih minimal 3 kode sumber dari daftar [S1]..[SN] (maksimal bebas sesuai kebutuhan untuk membangun pondasi judul dan bahan penulisan).
- Gunakan 4 tingkat kedekatan sumber secara fleksibel (tidak harus dibagi rata, sesuaikan dengan ketersediaan daftar):
  1. Sangat mendekati: kasus/topik sama persis dan metode penelitian sama.
  2. Mendekati: kasus sama dengan metode berbeda, atau metode sama dengan kasus berbeda.
  3. Agak mendekati: masih berkaitan dengan topik/judul atau metode yang dipakai sebagai referensi pendukung.
  4. Jauh: masih memiliki sangkut paut atau konteks umum dengan penelitian.`;

export function parseBrainstormJsonArray(
  raw: string
): BrainstormRecommendation[] {
  let text = raw.trim();
  text = text
    .replace(/^```(?:json)?\s*/i, "")
    .replace(/\s*```$/i, "")
    .trim();
  const start = text.indexOf("[");
  const end = text.lastIndexOf("]");
  if (start === -1 || end === -1) return [];
  const jsonText = text.slice(start, end + 1);
  try {
    const parsed = JSON.parse(jsonText);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter(
        (item): item is Record<string, unknown> =>
          typeof item === "object" && item !== null
      )
      .map((item) => ({
        title: String(item.title ?? "").trim(),
        description: String(item.description ?? "").trim(),
        method:
          typeof item.method === "string" ? item.method.trim() : undefined,
        sourceIds: Array.isArray(item.sourceIds)
          ? Array.from(
              new Set(
                item.sourceIds.filter((s): s is string => typeof s === "string")
              )
            ).slice(0, 10)
          : [],
      }))
      .filter((item) => item.title);
  } catch {
    return [];
  }
}

function toClientSource(
  s: BrainstormSource | SourceSearchResult
): BrainstormSource {
  return {
    title: s.title,
    authors: Array.isArray(s.authors) ? s.authors : [],
    year: Number(s.year) || new Date().getFullYear(),
    journal: s.journal,
    doi: s.doi,
    url: s.url,
    sourceType: s.sourceType || "journal",
    snippet: s.snippet || "",
  };
}

function mapCombinedSources<T extends BrainstormSource | SourceSearchResult>(
  recs: BrainstormRecommendation[],
  pool: T[],
  maxItems: number,
  autoMethod: boolean,
  explicitMethod: string
) {
  const mapped = recs.slice(0, maxItems).map((rec) => {
    const seenIdx = new Set<number>();
    const finalSources: T[] = [];
    for (const sid of rec.sourceIds) {
      const match = sid.trim().match(/^\[?S(\d+)\]?$/i);
      if (!match) continue;
      const idx = Number(match[1]) - 1;
      if (idx >= 0 && idx < pool.length && !seenIdx.has(idx)) {
        seenIdx.add(idx);
        finalSources.push(pool[idx]);
      }
    }

    const sourceIds = finalSources.map((s) => `S${pool.indexOf(s) + 1}`);
    const sourceNote =
      finalSources.length <= 2
        ? "Sumber yang dipakai judul ini sangat sedikit, Anda bisa mencari sumber tambahan lain."
        : undefined;
    return {
      title: rec.title,
      description: rec.description || "Deskripsi tidak tersedia.",
      method: normalizeRecommendedMethod(
        rec.method,
        autoMethod ? undefined : explicitMethod
      ),
      isCombined: true,
      sourceIds,
      ...(sourceNote ? { sourceNote } : {}),
      sources: finalSources.map(toClientSource),
    };
  });

  const withSources = mapped.filter((r) => r.sources.length >= 1);
  const hasEnough = withSources.some((r) => r.sources.length >= 2);
  return hasEnough
    ? withSources.filter((r) => r.sources.length >= 2)
    : withSources;
}

export async function generateBrainstormTitles(
  input: GenerateBrainstormInput,
  deps: BrainstormEngineDeps
): Promise<BrainstormEngineResult> {
  const { topic, field, location, language, workType, method } = input;
  if (!topic || !field) {
    return {
      ok: false,
      status: 400,
      error: "Topik dan bidang ilmu wajib diisi",
    };
  }

  const autoMethod = isAutoMethod(method);
  const searchQuery = [topic, field, location].filter(Boolean).join(" ");
  let sources = await deps.searchSources(searchQuery, {
    minYear: 2010,
    limit: 18,
  });

  if (sources.length < 6 && location) {
    const broader = await deps.searchSources(`${topic} ${field}`.trim(), {
      minYear: 2010,
      limit: 15,
    });
    const seen = new Set(sources.map((s) => s.title.toLowerCase()));
    for (const item of broader) {
      if (!seen.has(item.title.toLowerCase())) {
        seen.add(item.title.toLowerCase());
        sources.push(item);
      }
    }
    sources = sources.slice(0, 20);
  }

  if (sources.length === 0) {
    return {
      ok: false,
      status: 404,
      error:
        "Tidak ada sumber referensi nyata yang ditemukan untuk topik ini (OpenAlex/Crossref kosong). Coba topik atau bidang yang lebih spesifik.",
    };
  }

  const sourceLines = sources.map(
    (source, index) =>
      `[S${index + 1}] ${source.title} — ${source.authors.slice(0, 3).join(", ")} (${source.year})${source.journal ? `. ${source.journal}` : ""}${source.doi ? `. DOI: ${source.doi}` : source.url ? `. ${source.url}` : ""}`
  );
  const sourceBlock =
    sourceLines.length > 0
      ? `\n\n=== SUMBER ARTIKEL ILMIAH ===\n${sourceLines.join("\n")}\n`
      : "";

  const methodPromptPart = autoMethod
    ? `metode penelitian belum ditentukan — tentukan metode yang PALING TEPAT untuk setiap judul (pilih satu dari: ${BRAINSTORM_METHODS.join(", ")})`
    : `metode "${method}"`;

  const prompt = `Buat ${BRAINSTORM_TITLE_COUNT} rekomendasi judul ${workType} untuk topik "${topic}", bidang "${field}", lokasi "${location || "-"}", bahasa "${language}", ${methodPromptPart}.${sourceBlock}\n\n${SOURCE_SELECTION_RULE}\n\nKembalikan HANYA JSON array berisi ${BRAINSTORM_TITLE_COUNT} objek dengan struktur {"title": string, "description": string, "method": string, "sourceIds": string[]}. Isi description dengan deskripsi singkat 2-3 kalimat tentang fokus masalah dan arah penelitian. Jangan tambahkan teks di luar JSON.`;

  const result = await deps.runAi({
    systemInstruction:
      "Kamu asisten akademik. Keluarkan JSON valid sesuai format yang diminta tanpa teks tambahan.",
    prompt,
    temperature: 0.3,
  });

  const recommendations = parseBrainstormJsonArray(result.text);
  if (recommendations.length === 0) {
    return {
      ok: false,
      status: 502,
      error: "Format respons AI tidak valid. Silakan coba lagi.",
    };
  }

  const resolved = resolveBrainstormResult({
    recs: recommendations,
    pool: sources,
    maxTitles: BRAINSTORM_TITLE_COUNT,
    perTitle: SOURCES_PER_TITLE,
  });

  if (resolved.error) {
    return { ok: false, status: 502, error: resolved.error };
  }

  return {
    ok: true,
    recommendations: resolved.recommendations.map((r) => ({
      ...r,
      isCombined: false,
      sources: r.sources.map(toClientSource),
    })),
    activeProvider: result.activeProvider,
    usedModel: result.usedModel,
  };
}

export async function combineBrainstormTitles(
  input: CombineBrainstormInput,
  deps: BrainstormEngineDeps
): Promise<BrainstormEngineResult> {
  const validation = validateCombineInput(input.selected, input.count);
  if (!validation.ok) {
    return { ok: false, status: 400, error: validation.error };
  }

  if (input.selectedItems.length < 2) {
    return {
      ok: false,
      status: 400,
      error: "Minimal 2 judul valid diperlukan untuk digabungkan.",
    };
  }

  const autoMethod = isAutoMethod(input.method);
  const searchQuery = buildCombineSearchQuery(
    input.selectedItems.map((i) => i.title),
    input.focusNote,
    input.field,
    input.location
  );

  let freshSources: SourceSearchResult[] = [];
  try {
    if (searchQuery) {
      freshSources = await deps.searchSources(searchQuery, {
        minYear: 2010,
        limit: 12,
      });
    }
  } catch {
    freshSources = [];
  }

  const combinedPool = mergeAndDeduplicateSources<BrainstormSource>(
    input.selectedItems.map((i) => i.sources),
    freshSources
      .filter((s): s is typeof s & { year: number } => s.year !== null)
      .map((s) => ({
        title: s.title,
        authors: s.authors,
        year: s.year,
        journal: s.journal,
        doi: s.doi,
        url: s.url,
        sourceType: s.sourceType,
        snippet: s.snippet,
      })),
    20
  );

  const sourceLines = combinedPool.map(
    (source, index) =>
      `[S${index + 1}] ${source.title} — ${source.authors.slice(0, 3).join(", ")} (${source.year})${source.journal ? `. ${source.journal}` : ""}${source.doi ? `. DOI: ${source.doi}` : source.url ? `. ${source.url}` : ""}`
  );
  const sourceBlock =
    sourceLines.length > 0
      ? `\n\n=== SUMBER ARTIKEL ILMIAH GABUNGAN & TERBARU ===\n${sourceLines.join("\n")}\n`
      : "";

  const selectedLines = input.selectedItems
    .map(
      (it, idx) =>
        `${idx + 1}. "${it.title}"${it.method ? ` [${it.method}]` : ""}\n   Ringkasan: ${it.description || "-"}`
    )
    .join("\n");

  const methodInstruction = autoMethod
    ? `Tentukan metode penelitian yang PALING TEPAT untuk setiap judul gabungan (pilih satu dari: ${BRAINSTORM_METHODS.join(", ")}).`
    : `Gunakan metode penelitian "${input.method}".`;

  const combinePrompt = `Sintesis dan gabungkan ide-ide penelitian berikut menjadi ${validation.count} judul ${input.workType} baru yang utuh, logis, spesifik, dan bernilai kebaruan tinggi (bukan menempel paksa):\n\n=== JUDUL YANG DIGABUNGKAN ===\n${selectedLines}\n\nBahasa: ${input.language}\n${input.focusNote ? `Arahan tambahan pengguna: ${input.focusNote}\n` : ""}${methodInstruction}${sourceBlock}\n\n${SOURCE_SELECTION_RULE}\n\nKembalikan HANYA JSON array berisi ${validation.count} objek dengan struktur {"title": string, "description": string, "method": string, "sourceIds": string[]}. Pada description, jelaskan 2-3 kalimat bagaimana judul ini memadukan ide-ide terpilih sekaligus kebaruannya. Jangan tambahkan teks di luar JSON.`;

  const result = await deps.runAi({
    systemInstruction:
      "Kamu asisten metodologi akademik. Keluarkan JSON valid sesuai format yang diminta tanpa teks tambahan.",
    prompt: combinePrompt,
    temperature: 0.3,
  });

  const recommendations = parseBrainstormJsonArray(result.text);
  if (recommendations.length === 0) {
    return {
      ok: false,
      status: 502,
      error: "Format respons AI tidak valid. Silakan coba lagi.",
    };
  }

  const combinedRecommendations = mapCombinedSources(
    recommendations,
    combinedPool,
    validation.count,
    autoMethod,
    input.method
  );
  if (combinedRecommendations.length === 0) {
    return {
      ok: false,
      status: 502,
      error:
        "Judul gabungan tidak dapat disertai sumber referensi nyata. Coba pilih judul lain atau tambahkan fokus.",
    };
  }

  return {
    ok: true,
    recommendations: combinedRecommendations,
    activeProvider: result.activeProvider,
    usedModel: result.usedModel,
  };
}
