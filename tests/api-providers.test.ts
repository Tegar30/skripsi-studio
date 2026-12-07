import test from "node:test";
import assert from "node:assert/strict";
import {
  serializeProviderRow,
  validateProviderCreateInput,
} from "../src/lib/provider-payload";

const TEST_SECRET = "0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef";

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
    },
    TEST_SECRET
  );

  assert.equal(serialized.has_api_key, true);
  assert.equal(serialized.api_key_masked, "sk-s...4321");
  assert.equal("api_key" in serialized, false);
});
