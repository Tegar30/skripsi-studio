/**
 * Endpoint pencarian konteks multi-kategori untuk AI generation.
 * Flow: planner → cache → router (providers) → dedupe → insert project_references.
 * Cegah duplikasi baris untuk project_id yang sama via file_url/judul existing.
 */

import { NextResponse } from "next/server";
import type { SupabaseClient } from "@supabase/supabase-js";
import { withAuth } from "@/lib/route-auth";
import {
  cleanText,
  isUuid,
  jsonError,
  optionalCleanText,
} from "@/lib/server-validation";
import { planSearchWithLlm } from "@/lib/search/query-planner";
import { runAiGeneration } from "@/lib/ai-client";
import {
  safeCacheGet,
  safeCacheSet,
  type CacheAdapter,
  type SearchCacheRow,
} from "@/lib/search/cache";
import { runSearchPlan, type Provider } from "@/lib/search/router";
import { mergeAndDeduplicateSources } from "@/lib/brainstorm-combine";
import {
  buildDeduplicationSets,
  filterDuplicates,
} from "@/lib/reference-dedup";
import { sourceToReference } from "@/lib/search/to-reference";
import { searchAcademic } from "@/lib/search/academic";
import { searchNews } from "@/lib/search/news";
import { searchWeb } from "@/lib/search/web-search";
import { searchBps } from "@/lib/search/bps";
import { searchBmkg } from "@/lib/search/bmkg";
import { createSupabaseProjectRepository } from "@/lib/project-repository";
import type { NormalizedSource } from "@/lib/search/types";
import type { BrainstormSourceLike } from "@/lib/brainstorm-combine";

// --- Planner via AI (opsional) ---
async function getSearchPlan(
  topic: string,
  subchapterTitle: string,
  field: string,
  location: string,
  supabase: SupabaseClient,
  userId: string
) {
  return planSearchWithLlm(
    { topic, subchapterTitle, field, location },
    async (prompt) => {
      const result = await runAiGeneration({
        supabase,
        userId,
        prompt,
        useGoogleSearch: false,
        temperature: 0,
        timeoutMs: 3_000,
      });
      return result.text;
    }
  );
}

