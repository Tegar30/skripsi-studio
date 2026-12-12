import test from "node:test";
import assert from "node:assert/strict";
import {
  corporateAuthorFor,
  sourceToReference,
} from "../src/lib/search/to-reference";
import type { NormalizedSource } from "../src/lib/search/types";

function src(overrides: Partial<NormalizedSource> = {}): NormalizedSource {
  return {
    category: "academic",
    title: "Judul Akademik",
    url: "https://example.com/a",
    year: 2024,
    sourceName: "Example Journal",
    snippet: "snippet",
    ...overrides,
  };
}

test("corporateAuthorFor bps → Badan Pusat Statistik", () => {
  assert.equal(
    corporateAuthorFor("bps", "bps.go.id", "https://bps.go.id/x"),
    "Badan Pusat Statistik"
  );
});

test("corporateAuthorFor bmkg → BMKG", () => {
  assert.equal(
    corporateAuthorFor("bmkg", "BMKG", "https://bmkg.go.id/x"),
    "BMKG"
  );
});

test("corporateAuthorFor regulation memakai nama instansi, default Republik Indonesia", () => {
  assert.equal(
    corporateAuthorFor(
      "regulation",
      "Peraturan BPK",
      "https://peraturan.bpk.go.id/x"
    ),
    "Peraturan BPK"
  );
  assert.equal(
    corporateAuthorFor(
      "regulation",
      undefined,
      "https://peraturan.bpk.go.id/x"
    ),
    "Republik Indonesia"
  );
});

test("corporateAuthorFor news memakai sourceName media", () => {
  assert.equal(
    corporateAuthorFor("news", "detik.com", "https://news.detik.com/x"),
    "detik.com"
  );
});

test("corporateAuthorFor news tanpa sourceName jatuh ke hostname, bukan Anonim", () => {
  const author = corporateAuthorFor(
    "news",
    undefined,
    "https://www.cnnindonesia.com/ekonomi/x"
  );
  assert.equal(author, "cnnindonesia.com");
  assert.notEqual(author, "Anonim");
});

test("sourceToReference tidak pernah menghasilkan penulis Anonim untuk sumber non-akademik", () => {
  const categories = ["bps", "bmkg", "regulation", "news"] as const;
  for (const category of categories) {
    const row = sourceToReference(
      src({ category, sourceName: undefined, url: "https://example.com/x" })
    );
    const authors = row.metadata.authors;
    assert.ok(Array.isArray(authors) && authors.length >= 1);
    assert.notEqual(authors[0], "Anonim");
  }
});

test("sourceToReference selalu mengisi file_url walau sumber tanpa URL", () => {
  const row = sourceToReference(
    src({ category: "regulation", url: undefined, title: "UU Pajak" })
  );
  assert.equal(typeof row.file_url, "string");
  assert.ok(row.file_url.length > 0);
});

test("sourceToReference memakai source_type valid", () => {
  const valid = ["journal", "book", "regulation", "web"];
  for (const category of [
    "academic",
    "news",
    "regulation",
    "bps",
    "bmkg",
  ] as const) {
    const row = sourceToReference(src({ category }));
    assert.ok(valid.includes(row.source_type));
  }
});

test("sourceToReference metadata memuat kategori dan sourceName", () => {
  const row = sourceToReference(
    src({ category: "news", sourceName: "Kompas" })
  );
  assert.equal(row.metadata.category, "news");
  assert.equal(row.metadata.sourceName, "Kompas");
});

test("sourceToReference menandai redirect news.google.com agar UI bisa memverifikasi", () => {
  const row = sourceToReference(
    src({
      category: "news",
      sourceName: "detik.com",
      url: "https://news.google.com/rss/articles/CBM...redirect",
    })
  );
  assert.equal(row.metadata.isGoogleNewsRedirect, true);
  assert.match(
    String(row.metadata.redirectNote),
    /verifikasi|news\.google\.com/i
  );
});

test("sourceToReference memakai extractedText terbatas sebelum snippet", () => {
  const withExcerpt = sourceToReference(
    src({
      category: "news",
      snippet: "Snippet pendek",
      extractedText: "Isi halaman penuh dari webfetch.",
    })
  );
  assert.equal(withExcerpt.extracted_text, "Isi halaman penuh dari webfetch.");

  const fallback = sourceToReference(
    src({ category: "news", snippet: "Snippet saja", extractedText: undefined })
  );
  assert.equal(fallback.extracted_text, "Snippet saja");
});

test("sourceToReference memotong extractedText hingga 2.500 karakter", () => {
  const row = sourceToReference(
    src({ category: "news", extractedText: "x".repeat(3_000) })
  );
  assert.equal(row.extracted_text?.length, 2_500);
});

test("sourceToReference tanpa DOI/penulis tetap baris valid", () => {
  const row = sourceToReference(
    src({
      category: "academic",
      doi: undefined,
      authors: undefined,
      journal: undefined,
      year: null,
    })
  );
  assert.equal(typeof row.file_url, "string");
  assert.ok(row.metadata.title.length > 0);
  assert.ok(Array.isArray(row.metadata.authors));
});
