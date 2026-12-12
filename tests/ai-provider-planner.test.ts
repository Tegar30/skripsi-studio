import test from "node:test";
import assert from "node:assert/strict";
import {
  planProviderCandidates,
  type ProviderCandidate,
} from "@/lib/ai-provider-planner";

function makeProvider(
  overrides: Partial<ProviderCandidate> & { id: string }
): ProviderCandidate {
  return {
    label: "Test Provider",
    provider_type: "gemini",
    base_url: null,
    api_key: "sk-test",
    models: [{ id: "gemini-2.5-flash", enabled: true }],
    priority: 0,
    enable_grounding: false,
    ...overrides,
  };
}

test("planner skips providers tanpa api_key", () => {
  const result = planProviderCandidates({
    userProviders: [
      makeProvider({ id: "p1", api_key: "" }),
      makeProvider({ id: "p2", api_key: "  " }),
    ],
    browsingProviderId: null,
    useGoogleSearch: false,
  });
  assert.equal(result.length, 0);
});

test("planner skips provider tanpa model enabled", () => {
  const result = planProviderCandidates({
    userProviders: [
      makeProvider({
        id: "p1",
        models: [{ id: "gemini-2.5-flash", enabled: false }],
      }),
    ],
    browsingProviderId: null,
    useGoogleSearch: false,
  });
  assert.equal(result.length, 0);
});

test("planner expands setiap model enabled jadi satu candidate", () => {
  const result = planProviderCandidates({
    userProviders: [
      makeProvider({
        id: "p1",
        models: [
          { id: "gemini-2.5-flash", enabled: true },
          { id: "gemini-2.5-pro", enabled: true },
          { id: "gemini-2.5-flash-lite", enabled: false },
        ],
      }),
    ],
    browsingProviderId: null,
    useGoogleSearch: false,
  });
  assert.equal(result.length, 2);
  assert.deepEqual(
    result.map((c) => c.model).sort(),
    ["gemini-2.5-flash", "gemini-2.5-pro"].sort()
  );
});

test("planner normalisasi model Gemini via normalizeGeminiModel", () => {
  const result = planProviderCandidates({
    userProviders: [
      makeProvider({
        id: "p1",
        provider_type: "gemini",
        models: [{ id: " gemini-2.5-flash-lite ", enabled: true }],
      }),
    ],
    browsingProviderId: null,
    useGoogleSearch: false,
  });
  // alias 2.5-flash-lite sudah dihapus: model diteruskan apa adanya (hanya trim)
  assert.equal(result[0].model, "gemini-2.5-flash-lite");
});

test("planner tidak menggeser prioritas karena browsing provider lama", () => {
  const result = planProviderCandidates({
    userProviders: [
      makeProvider({
        id: "p-openai",
        provider_type: "openai_compatible",
        base_url: "https://x.test",
      }),
      makeProvider({ id: "p-gemini", provider_type: "gemini" }),
      makeProvider({
        id: "p-browse",
        provider_type: "openai_compatible",
        base_url: "https://b.test",
      }),
    ],
    browsingProviderId: "p-browse",
    useGoogleSearch: true,
  });
  // Legacy browsing id tidak boleh menaikkan prioritas; Gemini tetap fallback.
  assert.equal(result[0].type, "openai_compatible");
  assert.equal(result[0].baseUrl, "https://x.test");
  assert.equal(result[result.length - 1].type, "gemini");
});

test("planner utamakan non-Gemini saat tanpa grounding, Gemini tetap fallback", () => {
  const result = planProviderCandidates({
    userProviders: [
      makeProvider({ id: "p-gemini", provider_type: "gemini" }),
      makeProvider({
        id: "p-openai",
        provider_type: "openai_compatible",
        base_url: "https://x.test",
      }),
    ],
    browsingProviderId: null,
    useGoogleSearch: false,
  });
  assert.equal(result[0].type, "openai_compatible");
  assert.equal(result[result.length - 1].type, "gemini");
});

