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
  readCachedCategories,
  writeCachedCategories,
} from "@/lib/search/cache";
import {
  createServiceRoleClient,
  createSupabaseCacheAdapter,
} from "@/lib/search/cache-supabase";
import {
  runSearchPlan,
  type CategoryResult,
  type Provider,
} from "@/lib/search/router";
import { mergeAndDeduplicateSources } from "@/lib/brainstorm-combine";
import {
  buildDeduplicationSets,
  filterDuplicates,
} from "@/lib/reference-dedup";
import { sourceToReference } from "@/lib/search/to-reference";
import { searchAcademic } from "@/lib/search/academic";
import { searchNews } from "@/lib/search/news";
import { searchRegulation } from "@/lib/search/regulation";
import { searchBps } from "@/lib/search/bps";
import { searchBmkg } from "@/lib/search/bmkg";
import { createSupabaseProjectRepository } from "@/lib/project-repository";
import type { NormalizedSource } from "@/lib/search/types";
import type { BrainstormSourceLike } from "@/lib/brainstorm-combine";

const PLANNER_ROUTER_BUDGET_MS = 12_000;

// --- Planner via AI (opsional) ---
async function getSearchPlan(
  topic: string,
  subchapterTitle: string,
  field: string,
  location: string,
  supabase: SupabaseClient,
  userId: string,
  deadline: number
) {
  const timeoutMs = Math.max(1, Math.min(3_000, deadline - Date.now()));
  return planSearchWithLlm(
    { topic, subchapterTitle, field, location },
    async (prompt) => {
      const result = await runAiGeneration({
        supabase,
        userId,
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

export const POST = withAuth(async (request, { supabase, user }) => {
  // --- Cache adapter Supabase: baca (user) + tulis (service role) ---
  const cacheAdapter = createSupabaseCacheAdapter(
    supabase,
    createServiceRoleClient()
  );

  // --- Provider map ---
  function buildProviders(
    userSettings: {
      minYear?: number;
    } | null,
    location?: string
  ): Record<string, Provider> {
    const timeoutFrom = (deadline: number) =>
      Math.max(1, Math.min(6_000, deadline - Date.now()));
    return {
      academic: async (category, context) =>
        searchAcademic(category.keywords, {
          minYear: userSettings?.minYear ?? 2010,
          limit: 5,
          signal: context.signal,
          timeoutMs: timeoutFrom(context.deadline),
        }),
      news: async (category, context) =>
        searchNews(category.keywords, {
          limit: 3,
          signal: context.signal,
          timeoutMs: timeoutFrom(context.deadline),
        }),
      regulation: async (category, context) =>
        searchRegulation(category.keywords, {
          limit: 3,
          signal: context.signal,
          timeoutMs: timeoutFrom(context.deadline),
        }),
      bps: async (category, context) =>
        searchBps(category.keywords, {
          apiKey: process.env.BPS_API_KEY,
          limit: 3,
          signal: context.signal,
          timeoutMs: timeoutFrom(context.deadline),
        }),
      bmkg: async (category, context) =>
        searchBmkg(category.keywords, {
          limit: 3,
          location,
          regionCode: category.regionCode,
          signal: context.signal,
          timeoutMs: timeoutFrom(context.deadline),
        }),
    };
  }

  try {
    const startedAt = Date.now();
    const deadline = startedAt + PLANNER_ROUTER_BUDGET_MS;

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

    // 2) Rencana pencarian (maks 3 kategori, sisa budget planner)
    const plan = await getSearchPlan(
      topic,
      subchapterTitle,
      field,
      location || "",
      supabase,
      user.id,
      deadline
    );
    if (!plan || plan.categories.length === 0) {
      return jsonError("Gagal membuat rencana pencarian", 502);
    }

    // 3) Bagi kategori menjadi cache hit (termasuk empty) dan miss.
    const { cached, misses } = await readCachedCategories(
      cacheAdapter,
      plan.categories
    );

    // 4) Jalankan router hanya untuk miss, dengan satu deadline bersama.
    let freshSources: NormalizedSource[] = [];
    let freshCategories: CategoryResult[] = [];
    if (misses.length > 0) {
      const providers = buildProviders(settings, location);
      const result = await runSearchPlan({ categories: misses }, providers, {
        deadline,
      });
      freshSources = result.sources;
      freshCategories = result.categories;

      // Tulis hanya outcome ok/empty; error/rate limit tidak di-cache.
      await writeCachedCategories(cacheAdapter, misses, freshCategories);
    }

    const cachedSources = cached.flatMap((result) => result.sources);
    const byCategory = new Map(
      [...cached, ...freshCategories].map((result) => [result.category, result])
    );
    const categories = plan.categories
      .map((category) => byCategory.get(category.name))
      .filter((result): result is CategoryResult => Boolean(result));

    // 5) Gabung + dedupe lintas kategori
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
      categories,
      references: allRefs ?? [],
    });
  } catch (error) {
    console.error("Search context error:", error);
    return jsonError("Gagal mencari konteks referensi", 502);
  }
});
