import test from "node:test";
import assert from "node:assert/strict";
import { runSearchPlan, type Provider } from "../src/lib/search/router";
import type { NormalizedSource, SearchPlan } from "../src/lib/search/types";

function makeSource(
  category: NormalizedSource["category"],
  title: string,
  url: string
): NormalizedSource {
  return { category, title, url };
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

function plan(...names: NormalizedSource["category"][]): SearchPlan {
  return { categories: names.map((name) => ({ name, keywords: "test" })) };
}

test("router menjalankan maksimal 3 kategori dari plan", async () => {
  const called: string[] = [];
  const provider =
    (label: string): Provider =>
    async () => {
      called.push(label);
      return [makeSource("academic", label, `https://x/${label}`)];
    };

  await runSearchPlan(plan("academic", "news", "regulation", "bps", "bmkg"), {
    academic: provider("academic"),
    news: provider("news"),
    regulation: provider("regulation"),
    bps: provider("bps"),
    bmkg: provider("bmkg"),
  });

  assert.equal(called.length, 3);
  assert.deepEqual(called.sort(), ["academic", "news", "regulation"]);
});

test("provider lambat dipotong per-provider timeout, hasil lain tetap ada", async () => {
  const fast: Provider = async () => [
    makeSource("academic", "Cepat", "https://fast/1"),
  ];
  const slow: Provider = async () => {
    await sleep(500);
    return [makeSource("news", "Lambat", "https://slow/1")];
  };

  const start = Date.now();
  const result = await runSearchPlan(
    plan("academic", "news"),
    {
      academic: fast,
      news: slow,
    },
    { providerTimeoutMs: 100 }
  );
  const elapsed = Date.now() - start;

  assert.equal(result.sources.length, 1);
  assert.equal(result.sources[0].title, "Cepat");
  assert.deepEqual(result.timedOut, ["news"]);
  assert.ok(elapsed < 400, `elapsed ${elapsed}ms harus jauh di bawah 500ms`);
});

test("total budget 12 dtk dikonfigurasi dan mengembalikan hasil parsial", async () => {
  const fast: Provider = async () => [
    makeSource("academic", "Sudah Selesai", "https://fast/1"),
  ];
  const hang: Provider = async () => {
    await sleep(1000);
    return [makeSource("news", "Terlambat", "https://hang/1")];
  };

  const start = Date.now();
  const result = await runSearchPlan(
    plan("academic", "news"),
    { academic: fast, news: hang },
    { providerTimeoutMs: 2000, totalBudgetMs: 60 }
  );
  const elapsed = Date.now() - start;

  assert.equal(result.sources.length, 1);
  assert.equal(result.sources[0].title, "Sudah Selesai");
  assert.ok(elapsed < 400, `elapsed ${elapsed}ms harus dekat budget 60ms`);
});

test("satu provider gagal tidak menggagalkan yang lain", async () => {
  const ok: Provider = async () => [
    makeSource("academic", "OK", "https://ok/1"),
  ];
  const boom: Provider = async () => {
    throw new Error("provider mati");
  };

  const result = await runSearchPlan(plan("academic", "news"), {
    academic: ok,
    news: boom,
  });

  assert.equal(result.sources.length, 1);
  assert.equal(result.sources[0].title, "OK");
  assert.equal(result.errors.length, 1);
  assert.equal(result.errors[0].category, "news");
  assert.match(result.errors[0].message, /provider mati/);
});

test("provider tanpa registrasi dilewati tanpa error", async () => {
  const result = await runSearchPlan(plan("academic", "bmkg"), {
    academic: async () => [makeSource("academic", "A", "https://a/1")],
  });
  assert.equal(result.sources.length, 1);
  assert.deepEqual(result.errors, []);
});

test("provider yang resolve dengan nilai aneh tidak memutus router", async () => {
  const weird = (async () => "bukan array") as unknown as Provider;
  const result = await runSearchPlan(plan("academic"), { academic: weird });
  assert.deepEqual(result.sources, []);
});

test("router dedupe URL dan batasi per kategori (academic 5, lain 3)", async () => {
  const academic: Provider = async () =>
    Array.from({ length: 10 }, (_, i) =>
      makeSource("academic", `A${i}`, `https://a/${i >= 5 ? 0 : i}`)
    );
  const news: Provider = async () =>
    Array.from({ length: 10 }, (_, i) =>
      makeSource("news", `N${i}`, `https://n/${i}`)
    );

  const result = await runSearchPlan(plan("academic", "news"), {
    academic,
    news,
  });

  assert.equal(
    result.sources.filter((s) => s.category === "academic").length,
    5
  );
  assert.equal(result.sources.filter((s) => s.category === "news").length, 3);
});