test("planner pertahankan Gemini bila hanya Gemini yang tersedia", () => {
  const result = planProviderCandidates({
    userProviders: [makeProvider({ id: "p-gemini", provider_type: "gemini" })],
    browsingProviderId: null,
    useGoogleSearch: false,
  });
  assert.equal(result.length, 1);
  assert.equal(result[0].type, "gemini");
});

test("planner tetap menaruh non-Gemini di depan meski grounding dan Gemini ada", () => {
  const result = planProviderCandidates({
    userProviders: [
      makeProvider({
        id: "p-openai",
        provider_type: "openai_compatible",
        base_url: "https://x.test",
      }),
      makeProvider({
        id: "p-gemini",
        provider_type: "gemini",
        enable_grounding: true,
      }),
    ],
    browsingProviderId: null,
    useGoogleSearch: true,
  });
  assert.equal(result[0].type, "openai_compatible");
  assert.equal(result[result.length - 1].type, "gemini");
});

test("planner membawa providerId dan enable_grounding per candidate", () => {
  const result = planProviderCandidates({
    userProviders: [
      makeProvider({
        id: "p-gemini",
        provider_type: "gemini",
        enable_grounding: true,
      }),
      makeProvider({
        id: "p-openai",
        provider_type: "openai_compatible",
        base_url: "https://x.test",
        enable_grounding: false,
      }),
    ],
    browsingProviderId: null,
    useGoogleSearch: true,
  });
  const gemini = result.find((c) => c.type === "gemini");
  const openai = result.find((c) => c.type === "openai_compatible");
  assert.equal(gemini?.providerId, "p-gemini");
  assert.equal(gemini?.enableGrounding, true);
  assert.equal(openai?.providerId, "p-openai");
  assert.equal(openai?.enableGrounding, false);
});

test("planner dedupe candidate identik (type+baseUrl+apiKey+model)", () => {
  const result = planProviderCandidates({
    userProviders: [
      makeProvider({ id: "p1", api_key: "same-key" }),
      makeProvider({ id: "p2", api_key: "same-key" }),
    ],
    browsingProviderId: null,
    useGoogleSearch: false,
  });
  // dua provider identik -> hanya 1 candidate
  assert.equal(result.length, 1);
});

test("planner fallback ke env Gemini key saat tidak ada provider user", () => {
  const result = planProviderCandidates({
    userProviders: [],
    browsingProviderId: null,
    useGoogleSearch: false,
    envGeminiKey: "env-key",
  });
  assert.ok(result.length > 0);
  assert.ok(result.every((c) => c.type === "gemini"));
  assert.ok(result.every((c) => c.apiKey === "env-key"));
  assert.ok(result.every((c) => c.enableGrounding === false));
  assert.equal(result[0].label, "Google Gemini (Bawaan)");
});

test("planner fallback env pakai envGeminiModel lebih dulu lalu default", () => {
  const result = planProviderCandidates({
    userProviders: [],
    browsingProviderId: null,
    useGoogleSearch: false,
    envGeminiKey: "env-key",
    envGeminiModel: "gemini-2.5-pro",
  });
  assert.equal(result[0].model, "gemini-2.5-pro");
  // default models ikut ditambahkan (kecuali duplikat)
  assert.ok(result.length >= 2);
});

test("planner tidak fallback env bila provider user tersedia", () => {
  const result = planProviderCandidates({
    userProviders: [makeProvider({ id: "p1" })],
    browsingProviderId: null,
    useGoogleSearch: false,
    envGeminiKey: "env-key",
  });
  assert.equal(result.length, 1);
  assert.equal(result[0].apiKey, "sk-test");
});

import {
  shouldRetryWithoutGrounding,
  withGroundingFallback,
  GROUNDING_FALLBACK_NOTICE,
} from "@/lib/ai-client";

test("shouldRetryWithoutGrounding covers quota, tool, and timeout failures", () => {
  assert.equal(
    shouldRetryWithoutGrounding(
      "429 RESOURCE_EXHAUSTED: quota exceeded for google_search"
    ),
    true
  );
  assert.equal(
    shouldRetryWithoutGrounding("tool grounding not supported"),
    true
  );
  assert.equal(shouldRetryWithoutGrounding("AbortError: timeout"), true);
  assert.equal(shouldRetryWithoutGrounding("invalid API key"), false);
});

