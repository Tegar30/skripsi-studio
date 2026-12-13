import { NextResponse } from "next/server";
import { runAiGeneration } from "@/lib/ai-client";
import { withAuth } from "@/lib/route-auth";
import { cleanText, jsonError, parseJsonObject } from "@/lib/server-validation";
import { searchAcademicSources } from "@/lib/academic/source-search";
import {
  combineBrainstormTitles,
  generateBrainstormTitles,
  type BrainstormSource,
} from "@/lib/academic/brainstorm-engine";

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

    const deps = {
      searchSources: searchAcademicSources,
      runAi: (opts: {
        systemInstruction: string;
        prompt: string;
        temperature: number;
      }) =>
        runAiGeneration({
          supabase,
          userId: user.id,
          systemInstruction: opts.systemInstruction,
          prompt: opts.prompt,
          temperature: opts.temperature,
        }),
    };

    const result =
      action === "combine"
        ? await combineBrainstormTitles(
            {
              selected: body.selected,
              count: body.count,
              focusNote: cleanText(body.focusNote, 500),
              field,
              location,
              language,
              workType,
              method,
              selectedItems: Array.isArray(body.selected)
                ? (body.selected as Array<Record<string, unknown>>)
                    .slice(0, 5)
                    .map((item) => ({
                      title: cleanText(item.title, 400),
                      description: cleanText(item.description, 1000),
                      method: cleanText(item.method, 80),
                      sources: Array.isArray(item.sources)
                        ? (item.sources as BrainstormSource[])
                        : [],
                    }))
                    .filter((item) => item.title)
                : [],
            },
            deps
          )
        : await generateBrainstormTitles(
            { topic, field, location, language, workType, method },
            deps
          );

    if (!result.ok) {
      return jsonError(result.error, result.status);
    }

    return NextResponse.json({
      recommendations: result.recommendations,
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
