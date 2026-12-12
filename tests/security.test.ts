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
    "SEARXNG_BASE_URL",
    "BPS_API_KEY",
    "ENABLE_GEMINI_GROUNDING",
  ]) {
    assert.match(example, new RegExp(`^${key}=`, "m"));
  }
  assert.doesNotMatch(example, /=\S+/);
});

test("schema dan migrasi search_cache sinkron serta index valid PostgreSQL", async () => {
  const { readFile } = await import("node:fs/promises");
  const schema = await readFile(
    new URL("../supabase/schema.sql", import.meta.url),
    "utf8"
  );
  const migration = await readFile(
    new URL(
      "../supabase/migrations/20261211_add_search_cache.sql",
      import.meta.url
    ),
    "utf8"
  );

  for (const sql of [schema, migration]) {
    assert.match(sql, /create table if not exists public\.search_cache/i);
    assert.match(sql, /unique \(category, query_key\)/i);
    assert.match(sql, /check \(category in\s*\(/i);
    assert.match(sql, /enable row level security/i);
    assert.doesNotMatch(
      sql,
      /where\s+expires_at\s*>\s*now\(\)/i,
      "predicate partial index tidak immutable"
    );
    assert.doesNotMatch(
      sql,
      /on public\.search_cache[\s\S]{0,200}for (insert|update|delete)/i,
      "cache tidak boleh punya policy tulis publik"
    );
  }
  assert.match(schema, /create policy [^;]*search_cache[^;]*for select/i);
  assert.match(migration, /create policy [^;]*search_cache[^;]*for select/i);
});

test("generate route tidak memakai pencarian Gemini pendahuluan atau academic inline", async () => {
  const { readFile } = await import("node:fs/promises");
  const route = await readFile(
    new URL("../src/app/api/ai/generate/route.ts", import.meta.url),
    "utf8"
  );
  assert.doesNotMatch(route, /searchAcademicSources/);
  assert.doesNotMatch(route, /Cari fakta, data resmi/);
  assert.doesNotMatch(route, /ENABLE_GEMINI_GROUNDING\s*=/);
  assert.match(
    route,
    /useGoogleSearch:\s*action === "auto_write" && internetSearchOn/
  );

  const client = await readFile(
    new URL("../src/lib/ai-client.ts", import.meta.url),
    "utf8"
  );
  assert.match(client, /resolveEffectiveGrounding/);
  assert.match(client, /process\.env\.ENABLE_GEMINI_GROUNDING/);
  assert.match(client, /envValue !== "false"/);
});

test("schema dan migrasi menyimpan enable_grounding default false", async () => {
  const { readFile } = await import("node:fs/promises");
  const schema = await readFile(
    new URL("../supabase/schema.sql", import.meta.url),
    "utf8"
  );
  const migration = await readFile(
    new URL(
      "../supabase/migrations/20261211_add_enable_grounding.sql",
      import.meta.url
    ),
    "utf8"
  );
  assert.match(schema, /enable_grounding boolean not null default false/i);
  assert.match(
    schema,
    /add column if not exists enable_grounding boolean not null default false/i
  );
  assert.match(
    migration,
    /add column if not exists enable_grounding boolean not null default false/i
  );
});