test("withGroundingFallback retries once without google search when grounded call fails", async () => {
  const calls: Array<{ search: boolean; timeoutMs: number }> = [];
  const { result, groundingUsed } = await withGroundingFallback(
    async (search, timeoutMs) => {
      calls.push({ search, timeoutMs });
      if (search) throw new Error("429 RESOURCE_EXHAUSTED");
      return "teks tanpa grounding";
    },
    true
  );

  assert.equal(result, "teks tanpa grounding");
  assert.equal(groundingUsed, false);
  assert.deepEqual(
    calls.map((c) => c.search),
    [true, false]
  );
  assert.ok(calls[1].timeoutMs < calls[0].timeoutMs);
  assert.match(GROUNDING_FALLBACK_NOTICE, /internet/i);
});

test("withGroundingFallback meneruskan timeout planner tanpa grounding", async () => {
  let received = 0;
  await withGroundingFallback(
    async (_search, timeoutMs) => {
      received = timeoutMs;
      return "rencana";
    },
    false,
    3_000
  );
  assert.equal(received, 3_000);
});

test("withGroundingFallback does not retry on unrelated errors", async () => {
  let attempts = 0;
  await assert.rejects(
    withGroundingFallback(async () => {
      attempts += 1;
      throw new Error("invalid API key");
    }, true),
    /invalid API key/
  );
  assert.equal(attempts, 1);
});

import { mergeAiNotices } from "@/lib/ai-client";

test("mergeAiNotices appends unique notices to validation warnings", () => {
  assert.deepEqual(mergeAiNotices(["bab 4 kosong"], []), ["bab 4 kosong"]);
  assert.deepEqual(
    mergeAiNotices(["bab 4 kosong"], ["pencarian internet tidak tersedia"]),
    ["bab 4 kosong", "pencarian internet tidak tersedia"]
  );
  assert.deepEqual(
    mergeAiNotices(
      ["pencarian internet tidak tersedia"],
      ["pencarian internet tidak tersedia"]
    ),
    ["pencarian internet tidak tersedia"]
  );
});

import { resolveEffectiveGrounding } from "@/lib/ai-client";

test("effective grounding hanya untuk Gemini + flag + request + env bukan false", () => {
  const base = {
    requestAllows: true,
    candidateType: "gemini" as const,
    candidateFlag: true,
    envValue: undefined as string | undefined,
  };
  assert.equal(resolveEffectiveGrounding(base), true);
  assert.equal(
    resolveEffectiveGrounding({ ...base, requestAllows: false }),
    false
  );
  assert.equal(
    resolveEffectiveGrounding({ ...base, candidateType: "openai_compatible" }),
    false
  );
  assert.equal(
    resolveEffectiveGrounding({ ...base, candidateFlag: false }),
    false
  );
  assert.equal(
    resolveEffectiveGrounding({ ...base, envValue: "false" }),
    false
  );
  assert.equal(resolveEffectiveGrounding({ ...base, envValue: "true" }), true);
  assert.equal(resolveEffectiveGrounding({ ...base, envValue: "" }), true);
});

test("withGroundingFallback tanpa grounding hanya satu panggilan tanpa tools", async () => {
  const calls: boolean[] = [];
  const { result, groundingUsed } = await withGroundingFallback(
    async (search) => {
      calls.push(search);
      return "teks";
    },
    false
  );
  assert.equal(result, "teks");
  assert.equal(groundingUsed, false);
  assert.deepEqual(calls, [false]);
});

test("retry ungrounded yang gagal tidak diulang lagi", async () => {
  let attempts = 0;
  await assert.rejects(
    withGroundingFallback(async (search) => {
      attempts += 1;
      throw new Error(search ? "429 RESOURCE_EXHAUSTED" : "network down");
    }, true)
  );
  assert.equal(attempts, 2);
});
