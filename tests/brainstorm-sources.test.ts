import test from "node:test";
import assert from "node:assert/strict";
import {
  pickTopSources,
  assignSources,
  ensureReferenced,
  resolveBrainstormResult,
} from "../src/lib/academic/brainstorm-sources";

function makeSource(
  overrides: Partial<{
    title: string;
    doi: string;
    authors: string[];
    year: number;
  }> = {}
) {
  return {
    title: overrides.title || `Source ${Math.random()}`,
    doi: overrides.doi,
    authors: overrides.authors || ["Author"],
    year: overrides.year ?? 2023,
    journal: "Test Journal",
    sourceType: "journal",
    snippet: "snippet",
  };
}

function makeRec(
  overrides: Partial<{
    title: string;
    sourceIds: string[];
  }> = {}
) {
  return {
    title: overrides.title || `Rec ${Math.random()}`,
    description: "desc",
    method: "Kualitatif",
    sourceIds: overrides.sourceIds || [],
  };
}

test("pickTopSources dedupes by DOI and title, respects limit", () => {
  const pool = [
    makeSource({ title: "A", doi: "10.1/aaa" }),
    makeSource({ title: "B", doi: "10.1/bbb" }),
    makeSource({ title: "A", doi: "10.1/aaa" }), // duplikat DOI
    makeSource({ title: "A", doi: "10.1/ccc" }), // duplikat judul
  ];
  const res = pickTopSources(pool, 2);
  assert.equal(res.length, 2);
  const titles = res.map((s) => s.title).sort();
  assert.deepEqual(titles, ["A", "B"]);
});

test("pickTopSources returns empty when pool empty", () => {
  assert.deepEqual(pickTopSources([], 5), []);
});

test("assignSources maps sourceIds to pool entries, dedupes", () => {
  const pool = [
    makeSource({ title: "S1", doi: "10.1/1" }),
    makeSource({ title: "S2", doi: "10.1/2" }),
    makeSource({ title: "S3", doi: "10.1/3" }),
  ];
  const rec = makeRec({ sourceIds: ["S1", "S2", "S1", "S3"] });
  const sources = assignSources(rec, pool, 5);
  assert.equal(sources.length, 3);
  const titles = sources.map((s) => s.title).sort();
  assert.deepEqual(titles, ["S1", "S2", "S3"]);
});

test("assignSources ignores invalid sourceIds (out of range, malformed)", () => {
  const pool = [makeSource({ title: "S1" }), makeSource({ title: "S2" })];
  const rec = makeRec({ sourceIds: ["S0", "S5", "X1", "S1"] });
  const sources = assignSources(rec, pool, 5);
  assert.equal(sources.length, 1);
  assert.equal(sources[0].title, "S1");
});

test("assignSources fills from pickTopSources when sourceIds empty or invalid", () => {
  const pool = [
    makeSource({ title: "Fill1", doi: "10.1/f1" }),
    makeSource({ title: "Fill2", doi: "10.1/f2" }),
  ];
  const rec = makeRec({ sourceIds: [] });
  const sources = assignSources(rec, pool, 2);
  assert.equal(sources.length, 2);
});

test("assignSources caps perTitle limit", () => {
  const pool = Array.from({ length: 10 }, (_, i) =>
    makeSource({ title: `S${i + 1}`, doi: `10.1/${i + 1}` })
  );
  const rec = makeRec({ sourceIds: ["S1", "S2", "S3", "S4", "S5", "S6"] });
  const sources = assignSources(rec, pool, 3);
  assert.equal(sources.length, 3);
});

test("ensureReferenced keeps only recs with >=1 source, caps maxTitles", () => {
  const pool = [
    makeSource({ title: "P1", doi: "10.1/p1" }),
    makeSource({ title: "P2", doi: "10.1/p2" }),
  ];
  const recs = [
    makeRec({ title: "R1", sourceIds: ["S1"] }),
    makeRec({ title: "R2", sourceIds: [] }), // akan diisi dari pool
    makeRec({ title: "R3", sourceIds: ["S99"] }), // invalid -> diisi dari pool
    makeRec({ title: "R4", sourceIds: [] }), // diisi dari pool
    makeRec({ title: "R5", sourceIds: ["S1"] }),
    makeRec({ title: "R6", sourceIds: [] }), // diisi dari pool
  ];
  const { kept, dropped } = ensureReferenced(recs, pool, 5, 2);
  assert.ok(kept.length <= 5);
  assert.ok(dropped.length >= 1);
  for (const k of kept) {
    assert.ok(k.sources && k.sources.length >= 1);
  }
});

test("ensureReferenced returns empty kept when pool empty and no sourceIds", () => {
  const { kept, dropped } = ensureReferenced(
    [makeRec({ sourceIds: [] })],
    [],
    5,
    2
  );
  assert.equal(kept.length, 0);
  assert.equal(dropped.length, 1);
});

test("resolveBrainstormResult membatasi 5 judul dan melaporkan sumber", () => {
  const pool = Array.from({ length: 12 }, (_, i) =>
    makeSource({ title: `P${i + 1}`, doi: `10.1/p${i + 1}` })
  );
  const recs = Array.from({ length: 10 }, (_, i) =>
    makeRec({ title: `R${i + 1}`, sourceIds: ["S1", "S2"] })
  );
  const result = resolveBrainstormResult({ recs, pool, maxTitles: 5 });
  assert.equal(result.error, undefined);
  assert.equal(result.recommendations.length, 5);
  for (const rec of result.recommendations) {
    assert.ok(rec.sources.length >= 1);
    assert.equal(rec.sources[0].title, "P1");
  }
});

test("resolveBrainstormResult mengisi sumber dari pool saat AI tidak menyebut sourceIds", () => {
  const pool = [
    makeSource({ title: "Pool A", doi: "10.1/a" }),
    makeSource({ title: "Pool B", doi: "10.1/b" }),
  ];
  const recs = [makeRec({ title: "R1", sourceIds: [] })];
  const result = resolveBrainstormResult({ recs, pool, maxTitles: 5 });
  assert.equal(result.error, undefined);
  assert.equal(result.recommendations.length, 1);
  assert.equal(result.recommendations[0].sources.length, 2);
});

test("resolveBrainstormResult error jelas saat pool sumber kosong", () => {
  const result = resolveBrainstormResult({
    recs: [makeRec({ title: "R1" })],
    pool: [],
    maxTitles: 5,
  });
  assert.equal(result.recommendations.length, 0);
  assert.match(String(result.error), /referensi|sumber/i);
});

test("resolveBrainstormResult error saat semua judul tanpa sumber", () => {
  const result = resolveBrainstormResult({
    recs: [],
    pool: [makeSource({ title: "Ada" })],
    maxTitles: 5,
  });
  assert.equal(result.recommendations.length, 0);
  assert.match(String(result.error), /judul/i);
});

test("resolveBrainstormResult batasi sumber per judul", () => {
  const pool = Array.from({ length: 10 }, (_, i) =>
    makeSource({ title: `P${i + 1}`, doi: `10.1/p${i + 1}` })
  );
  const recs = [
    makeRec({
      title: "R1",
      sourceIds: ["S1", "S2", "S3", "S4", "S5", "S6", "S7"],
    }),
  ];
  const result = resolveBrainstormResult({
    recs,
    pool,
    maxTitles: 5,
    perTitle: 5,
  });
  assert.equal(result.recommendations[0].sources.length, 5);
});
