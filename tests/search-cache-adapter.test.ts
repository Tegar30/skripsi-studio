import test from "node:test";
import assert from "node:assert/strict";
import type { SupabaseClient } from "@supabase/supabase-js";
import { createSupabaseCacheAdapter } from "../src/lib/search/cache-supabase";

function fakeClient(
  label: string,
  log: string[],
  options: {
    row?: { results: unknown[]; expires_at: string } | null;
    upsertError?: { message: string } | null;
  } = {}
) {
  const chain = {
    select: () => chain,
    eq: () => chain,
    single: async () => {
      log.push(`${label}:select`);
      return { data: options.row ?? null, error: null };
    },
    upsert: async () => {
      log.push(`${label}:upsert`);
      return { error: options.upsertError ?? null };
    },
  };
  return {
    from: () => chain,
  } as unknown as SupabaseClient;
}

test("cache adapter membaca search_cache lewat klien user", async () => {
  const log: string[] = [];
  const row = { results: [{ title: "A" }], expires_at: "2099-01-01T00:00:00Z" };
  const adapter = createSupabaseCacheAdapter(
    fakeClient("user", log, { row }),
    null
  );
  const result = await adapter.get("academic", "inflasi");
  assert.deepEqual(log, ["user:select"]);
  assert.equal(result?.category, "academic");
  assert.equal(result?.query_key, "inflasi");
  assert.deepEqual(result?.results, row.results);
});

test("cache adapter menulis search_cache lewat klien service role, bukan klien user", async () => {
  const log: string[] = [];
  const adapter = createSupabaseCacheAdapter(
    fakeClient("user", log),
    fakeClient("service", log)
  );
  await adapter.upsert({
    category: "news",
    query_key: "kemacetan",
    results: [],
    expires_at: "2099-01-01T00:00:00Z",
  });
  assert.deepEqual(log, ["service:upsert"]);
});

test("tanpa klien service role, penulisan cache dilewati tanpa error", async () => {
  const log: string[] = [];
  const adapter = createSupabaseCacheAdapter(fakeClient("user", log), null);
  await adapter.upsert({
    category: "bps",
    query_key: "inflasi",
    results: [],
    expires_at: "2099-01-01T00:00:00Z",
  });
  assert.deepEqual(log, []);
});

test("error upsert dilempar agar safeCacheSet bisa mengabaikannya", async () => {
  const log: string[] = [];
  const adapter = createSupabaseCacheAdapter(
    fakeClient("user", log),
    fakeClient("service", log, { upsertError: { message: "rls" } })
  );
  await assert.rejects(
    adapter.upsert({
      category: "academic",
      query_key: "x",
      results: [],
      expires_at: "2099-01-01T00:00:00Z",
    }),
    /rls/
  );
});
