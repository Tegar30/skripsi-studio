import test from "node:test";
import assert from "node:assert/strict";
import { searchRegulation } from "../src/lib/search/regulation";

const EMPTY = '<div id="links"></div>';
const ONE = `<div id="links"><a class="result__a" href="https://peraturan.bpk.go.id/uu/1">UU Satu</a><div class="result__snippet">Isi</div></div>`;

async function withMockFetch(
  responses: Response[],
  run: (urls: URL[]) => Promise<void>
) {
  const originalFetch = globalThis.fetch;
  const previousBase = process.env.SEARXNG_BASE_URL;
  delete process.env.SEARXNG_BASE_URL;
  const urls: URL[] = [];
  globalThis.fetch = async (input) => {
    urls.push(new URL(String(input)));
    return responses[urls.length - 1] ?? new Response(EMPTY);
  };
  try {
    await run(urls);
  } finally {
    globalThis.fetch = originalFetch;
    if (previousBase === undefined) delete process.env.SEARXNG_BASE_URL;
    else process.env.SEARXNG_BASE_URL = previousBase;
  }
}

test("regulation memakai tiga site filter dan retry empty hanya ke BPK", async () => {
  await withMockFetch(
    [new Response(EMPTY), new Response(ONE)],
    async (urls) => {
      const outcome = await searchRegulation("pajak daerah", { limit: 1 });
      assert.equal(outcome.status, "ok");
      assert.equal(urls.length, 2);
      const primary = urls[0].searchParams.get("q") ?? "";
      assert.match(primary, /site:peraturan\.bpk\.go\.id/);
      assert.match(primary, /site:jdih\.bpk\.go\.id/);
      assert.match(primary, /site:jdihn\.go\.id/);
      assert.equal(
        urls[1].searchParams.get("q"),
        "pajak daerah site:peraturan.bpk.go.id"
      );
    }
  );
});

test("regulation tidak retry bila hasil non-empty atau transport error", async () => {
  await withMockFetch([new Response(ONE)], async (urls) => {
    assert.equal((await searchRegulation("pajak")).status, "ok");
    assert.equal(urls.length, 1);
  });
  await withMockFetch(
    [
      new Response("down", { status: 503 }),
      new Response("down", { status: 503 }),
    ],
    async (urls) => {
      assert.equal((await searchRegulation("pajak")).status, "error");
      assert.equal(urls.length, 2);
    }
  );
});

test("regulation meneruskan abort ke pencarian web", async () => {
  const originalFetch = globalThis.fetch;
  const previousBase = process.env.SEARXNG_BASE_URL;
  delete process.env.SEARXNG_BASE_URL;
  const controller = new AbortController();
  globalThis.fetch = async (_input, init) => {
    controller.abort();
    assert.equal(init?.signal?.aborted, true);
    return new Response(ONE);
  };
  try {
    await searchRegulation("pajak", {
      signal: controller.signal,
      timeoutMs: 50,
    });
  } finally {
    globalThis.fetch = originalFetch;
    if (previousBase === undefined) delete process.env.SEARXNG_BASE_URL;
    else process.env.SEARXNG_BASE_URL = previousBase;
  }
});
