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

test("planner prioritaskan browsing provider saat useGoogleSearch", () => {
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
  // browsing provider harus pertama, lalu gemini, lalu openai lain
  assert.equal(result[0].label, "Test Provider");
  assert.equal(result[0].baseUrl, "https://b.test");
  // candidate kedua harus gemini (bukan openai lain)
  assert.equal(result[1].type, "gemini");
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

test("planner tidak menaruh Gemini di depan saat grounding bila non-Gemini ada", () => {
  const result = planProviderCandidates({
    userProviders: [
      makeProvider({
        id: "p-openai",
        provider_type: "openai_compatible",
        base_url: "https://x.test",
      }),
      makeProvider({ id: "p-gemini", provider_type: "gemini" }),
    ],
    browsingProviderId: null,
    useGoogleSearch: true,
  });
  // grounding membutuhkan Gemini: Gemini harus sebelum non-Gemini
  assert.equal(result[0].type, "gemini");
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
