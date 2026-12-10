import test from "node:test";
import assert from "node:assert/strict";
import {
  buildTavilyQuery,
  buildOllamaQuery,
  parseTavilyResponse,
  parseOllamaResponse,
} from "../src/lib/search/web-search";

test("buildTavilyQuery menyertakan include_domains bila disediakan", () => {
  const query = buildTavilyQuery("pajak daerah", {
    includeDomains: ["peraturan.bpk.go.id", "jdih.bpk.go.id"],
  });
  assert.match(
    query,
    /"include_domains":\s*\[\s*"peraturan\.bpk\.go\.id"\s*,\s*"jdih\.bpk\.go\.id"\s*\]/
  );
});

test("buildOllamaQuery mengubah include_domains menjadi operator site:", () => {
  const query = buildOllamaQuery("pajak daerah", {
    includeDomains: ["peraturan.bpk.go.id", "jdih.bpk.go.id"],
  });
  assert.match(query, /site:peraturan\.bpk\.go\.id/);
  assert.match(query, /site:jdih\.bpk\.go\.id/);
  assert.doesNotMatch(query, /include_domains/);
});

test("parseTavilyResponse menangani response kosong/malformed", () => {
  assert.deepEqual(parseTavilyResponse(null), []);
  assert.deepEqual(parseTavilyResponse({}), []);
  assert.deepEqual(parseTavilyResponse({ results: "bukan array" }), []);
  assert.deepEqual(parseTavilyResponse({ results: [] }), []);
});

test("parseTavilyResponse memetakan ke NormalizedSource", () => {
  const resp = {
    results: [
      {
        title: "UU Pajak Baru",
        url: "https://peraturan.bpk.go.id/uu/123",
        content: "Isi peraturan...",
        published_date: "2026-06-15",
      },
    ],
  };
  const result = parseTavilyResponse(resp);
  assert.equal(result.length, 1);
  assert.equal(result[0].category, "regulation");
  assert.equal(result[0].sourceName, "peraturan.bpk.go.id");
  assert.ok(result[0].url?.includes("peraturan.bpk.go.id"));
});

test("parseOllamaResponse defensif: tangani string, array, atau null", () => {
  assert.deepEqual(parseOllamaResponse(null), []);
  assert.deepEqual(parseOllamaResponse("bukan json"), []);
  assert.deepEqual(parseOllamaResponse({}), []);
  assert.deepEqual(parseOllamaResponse({ results: "bukan array" }), []);
});

test("parseOllamaResponse memetakan hasil Ollama (array of objects)", () => {
  const resp = {
    results: [
      {
        title: "Peraturan Menteri Baru",
        url: "https://jdih.bpk.go.id/permendikbud/456",
        snippet: "Ringkasan peraturan...",
      },
    ],
  };
  const result = parseOllamaResponse(resp);
  assert.equal(result.length, 1);
  assert.equal(result[0].category, "regulation");
  assert.ok(result[0].url?.includes("jdih.bpk.go.id"));
});

test("parseOllamaResponse tidak melempar error saat item tidak lengkap", () => {
  const resp = {
    results: [{ title: "Tanpa URL" }, { url: "https://example.com" }, {}],
  };
  const result = parseOllamaResponse(resp);
  // Semua item tidak lengkap (kurang title DAN url) → 0 hasil valid
  assert.equal(result.length, 0);
  assert.ok(result.every((r) => r.category === "regulation"));
});
