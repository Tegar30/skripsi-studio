/**
 * Adapter cache Supabase: baca lewat klien user, tulis lewat service role.
 * Tulis hanya bila SUPABASE_SERVICE_ROLE_KEY tersedia; tanpa itu cache
 * dilewati (fungsionalitas pencarian tetap berjalan).
 */

import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import type { CacheAdapter, SearchCacheRow } from "./cache";

export function createSupabaseCacheAdapter(
  readClient: SupabaseClient,
  writeClient: SupabaseClient | null
): CacheAdapter {
  return {
    async get(category, queryKey) {
      const { data, error } = await readClient
        .from("search_cache")
        .select("results, expires_at")
        .eq("category", category)
        .eq("query_key", queryKey)
        .single();
      if (error || !data) return null;
      return { category, query_key: queryKey, ...data } as SearchCacheRow;
    },
    async upsert(row) {
      if (!writeClient) return;
      const { error } = await writeClient.from("search_cache").upsert(
        {
          category: row.category,
          query_key: row.query_key,
          results: row.results,
          expires_at: row.expires_at,
        },
        { onConflict: "category,query_key" }
      );
      if (error) throw new Error(error.message);
    },
  };
}

let warnedMissingServiceKey = false;

export function createServiceRoleClient(): SupabaseClient | null {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) {
    if (!warnedMissingServiceKey) {
      warnedMissingServiceKey = true;
      console.warn(
        "SUPABASE_SERVICE_ROLE_KEY belum disetel; search_cache tidak ditulis."
      );
    }
    return null;
  }
  return createClient(url, key, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}