export const POST = withAuth(async (request, { supabase, user }) => {
  // --- Cache adapter Supabase ---
  const cacheAdapter: CacheAdapter = {
    async get(category: string, queryKey: string) {
      const { data, error } = await supabase
        .from("search_cache")
        .select("results, expires_at")
        .eq("category", category)
        .eq("query_key", queryKey)
        .single();
      if (error || !data) return null;
      return { category, query_key: queryKey, ...data } as SearchCacheRow;
    },
    async upsert(row) {
      const { error } = await supabase.from("search_cache").upsert(
        {
          category: row.category,
          query_key: row.query_key,
          results: row.results,
          expires_at: row.expires_at,
        },
        { onConflict: "category,query_key" }
      );
      if (error) throw error;
    },
  };

  // --- Provider map ---
  function buildProviders(
    userSettings: {
      minYear?: number;
    } | null
  ): Record<string, Provider> {
    return {
      academic: async (kw) =>
        searchAcademic(kw, {
          minYear: userSettings?.minYear ?? 2010,
          limit: 5,
        }),
      news: async (kw) => searchNews(kw, { limit: 3 }),
      regulation: async (kw) =>
        searchWeb(kw, {
          includeDomains: ["peraturan.bpk.go.id", "jdih.bpk.go.id"],
          maxResults: 3,
        }),
      bps: async (kw) =>
        searchBps(kw, { apiKey: process.env.BPS_API_KEY, limit: 3 }),
      bmkg: async (kw) => searchBmkg(kw, { limit: 3 }),
    };
  }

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

    // 1) Ambil project + setting user
    const repo = createSupabaseProjectRepository(supabase);
    const project = await repo.get(projectId);
    if (!project) return jsonError("Project tidak ditemukan", 404);

    const { data: settings } = await supabase
      .from("user_account_settings")
      .select("*")
      .eq("user_id", user.id)
      .single();

    // 2) Rencana pencarian (maks 3 kategori, planner maksimal 3 detik)
    const plannerStartedAt = Date.now();
    const plan = await getSearchPlan(
      topic,
      subchapterTitle,
      field,
      location || "",
      supabase,
      user.id
    );
    if (!plan || plan.categories.length === 0) {
      return jsonError("Gagal membuat rencana pencarian", 502);
    }

    // 3) Cek cache per kategori
    const providers = buildProviders(settings);
    const cachedSources: NormalizedSource[] = [];
    const uncachedCategories: typeof plan.categories = [];

    for (const cat of plan.categories) {
      const queryKey = cat.keywords
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, "_")
        .slice(0, 100);
      const cached = await safeCacheGet(cacheAdapter, cat.name, queryKey);
      if (cached?.length) {
        cachedSources.push(...cached);
      } else {
        uncachedCategories.push(cat);
      }
    }

    // 4) Jalankan router untuk kategori yang belum cache
    let freshSources: NormalizedSource[] = [];
    if (uncachedCategories.length > 0) {
      const freshPlan = { categories: uncachedCategories };
      const result = await runSearchPlan(freshPlan, providers, {
        totalBudgetMs: Math.max(0, 12_000 - (Date.now() - plannerStartedAt)),
      });
      freshSources = result.sources;

      // Simpan ke cache
      for (const cat of uncachedCategories) {
        const catSources = freshSources.filter((s) => s.category === cat.name);
        if (catSources.length > 0) {
          const queryKey = cat.keywords
            .toLowerCase()
            .replace(/[^a-z0-9]+/g, "_")
            .slice(0, 100);
          await safeCacheSet(cacheAdapter, cat.name, queryKey, catSources);
        }
      }
    }

    // 5) Gabung + dedupe lintas kategori (mergeAndDeduplicateSources expects array of arrays)
    // Convert NormalizedSource to BrainstormSourceLike (authors defaults to [])
    const toBrainstormLike = (s: NormalizedSource): BrainstormSourceLike => ({
      ...s,
      authors: s.authors ?? [],
      year: s.year ?? new Date().getFullYear(),
    });
    const allSources = mergeAndDeduplicateSources(
      [cachedSources.map(toBrainstormLike)],
      freshSources.map(toBrainstormLike),
      20
    ) as NormalizedSource[];

    // 6) Cek duplikat existing di project_references (file_url atau judul)
    const { data: existing } = await supabase
      .from("project_references")
      .select("id,metadata")
      .eq("project_id", projectId);

    const existingRows = (existing ?? []) as Array<{
      id: string;
      metadata?: Record<string, unknown> | null;
    }>;
    const { seenDoi, seenTitle } = buildDeduplicationSets(existingRows);
    const toInsert = filterDuplicates(allSources, seenDoi, seenTitle)
      .map((s) => sourceToReference(s))
      .map((row) => ({
        project_id: projectId,
        file_url: row.file_url,
        url: row.url,
        source_type: row.source_type,
        extracted_text: row.extracted_text,
        metadata: row.metadata,
        is_verified: false,
      }));

    // 7) Insert batch
    if (toInsert.length > 0) {
      const { error } = await supabase
        .from("project_references")
        .insert(toInsert);
      if (error) throw error;
    }

    // 8) Return all refs for UI
    const { data: allRefs, error: listError } = await supabase
      .from("project_references")
      .select(
        "id,file_url,url,source_type,extracted_text,metadata,is_verified,created_at"
      )
      .eq("project_id", projectId)
      .order("created_at", { ascending: false })
      .limit(200);
    if (listError) throw listError;

    return NextResponse.json({
      added: toInsert.length,
      plan: plan.categories.map((c) => c.name),
      references: allRefs ?? [],
    });
  } catch (error) {
    console.error("Search context error:", error);
    return jsonError("Gagal mencari konteks referensi", 502);
  }
});
