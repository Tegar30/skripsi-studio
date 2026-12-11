import test from "node:test";
import assert from "node:assert/strict";
import {
  normalizeDoi,
  buildOpenAlexUrl,
  searchOpenAlex,
} from "@/lib/academic/source-search";

test("normalizeDoi strips URL/prefix and lowercases DOI", () => {
  assert.equal(normalizeDoi("https://doi.org/10.1234/ABC"), "10.1234/abc");
  assert.equal(normalizeDoi("http://dx.doi.org/10.5678/XyZ"), "10.5678/xyz");
  assert.equal(normalizeDoi("doi: 10.1000/Test"), "10.1000/test");
  assert.equal(normalizeDoi("  10.1234/ABC  "), "10.1234/abc");
  assert.equal(normalizeDoi(""), undefined);
  assert.equal(normalizeDoi(undefined), undefined);
});

test("buildOpenAlexUrl menyertakan api_key hanya bila tersedia", () => {
  const withoutKey = buildOpenAlexUrl("literasi keuangan", { limit: 5 });
  assert.match(withoutKey, /^https:\/\/api\.openalex\.org\/works\?/);
  assert.doesNotMatch(withoutKey, /api_key=/);
  assert.match(withoutKey, /per-page=5/);

  const withKey = buildOpenAlexUrl("literasi keuangan", {
    limit: 5,
    apiKey: "kunci-rahasia",
  });
  assert.match(withKey, /api_key=kunci-rahasia/);
});

test("buildOpenAlexUrl meng-encode query dan filter tahun/bahasa", () => {
  const url = buildOpenAlexUrl("inflasi & pajak daerah", {
    minYear: 2015,
    language: "Indonesia",
    limit: 7,
  });
  assert.match(
    url,
    /search=inflasi(?:\+|%20)%26(?:\+|%20)pajak(?:\+|%20)daerah/
  );
  assert.match(
    url,
    /from_publication_date%3A2015-01-01|from_publication_date:2015-01-01/
  );
  assert.match(url, /language%3Aid|language:id/);
  assert.match(url, /per-page=7/);
});

test("OpenAlex mengirim User-Agent jelas dan meneruskan abort signal", async () => {
  const originalFetch = globalThis.fetch;
  const controller = new AbortController();
  let request: { url: string; init?: RequestInit } | undefined;
  globalThis.fetch = async (input, init) => {
    request = { url: String(input), init };
    return Response.json({ results: [] });
  };
  try {
    await searchOpenAlex("literasi", {
      signal: controller.signal,
      timeoutMs: 25,
    });
  } finally {
    globalThis.fetch = originalFetch;
  }
  assert.ok(request);
  const headers = new Headers(request.init?.headers);
  assert.match(headers.get("user-agent") ?? "", /skripsi-studio/i);
  assert.ok(request.init?.signal);
  assert.notEqual(request.init?.signal, controller.signal);
  assert.doesNotMatch(request.url, /api_key=/);
});
