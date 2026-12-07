import { NextResponse, type NextRequest } from "next/server";
import { runAiGeneration } from "@/lib/ai-client";
import { getRouteAuth } from "@/lib/supabase";
import { cleanText, jsonError, parseJsonObject } from "@/lib/server-validation";
import { searchAcademicSources, type SourceSearchResult } from "@/lib/academic/source-search";
import { loadPreferenceInstruction } from "@/lib/preference-prompt";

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
  sourceIds: string[];
  sources?: BrainstormSource[];
}

function parseJsonArray(raw: string): BrainstormRecommendation[] {
  let text = raw.trim();
  // Buang pembungkus code block markdown.
  text = text.replace(/^```(?:json)?\s*/i, "").replace(/\s*```$/i, "").trim();
  const start = text.indexOf("[");
  const end = text.lastIndexOf("]");
  if (start === -1 || end === -1) return [];
  const jsonText = text.slice(start, end + 1);
  try {
    const parsed = JSON.parse(jsonText);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter((item): item is Record<string, unknown> => typeof item === "object" && item !== null)
      .map((item) => ({
        title: String(item.title ?? "").trim(),
        description: String(item.description ?? "").trim(),
        sourceIds: Array.isArray(item.sourceIds)
          ? item.sourceIds.filter((s): s is string => typeof s === "string").slice(0, 6)
          : [],
      }))
      .filter((item) => item.title);
  } catch {
    return [];
  }
}

export async function POST(request: NextRequest) {
  try {
    const { supabase, user } = await getRouteAuth(request);
    if (!user) {
      return NextResponse.json({ error: "Sesi login tidak ditemukan" }, { status: 401 });
    }
    const prefsInstruction = await loadPreferenceInstruction(supabase, user.id);

    const body = await parseJsonObject(request);
    if (!body) return jsonError("Body JSON tidak valid", 400);
    const topic = cleanText(body.topic, 4000);
    const field = cleanText(body.field, 200);
    const location = cleanText(body.location, 200);
    const language = cleanText(body.language, 50) || "Indonesia";
    const workType = cleanText(body.workType, 100) || "Skripsi";
    const method = cleanText(body.method, 100);

    if (!topic || !field) {
      return NextResponse.json(
        { error: "Topik dan bidang ilmu wajib diisi" },
        { status: 400 }
      );
    }

    // Cari 12-15 artikel ilmiah nyata dari OpenAlex + Crossref.
    const searchQuery = [topic, field, location].filter(Boolean).join(" ");
    const sources = await searchAcademicSources(searchQuery, { minYear: 2010, limit: 15 });

    const sourceLines = sources.map(
      (source, index) =>
        `[S${index + 1}] ${source.title} — ${source.authors.slice(0, 3).join(", ")} (${source.year})${source.journal ? `. ${source.journal}` : ""}${source.doi ? `. DOI: ${source.doi}` : source.url ? `. ${source.url}` : ""}`
    );

    const sourceBlock = sourceLines.length > 0
      ? `\n\n=== SUMBER ARTIKEL ILMIAH ===\n${sourceLines.join("\n")}\n`
      : "";

    const prompt = `Buat 10 rekomendasi judul ${workType} untuk topik "${topic}", bidang "${field}", lokasi "${location || "-"}", bahasa "${language}", metode "${method || "-"}".${sourceBlock}\n\nKembalikan HANYA JSON array berisi 10 objek dengan struktur {"title": string, "description": string, "sourceIds": string[]}. Isi description dengan deskripsi singkat 2-3 kalimat tentang fokus masalah dan arah penelitian. Isi sourceIds dengan 2-3 kode sumber paling relevan dari daftar [S1]..[S${sources.length}] di atas. Jangan tambahkan teks di luar JSON.`;

    const result = await runAiGeneration({
      supabase,
      userId: user.id,
      systemInstruction: `${prefsInstruction}\n\nKamu asisten akademik. Keluarkan JSON valid sesuai format yang diminta tanpa teks tambahan.`,
      prompt,
    });

    const recommendations = parseJsonArray(result.text);
    if (recommendations.length === 0) {
      return jsonError("Format respons AI tidak valid. Silakan coba lagi.", 502);
    }

    // Petakan sourceIds ke artikel asli; jika kosong pasangkan 2 sumber relevan otomatis.
    const mapped = recommendations.slice(0, 10).map((rec, recIndex) => {
      const matched = rec.sourceIds
        .map((sid) => {
          const match = sid.trim().match(/^\[?S(\d+)\]?$/i);
          if (!match) return null;
          const idx = Number(match[1]) - 1;
          return idx >= 0 && idx < sources.length ? sources[idx] : null;
        })
        .filter((s): s is SourceSearchResult => s !== null);

      let finalSources = matched.slice(0, 3);
      if (finalSources.length === 0 && sources.length > 0) {
        const offset = recIndex % sources.length;
        finalSources = sources.slice(offset, offset + 2);
        if (finalSources.length < 2 && sources.length >= 2) {
          finalSources = sources.slice(0, 2);
        }
      }

      const sourceIds = finalSources.map((s) => `S${sources.indexOf(s) + 1}`);

      return {
        title: rec.title,
        description: rec.description || "Deskripsi tidak tersedia.",
        sourceIds,
        sources: finalSources.map((s): BrainstormSource => ({
          title: s.title,
          authors: s.authors,
          year: s.year,
          journal: s.journal,
          doi: s.doi,
          url: s.url,
          sourceType: s.sourceType,
          snippet: s.snippet,
        })),
      };
    });

    return NextResponse.json({
      recommendations: mapped,
      activeProvider: result.activeProvider,
      usedModel: result.usedModel,
    });
  } catch (error: unknown) {
    const msg = error instanceof Error ? error.message : String(error);
    const status = typeof (error as { status?: unknown })?.status === "number" ? (error as { status: number }).status : 502;
    console.error("Brainstorming API error:", msg);
    return NextResponse.json(
      { error: msg || "Gagal mengakses layanan AI" },
      { status }
    );
  }
}
