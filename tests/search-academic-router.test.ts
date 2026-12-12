import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import type { Provider } from "../src/lib/search/router";
import type {
  NormalizedSource,
  SearchPlanCategory,
} from "../src/lib/search/types";

const source = (n: number): NormalizedSource => ({
  category: "academic",
  title: `Artikel ${n}`,
  url: `https://example.com/${n}`,
  authors: ["Peneliti"],
  year: 2024,
  sourceType: "journal",
});

async function withMockFetch(
  mock: (
    input: string | URL | Request,
    init?: RequestInit
  ) => Promise<Response>,
  run: () => Promise<void>
) {
  const originalFetch = globalThis.fetch;
  globalThis.fetch = mock;
  try {
    await run();
  } finally {
    globalThis.fetch = originalFetch;
  }
}

function openAlexResponse(count: number): Response {
  return Response.json({
    results: Array.from({ length: count }, (_, index) => ({
      id: `https://openalex.org/W${index}`,
      display_name: `Artikel ${index + 1}`,
      publication_year: 2024,
      type: "journal-article",
      authorships: [{ author: { display_name: "Peneliti" } }],
      primary_location: { source: { display_name: "Jurnal Uji" } },
      open_access: { is_oa: true, url: `https://example.com/${index + 1}` },
      cited_by_count: 0,
    })),
  });
}

test("pencarian akademik manual mempertahankan 10 hasil sampai router", async () => {
  const academic = await import("../src/lib/search/academic");
  const seen: SearchPlanCategory[] = [];
  const provider: Provider = async (category) => {
    seen.push(category);
    return {
      status: "ok",
      sources: Array.from({ length: 12 }, (_, index) => source(index + 1)),
    };
  };
  const found = await academic.searchAcademicViaRouter(
    "transportasi umum",
    { minYear: 2020, language: "Indonesia", limit: 10 },
    provider
  );
  assert.equal(found.length, 10);
  assert.equal(found[9].title, "Artikel 10");
  assert.deepEqual(seen, [{ name: "academic", keywords: "transportasi umum" }]);
});

test("pencarian akademik default mengembalikan outcome dan batas auto-write 5", async () => {
  const { searchAcademic } = await import("../src/lib/search/academic");
  await withMockFetch(
    async () => openAlexResponse(8),
    async () => {
      const outcome = await searchAcademic("transportasi umum");
      assert.equal(outcome.status, "ok");
      assert.equal(outcome.sources.length, 5);
      assert.equal(outcome.sources[0].category, "academic");
    }
  );
});

test("academic membedakan empty valid dari kegagalan semua transport", async () => {
  const { searchAcademic } = await import("../src/lib/search/academic");
  await withMockFetch(
    async (input) =>
      String(input).includes("openalex")
        ? Response.json({ results: [] })
        : Response.json({ message: { items: [] } }),
    async () => {
      assert.deepEqual(await searchAcademic("topik tanpa hasil"), {
        status: "empty",
        sources: [],
      });
    }
  );
  await withMockFetch(
    async () => new Response("down", { status: 503 }),
    async () => {
      const outcome = await searchAcademic("transportasi umum");
      assert.equal(outcome.status, "error");
      assert.equal(outcome.sources.length, 0);
      assert.match(outcome.error ?? "", /OpenAlex HTTP 503/);
    }
  );
});

test("route academic manual membatasi limit 1 sampai 10", async () => {
  const route = await readFile(
    new URL("../src/app/api/references/search/route.ts", import.meta.url),
    "utf8"
  );
  assert.match(route, /clampInt\(body\?\.limit,\s*1,\s*10\)\s*\?\?\s*10/);
});
