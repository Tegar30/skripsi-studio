import test from "node:test";
import assert from "node:assert/strict";
import {
  serializeProviderRow,
  validateProviderCreateInput,
} from "../src/lib/provider-payload";

const TEST_SECRET =
  "0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef";

test("validateProviderCreateInput rejects missing label, invalid type, and SSRF URLs", () => {
  const noLabel = validateProviderCreateInput(
    { label: "", provider_type: "gemini", api_key: "sk-123" },
    TEST_SECRET
  );
  assert.equal(noLabel.ok, false);

  const badType = validateProviderCreateInput(
    { label: "My AI", provider_type: "unknown_provider", api_key: "sk-123" },
    TEST_SECRET
  );
  assert.equal(badType.ok, false);

  const ssrfV4 = validateProviderCreateInput(
    {
      label: "Local",
      provider_type: "openai_compatible",
      base_url: "https://127.0.0.1/v1",
      api_key: "sk-123",
    },
    TEST_SECRET
  );
  assert.equal(ssrfV4.ok, false);

  const ssrfV6Mapped = validateProviderCreateInput(
    {
      label: "Local V6",
      provider_type: "openai_compatible",
      base_url: "https://[::ffff:127.0.0.1]/v1",
      api_key: "sk-123",
    },
    TEST_SECRET
  );
  assert.equal(ssrfV6Mapped.ok, false);
});

test("validateProviderCreateInput encrypts api_key and serializeProviderRow masks without exposing plaintext", () => {
  const created = validateProviderCreateInput(
    {
      label: "OpenAI Proxy",
      provider_type: "openai_compatible",
      base_url: "https://api.openai.com/v1/",
      api_key: "sk-secret-value-987654321",
      models: [{ id: "gpt-4o-mini", label: "GPT-4o mini" }],
    },
    TEST_SECRET
  );

  assert.equal(created.ok, true);
  if (!created.ok) return;

  assert.equal(created.data.base_url, "https://api.openai.com/v1");
  assert.ok(created.data.api_key.startsWith("enc:v1:"));
  assert.notEqual(created.data.api_key, "sk-secret-value-987654321");

  const serialized = serializeProviderRow(
    {
      id: "prov-1",
      label: created.data.label,
      provider_type: created.data.provider_type,
      preset: created.data.preset,
      base_url: created.data.base_url,
      api_key: created.data.api_key,
      models: created.data.models,
      is_active: true,
      priority: 0,
      enable_grounding: created.data.enable_grounding,
    },
    TEST_SECRET
  );

  assert.equal(serialized.has_api_key, true);
  assert.equal(serialized.api_key_masked, "sk-s...4321");
  assert.equal("api_key" in serialized, false);
});

const rowBase = {
  id: "prov-1",
  label: "My AI",
  preset: null,
  base_url: null,
  api_key: "enc:v1:ct:iv:tag",
  models: [],
  is_active: true,
  priority: 0,
};

test("enable_grounding default false dan hanya Gemini yang bisa true", async () => {
  const { resolveEnableGrounding } = await import("../src/lib/account");
  assert.equal(resolveEnableGrounding(undefined, "gemini"), false);
  assert.equal(resolveEnableGrounding(true, "gemini"), true);
  assert.equal(resolveEnableGrounding(true, "openai_compatible"), false);
  assert.equal(resolveEnableGrounding(false, "gemini"), false);
  assert.equal(resolveEnableGrounding("true", "gemini"), false);

  const missing = validateProviderCreateInput(
    { label: "Gemini", provider_type: "gemini", api_key: "sk-123" },
    TEST_SECRET
  );
  assert.equal(missing.ok, true);
  if (missing.ok) assert.equal(missing.data.enable_grounding, false);

  const gemini = validateProviderCreateInput(
    {
      label: "Gemini",
      provider_type: "gemini",
      api_key: "sk-123",
      enable_grounding: true,
    },
    TEST_SECRET
  );
  assert.equal(gemini.ok, true);
  if (gemini.ok) assert.equal(gemini.data.enable_grounding, true);

  const nonGemini = validateProviderCreateInput(
    {
      label: "OpenAI",
      provider_type: "openai_compatible",
      api_key: "sk-123",
      enable_grounding: true,
    },
    TEST_SECRET
  );
  assert.equal(nonGemini.ok, true);
  if (nonGemini.ok) assert.equal(nonGemini.data.enable_grounding, false);
});

test("enable_grounding non-boolean ditolak validasi create", () => {
  const invalid = validateProviderCreateInput(
    {
      label: "Gemini",
      provider_type: "gemini",
      api_key: "sk-123",
      enable_grounding: "true",
    },
    TEST_SECRET
  );
  assert.equal(invalid.ok, false);
  if (!invalid.ok) assert.equal(invalid.status, 400);
});

test("serializeProviderRow membawa enable_grounding dan memaksa non-Gemini false", () => {
  const gemini = serializeProviderRow(
    { ...rowBase, provider_type: "gemini", enable_grounding: true },
    TEST_SECRET
  );
  assert.equal(gemini.enable_grounding, true);

  const forced = serializeProviderRow(
    { ...rowBase, provider_type: "openai_compatible", enable_grounding: true },
    TEST_SECRET
  );
  assert.equal(forced.enable_grounding, false);
});

test("route provider memilih, menulis, dan memaksa grounding Gemini-only", async () => {
  const { readFile } = await import("node:fs/promises");
  const route = await readFile(
    new URL("../src/app/api/account/providers/route.ts", import.meta.url),
    "utf8"
  );
  const occurrences = route.match(/enable_grounding/g)?.length ?? 0;
  assert.ok(occurrences >= 5, `enable_grounding muncul ${occurrences} kali`);
  const selects = route.match(/\.select\(\s*"[^"]*"/g) ?? [];
  const providerSelects = selects.filter((select) => /api_key/.test(select));
  assert.ok(providerSelects.length >= 3);
  for (const select of providerSelects) {
    assert.match(select, /enable_grounding/);
  }
  assert.match(route, /resolveEnableGrounding/);
  assert.match(route, /typeof body\.enable_grounding !== "boolean"/);
});
