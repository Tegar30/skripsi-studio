import { NextResponse } from "next/server";
import { runAiGeneration } from "@/lib/ai-client";
import { withAuth } from "@/lib/route-auth";
import { cleanText, jsonError, parseJsonObject } from "@/lib/server-validation";
import {
  searchAcademicSources,
  type SourceSearchResult,
} from "@/lib/academic/source-search";
import { loadPreferenceInstruction } from "@/lib/preference-prompt";
import {
  BRAINSTORM_METHODS,
  buildCombineSearchQuery,
  isAutoMethod,
  mergeAndDeduplicateSources,
  normalizeRecommendedMethod,
  validateCombineInput,
} from "@/lib/brainstorm-combine";

interface BrainstormSource {
  title: string;
  authors: string[];
  year: number;
  journal?: string;
  doi?: string;
  url?: string;
  sourceType: string;
  snippet: string;
}

interface BrainstormRecommendation {
  title: string;
  description: string;
  method?: string;
  sourceIds: string[];
  sources?: BrainstormSource[];
}

function parseJsonArray(raw: string): BrainstormRecommendation[] {
  let text = raw.trim();
  // Buang pembungkus code block markdown.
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
          ? item.sourceIds
              .filter((s): s is string => typeof s === "string")
              .slice(0, 6)
          : [],
      }))
      .filter((item) => item.title);
  } catch {
    return [];
  }
}

