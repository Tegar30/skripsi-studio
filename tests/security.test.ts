import test from "node:test";
import assert from "node:assert/strict";
import {
  encryptApiKey,
  decryptApiKey,
  encryptApiKeyIfConfigured,
} from "../src/lib/crypto-key";
import {
  assertSafeExternalUrl,
  safeRedirectPath,
} from "../src/lib/server-validation";

const TEST_SECRET =
  "0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef";

test("encryptApiKey and decryptApiKey round-trip with AES-256-GCM", () => {
  const plain = "AIzaSyExampleSecretKey12345";
  const encrypted = encryptApiKey(plain, TEST_SECRET);
  assert.ok(encrypted.startsWith("enc:v1:"));
  assert.notEqual(encrypted, plain);
  assert.equal(decryptApiKey(encrypted, TEST_SECRET), plain);
});

test("decryptApiKey preserves legacy plaintext keys and rejects tampered ciphertext", () => {
  assert.equal(
    decryptApiKey("sk-legacy-plaintext", TEST_SECRET),
    "sk-legacy-plaintext"
  );
  assert.equal(encryptApiKey("", TEST_SECRET), "");
  assert.throws(() => decryptApiKey("enc:v1:invalid:tag:cipher", TEST_SECRET));
});

test("assertSafeExternalUrl allows https public URLs and blocks SSRF targets", () => {
  assert.equal(
    assertSafeExternalUrl("https://api.openai.com/v1"),
    "https://api.openai.com/v1"
  );
  assert.throws(() => assertSafeExternalUrl("http://api.openai.com/v1"));
  assert.throws(() =>
    assertSafeExternalUrl("http://169.254.169.254/latest/meta-data")
  );
  assert.throws(() => assertSafeExternalUrl("https://localhost:3000/v1"));
  assert.throws(() => assertSafeExternalUrl("https://127.0.0.1/v1"));
  assert.throws(() => assertSafeExternalUrl("https://10.0.0.1/v1"));
  assert.throws(() => assertSafeExternalUrl("https://192.168.1.1/v1"));
  assert.throws(() => assertSafeExternalUrl("https://[::1]/v1"));
  assert.throws(() => assertSafeExternalUrl("https://[::ffff:127.0.0.1]/v1"));
  assert.throws(() =>
    assertSafeExternalUrl("https://[::ffff:169.254.169.254]/v1")
  );
  assert.throws(() => assertSafeExternalUrl("https://[::]/v1"));
});

test("encryptApiKeyIfConfigured fails closed in production without secret", () => {
  const env = process.env as Record<string, string | undefined>;
  const prevNodeEnv = env.NODE_ENV;
  const prevSecret = env.API_KEY_ENCRYPTION_SECRET;
  try {
    env.API_KEY_ENCRYPTION_SECRET = "";
    env.NODE_ENV = "test";
    assert.equal(encryptApiKeyIfConfigured("sk-test-plain"), "sk-test-plain");

    env.NODE_ENV = "production";
    assert.throws(
      () => encryptApiKeyIfConfigured("sk-test-plain"),
      /API_KEY_ENCRYPTION_SECRET/
    );
  } finally {
    env.NODE_ENV = prevNodeEnv;
    if (prevSecret === undefined) delete env.API_KEY_ENCRYPTION_SECRET;
    else env.API_KEY_ENCRYPTION_SECRET = prevSecret;
  }
});

test("safeRedirectPath allows internal paths and blocks open redirects", () => {
  assert.equal(safeRedirectPath("/dashboard/proyek"), "/dashboard/proyek");
  assert.equal(safeRedirectPath("//evil.com"), "/dashboard");
  assert.equal(safeRedirectPath("/\\evil.com"), "/dashboard");
  assert.equal(safeRedirectPath("https://evil.com/phish"), "/dashboard");
  assert.equal(safeRedirectPath(null), "/dashboard");
});

test(".env.example documents every env var the app reads", async () => {
  const { readFile } = await import("node:fs/promises");
  const example = await readFile(
    new URL("../.env.example", import.meta.url),
    "utf8"
  );
  for (const key of [
    "GEMINI_API_KEY",
    "GEMINI_MODEL",
    "NEXT_PUBLIC_SUPABASE_URL",
    "NEXT_PUBLIC_SUPABASE_ANON_KEY",
    "API_KEY_ENCRYPTION_SECRET",
    "SUPABASE_SERVICE_ROLE_KEY",
    "OPENALEX_API_KEY",
    "TAVILY_API_KEY",
    "OLLAMA_API_KEY",
    "BPS_API_KEY",
    "ENABLE_GEMINI_GROUNDING",
  ]) {
    assert.match(example, new RegExp(`^${key}=`, "m"));
  }
  assert.doesNotMatch(example, /=\S+/);
});
