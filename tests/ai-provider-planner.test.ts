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
