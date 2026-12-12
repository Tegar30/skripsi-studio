import test from "node:test";
import assert from "node:assert/strict";
import {
  runSearchPlan,
  type Provider,
  type RouterOptions,
} from "../src/lib/search/router";
import type {
  NormalizedSource,
  SearchOutcome,
  SearchPlan,
  SearchPlanCategory,
} from "../src/lib/search/types";

function makeSource(
  category: NormalizedSource["category"],
  title: string,
  url: string,
  snippet?: string
): NormalizedSource {
  return { category, title, url, snippet };
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const tick = () => new Promise((r) => setImmediate(r));

function plan(...names: NormalizedSource["category"][]): SearchPlan {
  return { categories: names.map((name) => ({ name, keywords: "test" })) };
}

function ok(sources: NormalizedSource[]): SearchOutcome {
  return { status: "ok", sources };
}

function deferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (error: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

test("router memulai maksimal 3 kategori sekaligus sebelum ada yang selesai", async () => {
  const started: string[] = [];
  const gates = new Map<string, ReturnType<typeof deferred<void>>>();
  const provider =
    (label: string): Provider =>
    async (category) => {
      started.push(category.name);
      const gate = deferred<void>();
      gates.set(label, gate);
      await gate.promise;
      return ok([makeSource(category.name, label, `https://x/${label}`)]);
    };

  const run = runSearchPlan(
    plan("academic", "news", "regulation", "bps", "bmkg"),
    {
      academic: provider("academic"),
      news: provider("news"),
      regulation: provider("regulation"),
      bps: provider("bps"),
      bmkg: provider("bmkg"),
    }
  );

  await tick();
  assert.deepEqual(started.sort(), ["academic", "news", "regulation"]);

  for (const gate of gates.values()) gate.resolve();
  const result = await run;
  assert.equal(result.sources.length, 3);
  assert.equal(result.categories.length, 3);
  assert.equal(started.includes("bps"), false);
  assert.equal(started.includes("bmkg"), false);
});

test("router meneruskan kategori lengkap termasuk regionCode ke provider", async () => {
  const seen: SearchPlanCategory[] = [];
  const provider: Provider = async (category) => {
    seen.push(category);
    return ok([]);
  };
  await runSearchPlan(
    {
      categories: [
        { name: "bmkg", keywords: "prakiraan", regionCode: "31.71.01.1001" },
      ],
    },
    { bmkg: provider }
  );
  assert.deepEqual(seen, [
    { name: "bmkg", keywords: "prakiraan", regionCode: "31.71.01.1001" },
  ]);
});

test("setiap sinyal provider abort pada min(providerTimeout, sisa deadline)", async () => {
  const abortedAt: number[] = [];
  const start = Date.now();
  const provider: Provider = async (_category, context) =>
    new Promise<SearchOutcome>((_resolve, reject) => {
      context.signal.addEventListener("abort", () => {
        abortedAt.push(Date.now() - start);
        reject(new Error("dibatalkan"));
      });
    });

  const result = await runSearchPlan(
    plan("academic"),
    { academic: provider },
    {
      providerTimeoutMs: 40,
      totalBudgetMs: 5_000,
    }
  );
  assert.equal(result.categories[0].status, "error");
  assert.equal(abortedAt.length, 1);
  assert.ok(abortedAt[0] < 400, `abort pada ${abortedAt[0]}ms`);

  const deadlineAborted: number[] = [];
  const deadlineStart = Date.now();
  const deadline = deadlineStart + 30;
  const resultDeadline = await runSearchPlan(
    plan("academic"),
    {
      academic: async (_category, context) =>
        new Promise<SearchOutcome>((_resolve, reject) => {
          context.signal.addEventListener("abort", () => {
            deadlineAborted.push(Date.now() - deadlineStart);
            reject(new Error("dibatalkan"));
          });
        }),
    },
    { providerTimeoutMs: 5_000, deadline }
  );
  assert.equal(resultDeadline.categories[0].status, "error");
  assert.equal(deadlineAborted.length, 1);
  assert.ok(deadlineAborted[0] < 400, `abort pada ${deadlineAborted[0]}ms`);
});

test("Promise.allSettled mempertahankan kategori sukses saat ada yang gagal", async () => {
  const good: Provider = async () =>
    ok([makeSource("academic", "OK", "https://ok/1")]);
  const boom: Provider = async () => {
    throw new Error("provider mati");
  };
  const slow: Provider = async (_category, context) =>
    new Promise<SearchOutcome>((_resolve, reject) => {
      context.signal.addEventListener("abort", () =>
        reject(new Error("timeout"))
      );
    });

  const result = await runSearchPlan(
    plan("academic", "news", "regulation"),
    { academic: good, news: boom, regulation: slow },
    { providerTimeoutMs: 40 }
  );

  assert.deepEqual(
    result.categories.map((c) => [c.category, c.status]),
    [
      ["academic", "ok"],
      ["news", "error"],
      ["regulation", "error"],
    ]
  );
  assert.equal(result.sources.length, 1);
  assert.equal(result.sources[0].title, "OK");
});

test("status kategori dipertahankan termasuk empty dan rate_limited", async () => {
  const result = await runSearchPlan(plan("academic", "news", "regulation"), {
    academic: async () => ({ status: "empty", sources: [] }),
    news: async () => ({
      status: "rate_limited",
      sources: [],
      error: "429",
    }),
    regulation: async () =>
      ok([makeSource("regulation", "Peraturan", "https://r/1")]),
  });

  assert.deepEqual(
    result.categories.map((c) => c.status),
    ["empty", "rate_limited", "ok"]
  );
  assert.equal(result.sources.length, 1);
  assert.equal(result.sources[0].category, "regulation");
});

test("provider tanpa registrasi dilewati tanpa kategori error", async () => {
  const result = await runSearchPlan(plan("academic", "bmkg"), {
    academic: async () => ok([makeSource("academic", "A", "https://a/1")]),
  });
  assert.equal(result.sources.length, 1);
  assert.deepEqual(
    result.categories.map((c) => c.category),
    ["academic"]
  );
});

test("router dedupe URL dan batasi per kategori (academic 5, lain 3)", async () => {
  const academic: Provider = async () =>
    ok(
      Array.from({ length: 10 }, (_, i) =>
        makeSource("academic", `A${i}`, `https://a/${i >= 5 ? 0 : i}`)
      )
    );
  const news: Provider = async () =>
    ok(
      Array.from({ length: 10 }, (_, i) =>
        makeSource("news", `N${i}`, `https://n/${i}`)
      )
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

test("academicLimit manual 10 diteruskan ke router", async () => {
  const provider: Provider = async () =>
    ok(
      Array.from({ length: 12 }, (_, i) =>
        makeSource("academic", `A${i}`, `https://a/${i}`)
      )
    );
  const result = await runSearchPlan(
    plan("academic"),
    { academic: provider },
    { academicLimit: 10 }
  );
  assert.equal(result.sources.length, 10);
});

test("enrichment mengambil tepat 2 excerpt non-akademik secara paralel", async () => {
  const calls: string[] = [];
  const gate = deferred<void>();
  const enrich = async (url: string): Promise<string | null> => {
    calls.push(url);
    await gate.promise;
    return `Isi ${url}`;
  };
  const provider: Provider = async () =>
    ok([
      makeSource("academic", "Jurnal", "https://academic/1", "pendek"),
      makeSource("news", "Berita 1", "https://news/1", "pendek"),
      makeSource("regulation", "Aturan", "https://reg/1"),
      makeSource("bps", "Statistik", "https://bps/1", "pendek"),
    ]);

  const run = runSearchPlan(
    plan("academic"),
    { academic: provider },
    { fetchExcerpt: enrich }
  );
  await tick();
  assert.deepEqual(calls, ["https://news/1", "https://reg/1"]);
  gate.resolve();
  const result = await run;

  assert.equal(
    result.sources.find((s) => s.url === "https://news/1")?.extractedText,
    "Isi https://news/1"
  );
  assert.equal(
    result.sources.find((s) => s.url === "https://reg/1")?.extractedText,
    "Isi https://reg/1"
  );
  assert.equal(
    result.sources.find((s) => s.url === "https://academic/1")?.extractedText,
    undefined
  );
});

test("router melewati redirect Google News dan memprioritaskan URL langsung untuk webfetch", async () => {
  const calls: string[] = [];
  const provider: Provider = async () =>
    ok([
      makeSource(
        "news",
        "Redirect",
        "https://news.google.com/rss/articles/abc",
        "pendek"
      ),
      makeSource(
        "regulation",
        "Langsung",
        "https://peraturan.bpk.go.id/uu/1",
        "pendek"
      ),
      makeSource("bps", "Statistik", "https://bps.go.id/statistik/1", "pendek"),
      makeSource("bmkg", "Cuaca", "https://bmkg.go.id/cuaca/1", "pendek"),
    ]);
  const result = await runSearchPlan(
    plan("academic"),
    { academic: provider },
    {
      fetchExcerpt: async (url) => {
        calls.push(url);
        return `Isi ${url}`;
      },
    }
  );
  assert.deepEqual(calls, [
    "https://peraturan.bpk.go.id/uu/1",
    "https://bps.go.id/statistik/1",
  ]);
  assert.equal(
    result.sources.find(
      (s) => s.url === "https://news.google.com/rss/articles/abc"
    )?.extractedText,
    undefined
  );
});

test("sumber dengan snippet panjang atau akademik tidak di-fetch", async () => {
  const calls: string[] = [];
  const provider: Provider = async () =>
    ok([
      makeSource("news", "Panjang", "https://news/long", "x".repeat(200)),
      makeSource("academic", "Jurnal", "https://academic/2", "pendek"),
    ]);
  await runSearchPlan(
    plan("academic"),
    { academic: provider },
    {
      fetchExcerpt: async (url) => {
        calls.push(url);
        return "isi";
      },
    }
  );
  assert.deepEqual(calls, []);
});

test("budget habis berarti tidak ada enrichment", async () => {
  let calls = 0;
  const provider: Provider = async () =>
    ok([makeSource("news", "Berita", "https://news/1", "pendek")]);
  await runSearchPlan(
    plan("academic"),
    { academic: provider },
    {
      deadline: Date.now(),
      fetchExcerpt: async () => {
        calls += 1;
        return "isi";
      },
    }
  );
  assert.equal(calls, 0);
});

test("snippet dipertahankan saat enrichment null/gagal/timeout", async () => {
  const provider: Provider = async () =>
    ok([
      makeSource("news", "Satu", "https://news/1", "Snippet asli 1"),
      makeSource("news", "Dua", "https://news/2", "Snippet asli 2"),
    ]);
  const result = await runSearchPlan(
    plan("academic"),
    { academic: provider },
    {
      fetchExcerpt: async () => null,
    }
  );
  assert.equal(result.sources[0].snippet, "Snippet asli 1");
  assert.equal(result.sources[0].extractedText, undefined);
  assert.equal(result.sources[1].snippet, "Snippet asli 2");
});

test("timeout enrichment dibatasi 3 detik dan sisa deadline", async () => {
  const seen: number[] = [];
  const provider: Provider = async () =>
    ok([makeSource("news", "Berita", "https://news/1", "pendek")]);
  const options: RouterOptions = {
    deadline: Date.now() + 1_200,
    fetchExcerpt: async (_url, timeoutMs) => {
      seen.push(timeoutMs);
      return "isi";
    },
  };
  await runSearchPlan(plan("academic"), { academic: provider }, options);
  assert.equal(seen.length, 1);
  assert.ok(seen[0] > 0 && seen[0] <= 3_000, `timeout ${seen[0]}ms`);
});

void sleep;
