/**
 * Endpoint pencarian konteks multi-kategori untuk AI generation.
 * Thin HTTP adapter: auth, validasi input, Context Search module, dan persistensi referensi.
 */

import { NextResponse } from "next/server";
import { withAuth } from "@/lib/route-auth";
import {
  cleanText,
  isUuid,
  jsonError,
  optionalCleanText,
} from "@/lib/server-validation";
import { heuristicPlan, planSearchWithLlm } from "@/lib/search/query-planner";
import { runAiGeneration } from "@/lib/ai-client";
import {
  createServiceRoleClient,
  createSupabaseCacheAdapter,
} from "@/lib/search/cache-supabase";
import { createSupabaseProjectRepository } from "@/lib/project-repository";
import {
  buildDefaultSearchProviders,
  runContextSearch,
} from "@/lib/search/context-search";
import { persistProjectReferences } from "@/lib/search/reference-store";

export const POST = withAuth(async (request, { supabase, user }) => {
  try {
    const body = await request.json();
    const projectId = body?.projectId;
    if (!isUuid(projectId)) return jsonError("projectId tidak valid", 400);

    const topic = cleanText(body?.topic, 500);
    const subchapterTitle =
      cleanText(body?.subchapterTitle, 300) || "Latar Belakang";
    const field = cleanText(body?.field, 200) || "Umum";
    const location = optionalCleanText(body?.location, 200);

    if (!topic) return jsonError("Topik wajib diisi", 400);

    const repo = createSupabaseProjectRepository(supabase);
    const project = await repo.get(projectId);
    if (!project) return jsonError("Project tidak ditemukan", 404);

    const { data: settings } = await supabase
      .from("user_account_settings")
      .select("*")
      .eq("user_id", user.id)
      .single();

    const cacheAdapter = createSupabaseCacheAdapter(
      supabase,
      createServiceRoleClient()
    );

    const searchResult = await runContextSearch(
      { topic, subchapterTitle, field, location },
      {
        planSearch: async (query, timeoutMs) => {
          if (process.env.ENABLE_LLM_SEARCH_PLANNER === "true") {
            return planSearchWithLlm(
              query,
              async (prompt) => {
                const result = await runAiGeneration({
                  supabase,
                  userId: user.id,
                  prompt,
                  useGoogleSearch: false,
                  temperature: 0,
                  timeoutMs,
                });
                return result.text;
              },
              timeoutMs
            );
          }
          return heuristicPlan(
            [query.topic, query.field, query.location]
              .filter(Boolean)
              .join(" "),
            query.subchapterTitle
          );
        },
        cache: cacheAdapter,
        providers: buildDefaultSearchProviders({
          minYear: settings?.minYear ?? 2010,
          location,
          bpsApiKey: process.env.BPS_API_KEY,
        }),
      }
    );

    if (!searchResult.ok) {
      return jsonError(searchResult.error, searchResult.status);
    }

    const { added, references } = await persistProjectReferences(
      supabase,
      projectId,
      searchResult.sources,
      { isVerified: false }
    );

    return NextResponse.json({
      added,
      plan: searchResult.plan,
      categories: searchResult.categories,
      references,
    });
  } catch (error) {
    console.error("Search context error:", error);
    return jsonError("Gagal mencari konteks referensi", 502);
  }
});
