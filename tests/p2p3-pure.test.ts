import test from "node:test";
import assert from "node:assert/strict";
import {
  buildStructuredCitation,
  checkRateLimit,
  countOccurrences,
  findNextMatch,
  findPrevMatch,
  makeVersion,
  parseVersions,
  prependVersion,
} from "@/lib/p2p3-pure";

test("version history keeps newest first, dedupes identical snapshots, and caps length", () => {
  const v1 = makeVersion("A", "2026-12-10T01:00:00Z", "Manual");
  const v2 = makeVersion("B", "2026-12-10T02:00:00Z");
  assert.equal(prependVersion([], v1).length, 1);
  assert.deepEqual(
    prependVersion([v1], v2).map((v) => v.snapshot),
    ["B", "A"]
  );
  assert.deepEqual(prependVersion([v1], v1), [v1]);
  const many = Array.from({ length: 15 }, (_, i) =>
    makeVersion(`s${i}`, `2026-12-10T0${i % 10}:00:00Z`)
  );
  assert.equal(prependVersion(many, v2).length, 10);
});

test("parseVersions ignores corrupt JSON and invalid entries", () => {
  assert.deepEqual(parseVersions(null), []);
  assert.deepEqual(parseVersions("{oops"), []);
  assert.deepEqual(parseVersions(JSON.stringify({ not: "array" })), []);
  assert.equal(
    parseVersions(
      JSON.stringify([{ snapshot: "x", createdAt: "now" }, { bad: 1 }])
    ).length,
    1
  );
});

test("findNextMatch and findPrevMatch wrap around and report matches", () => {
  const text = "alpha beta alpha gamma";
  assert.deepEqual(findNextMatch(text, "alpha", 0), {
    from: 0,
    to: 5,
    wrapped: false,
  });
  assert.deepEqual(findNextMatch(text, "alpha", 6), {
    from: 11,
    to: 16,
    wrapped: false,
  });
  assert.equal(findNextMatch(text, "alpha", 17)?.wrapped, true);
  assert.equal(findNextMatch(text, "missing", 0), null);
  assert.equal(findPrevMatch(text, "alpha", 11)?.from, 0);
  assert.equal(findPrevMatch(text, "alpha", 0)?.wrapped, true);
  assert.equal(findPrevMatch(text, "", 0), null);
});

test("countOccurrences counts non-overlapping matches", () => {
  assert.equal(countOccurrences("aaa", "aa"), 1);
  assert.equal(countOccurrences("satu dua satu", "satu"), 2);
  assert.equal(countOccurrences("apa pun", ""), 0);
});

test("buildStructuredCitation formats APA, IEEE, MLA and page numbers", () => {
  const ref = { authors: ["Budi Santoso"], year: 2020, title: "Metode" };
  assert.equal(buildStructuredCitation(ref), "(Santoso, 2020)");
  assert.equal(
    buildStructuredCitation(ref, "APA 7th", "12"),
    "(Santoso, 2020, hlm. 12)"
  );
  assert.equal(buildStructuredCitation(ref, "IEEE"), "[Santoso, 2020]");
  assert.equal(buildStructuredCitation(ref, "MLA"), "(Santoso)");
  const two = { authors: ["Ani Wijaya", "Budi Santoso"], year: 2019 };
  assert.equal(buildStructuredCitation(two), "(Wijaya & Santoso, 2019)");
  const many = { authors: ["A Satu", "B Dua", "C Tiga"], year: 2018 };
  assert.equal(buildStructuredCitation(many), "(Satu et al., 2018)");
});

test("checkRateLimit opens a new window, blocks over limit, and recovers", () => {
  const now = 1_000_000;
  const first = checkRateLimit(null, now, 2, 60_000);
  assert.equal(first.allowed, true);
  assert.deepEqual(first.next, { windowStart: now, count: 1 });

  const second = checkRateLimit(first.next, now + 1, 2, 60_000);
  assert.equal(second.allowed, true);
  assert.equal(second.next.count, 2);

  const blocked = checkRateLimit(second.next, now + 2, 2, 60_000);
  assert.equal(blocked.allowed, false);
  assert.ok(blocked.retryAfterSeconds > 0);

  const recovered = checkRateLimit(blocked.next, now + 60_001, 2, 60_000);
  assert.equal(recovered.allowed, true);
  assert.equal(recovered.next.count, 1);
});