export const POST = withAuth(async (request, { supabase, user }) => {
  try {
    const prefsInstruction = await loadPreferenceInstruction(supabase, user.id);

    const body = await parseJsonObject(request);
    if (!body) return jsonError("Body JSON tidak valid", 400);
    const action = body.action === "combine" ? "combine" : "generate";
    const topic = cleanText(body.topic, 4000);
    const field = cleanText(body.field, 200);
    const location = cleanText(body.location, 200);
    const language = cleanText(body.language, 50) || "Indonesia";
    const workType = cleanText(body.workType, 100) || "Skripsi";
    const method = cleanText(body.method, 100);
    const autoMethod = isAutoMethod(method);

    const mapSourcesForRecs = <T extends BrainstormSource | SourceSearchResult>(
      recs: BrainstormRecommendation[],
      pool: T[],
      maxItems: number,
      isCombined = false
    ) =>
      recs.slice(0, maxItems).map((rec, recIndex) => {
        const matched = rec.sourceIds
          .map((sid) => {
            const match = sid.trim().match(/^\[?S(\d+)\]?$/i);
            if (!match) return null;
            const idx = Number(match[1]) - 1;
            return idx >= 0 && idx < pool.length ? pool[idx] : null;
          })
          .filter((s): s is T => s !== null);

        let finalSources = matched.slice(0, 3);
        if (finalSources.length === 0 && pool.length > 0) {
          const offset = recIndex % pool.length;
          finalSources = pool.slice(offset, offset + 2);
          if (finalSources.length < 2 && pool.length >= 2) {
            finalSources = pool.slice(0, 2);
          }
        }

        const sourceIds = finalSources.map((s) => `S${pool.indexOf(s) + 1}`);
        return {
          title: rec.title,
          description: rec.description || "Deskripsi tidak tersedia.",
          method: normalizeRecommendedMethod(
            rec.method,
            autoMethod ? undefined : method
          ),
          isCombined,
          sourceIds,
          sources: finalSources.map((s): BrainstormSource => ({
            title: s.title,
            authors: Array.isArray(s.authors) ? s.authors : [],
            year: Number(s.year) || new Date().getFullYear(),
            journal: s.journal,
            doi: s.doi,
            url: s.url,
            sourceType: s.sourceType || "journal",
            snippet: s.snippet || "",
          })),
        };
      });

    if (action === "combine") {
      const validation = validateCombineInput(body.selected, body.count);
      if (!validation.ok) return jsonError(validation.error, 400);

      const rawSelected = (
        body.selected as Array<Record<string, unknown>>
      ).slice(0, 5);
      const selectedItems = rawSelected
        .map((item) => ({
          title: cleanText(item.title, 400),
          description: cleanText(item.description, 1000),
          method: cleanText(item.method, 80),
          sources: Array.isArray(item.sources)
            ? (item.sources as BrainstormSource[])
            : [],
        }))
        .filter((item) => item.title);

      if (selectedItems.length < 2) {
        return jsonError(
          "Minimal 2 judul valid diperlukan untuk digabungkan.",
          400
        );
      }

      const focusNote = cleanText(body.focusNote, 500);
      const searchQuery = buildCombineSearchQuery(
        selectedItems.map((i) => i.title),
        focusNote,
        field,
        location
      );
      let freshSources: SourceSearchResult[] = [];
      try {
        if (searchQuery) {
          freshSources = await searchAcademicSources(searchQuery, {
            minYear: 2010,
            limit: 12,
          });
        }
      } catch {
        freshSources = [];
      }

      const combinedPool = mergeAndDeduplicateSources<BrainstormSource>(
        selectedItems.map((i) => i.sources),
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

      const selectedLines = selectedItems
        .map(
          (it, idx) =>
            `${idx + 1}. "${it.title}"${it.method ? ` [${it.method}]` : ""}\n   Ringkasan: ${it.description || "-"}`
        )
        .join("\n");

      const methodInstruction = autoMethod
        ? `Tentukan metode penelitian yang PALING TEPAT untuk setiap judul gabungan (pilih satu dari: ${BRAINSTORM_METHODS.join(", ")}).`
        : `Gunakan metode penelitian "${method}".`;

      const combinePrompt = `Sintesis dan gabungkan ide-ide penelitian berikut menjadi ${validation.count} judul ${workType} baru yang utuh, logis, spesifik, dan bernilai kebaruan tinggi (bukan menempel paksa):\n\n=== JUDUL YANG DIGABUNGKAN ===\n${selectedLines}\n\nBahasa: ${language}\n${focusNote ? `Arahan tambahan pengguna: ${focusNote}\n` : ""}${methodInstruction}${sourceBlock}\n\nKembalikan HANYA JSON array berisi ${validation.count} objek dengan struktur {"title": string, "description": string, "method": string, "sourceIds": string[]}. Pada description, jelaskan 2-3 kalimat bagaimana judul ini memadukan ide-ide terpilih sekaligus kebaruannya. Isi sourceIds dengan 2-3 kode sumber paling relevan dari [S1]..[S${combinedPool.length}]. Jangan tambahkan teks di luar JSON.`;

      const result = await runAiGeneration({
        supabase,
        userId: user.id,
        systemInstruction: `${prefsInstruction}\n\nKamu asisten metodologi akademik. Keluarkan JSON valid sesuai format yang diminta tanpa teks tambahan.`,
        prompt: combinePrompt,
      });

      const recommendations = parseJsonArray(result.text);
      if (recommendations.length === 0) {
        return jsonError(
          "Format respons AI tidak valid. Silakan coba lagi.",
          502
        );
      }

      return NextResponse.json({
        recommendations: mapSourcesForRecs(
          recommendations,
          combinedPool,
          validation.count,
          true
        ),
        activeProvider: result.activeProvider,
        usedModel: result.usedModel,
      });
    }

    if (!topic || !field) {
      return NextResponse.json(
        { error: "Topik dan bidang ilmu wajib diisi" },
        { status: 400 }
      );
    }

    // Cari 12-15 artikel ilmiah nyata dari OpenAlex + Crossref.
    const searchQuery = [topic, field, location].filter(Boolean).join(" ");
    const sources = await searchAcademicSources(searchQuery, {
      minYear: 2010,
      limit: 15,
    });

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

    const prompt = `Buat 10 rekomendasi judul ${workType} untuk topik "${topic}", bidang "${field}", lokasi "${location || "-"}", bahasa "${language}", ${methodPromptPart}.${sourceBlock}\n\nKembalikan HANYA JSON array berisi 10 objek dengan struktur {"title": string, "description": string, "method": string, "sourceIds": string[]}. Isi description dengan deskripsi singkat 2-3 kalimat tentang fokus masalah dan arah penelitian. Isi sourceIds dengan 2-3 kode sumber paling relevan dari daftar [S1]..[S${sources.length}] di atas. Jangan tambahkan teks di luar JSON.`;

    const result = await runAiGeneration({
      supabase,
      userId: user.id,
      systemInstruction: `${prefsInstruction}\n\nKamu asisten akademik. Keluarkan JSON valid sesuai format yang diminta tanpa teks tambahan.`,
      prompt,
    });

    const recommendations = parseJsonArray(result.text);
    if (recommendations.length === 0) {
      return jsonError(
        "Format respons AI tidak valid. Silakan coba lagi.",
        502
      );
    }

    return NextResponse.json({
      recommendations: mapSourcesForRecs(recommendations, sources, 10, false),
      activeProvider: result.activeProvider,
      usedModel: result.usedModel,
    });
  } catch (error: unknown) {
    const msg = error instanceof Error ? error.message : String(error);
    const status =
      typeof (error as { status?: unknown })?.status === "number"
        ? (error as { status: number }).status
        : 502;
    console.error("Brainstorming API error:", msg);
    return NextResponse.json(
      { error: msg || "Gagal mengakses layanan AI" },
      { status }
    );
  }
});
