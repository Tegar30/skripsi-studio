import { NextResponse } from "next/server";
import { runAiGeneration } from "@/lib/ai-client";
import { withAuth } from "@/lib/route-auth";
import { cleanText, jsonError, parseJsonObject } from "@/lib/server-validation";
import {
  searchAcademicSources,
  type SourceSearchResult,
} from "@/lib/academic/source-search";
import {
  BRAINSTORM_METHODS,
  buildCombineSearchQuery,
  isAutoMethod,
  mergeAndDeduplicateSources,
  normalizeRecommendedMethod,
  validateCombineInput,
} from "@/lib/brainstorm-combine";
import { resolveBrainstormResult } from "@/lib/academic/brainstorm-sources";

/** Jumlah judul hasil brainstorming dan batas sumber per judul. */
const BRAINSTORM_TITLE_COUNT = 5;
const SOURCES_PER_TITLE = 5;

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

const SOURCE_SELECTION_RULE = `Aturan pemilihan sourceIds untuk setiap judul:
- Pilih minimal 3 kode sumber dari daftar [S1]..[SN] (maksimal bebas sesuai kebutuhan untuk membangun pondasi judul dan bahan penulisan).
- Gunakan 4 tingkat kedekatan sumber secara fleksibel (tidak harus dibagi rata, sesuaikan dengan ketersediaan daftar):
  1. Sangat mendekati: kasus/topik sama persis dan metode penelitian sama.
  2. Mendekati: kasus sama dengan metode berbeda, atau metode sama dengan kasus berbeda.
  3. Agak mendekati: masih berkaitan dengan topik/judul atau metode yang dipakai sebagai referensi pendukung.
  4. Jauh: masih memiliki sangkut paut atau konteks umum dengan penelitian.`;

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

export const POST = withAuth(async (request, { supabase, user }) => {
  try {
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
    ) => {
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
            autoMethod ? undefined : method
          ),
          isCombined,
          sourceIds,
          ...(sourceNote ? { sourceNote } : {}),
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

      const withSources = mapped.filter((r) => r.sources.length >= 1);
      const hasEnough = withSources.some((r) => r.sources.length >= 2);
      return hasEnough
        ? withSources.filter((r) => r.sources.length >= 2)
        : withSources;
    };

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

      const combinePrompt = `Sintesis dan gabungkan ide-ide penelitian berikut menjadi ${validation.count} judul ${workType} baru yang utuh, logis, spesifik, dan bernilai kebaruan tinggi (bukan menempel paksa):\n\n=== JUDUL YANG DIGABUNGKAN ===\n${selectedLines}\n\nBahasa: ${language}\n${focusNote ? `Arahan tambahan pengguna: ${focusNote}\n` : ""}${methodInstruction}${sourceBlock}\n\n${SOURCE_SELECTION_RULE}\n\nKembalikan HANYA JSON array berisi ${validation.count} objek dengan struktur {"title": string, "description": string, "method": string, "sourceIds": string[]}. Pada description, jelaskan 2-3 kalimat bagaimana judul ini memadukan ide-ide terpilih sekaligus kebaruannya. Jangan tambahkan teks di luar JSON.`;

      const result = await runAiGeneration({
        supabase,
        userId: user.id,
        systemInstruction:
          "Kamu asisten metodologi akademik. Keluarkan JSON valid sesuai format yang diminta tanpa teks tambahan.",
        prompt: combinePrompt,
        temperature: 0.3,
      });

      const recommendations = parseJsonArray(result.text);
      if (recommendations.length === 0) {
        return jsonError(
          "Format respons AI tidak valid. Silakan coba lagi.",
          502
        );
      }

      const combinedRecommendations = mapSourcesForRecs(
        recommendations,
        combinedPool,
        validation.count,
        true
      );
      if (combinedRecommendations.length === 0) {
        return jsonError(
          "Judul gabungan tidak dapat disertai sumber referensi nyata. Coba pilih judul lain atau tambahkan fokus.",
          502
        );
      }

      return NextResponse.json({
        recommendations: combinedRecommendations,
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

    // Cari artikel ilmiah nyata dari OpenAlex + Crossref (perluas jika hasil awal minim).
    const searchQuery = [topic, field, location].filter(Boolean).join(" ");
    let sources = await searchAcademicSources(searchQuery, {
      minYear: 2010,
      limit: 18,
    });
    if (sources.length < 6 && location) {
      const broader = await searchAcademicSources(`${topic} ${field}`.trim(), {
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

    // Tidak ada sumber nyata sama sekali → jangan panggil AI, balas error jelas.
    if (sources.length === 0) {
      return NextResponse.json(
        {
          error:
            "Tidak ada sumber referensi nyata yang ditemukan untuk topik ini (OpenAlex/Crossref kosong). Coba topik atau bidang yang lebih spesifik.",
        },
        { status: 404 }
      );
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

    const result = await runAiGeneration({
      supabase,
      userId: user.id,
      systemInstruction:
        "Kamu asisten akademik. Keluarkan JSON valid sesuai format yang diminta tanpa teks tambahan.",
      prompt,
      temperature: 0.3,
    });

    const recommendations = parseJsonArray(result.text);
    if (recommendations.length === 0) {
      return jsonError(
        "Format respons AI tidak valid. Silakan coba lagi.",
        502
      );
    }

    const resolved = resolveBrainstormResult({
      recs: recommendations,
      pool: sources,
      maxTitles: BRAINSTORM_TITLE_COUNT,
      perTitle: SOURCES_PER_TITLE,
    });

    if (resolved.error) {
      return jsonError(resolved.error, 502);
    }

    // Normalisasi bentuk sumber agar cocok dengan tipe klien (year wajib angka).
    const clientSource = (s: SourceSearchResult): BrainstormSource => ({
      title: s.title,
      authors: Array.isArray(s.authors) ? s.authors : [],
      year: Number(s.year) || new Date().getFullYear(),
      journal: s.journal,
      doi: s.doi,
      url: s.url,
      sourceType: s.sourceType || "journal",
      snippet: s.snippet || "",
    });

    return NextResponse.json({
      recommendations: resolved.recommendations.map((r) => ({
        ...r,
        isCombined: false,
        sources: r.sources.map(clientSource),
      })),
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
