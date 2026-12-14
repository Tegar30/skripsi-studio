import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { compactRegulationKeywords } from "../src/lib/search/regulation";

describe("compactRegulationKeywords", () => {
  it("keeps short queries (<= 5 words) unchanged", () => {
    assert.equal(compactRegulationKeywords("UU PDP"), "UU PDP");
    assert.equal(
      compactRegulationKeywords("peraturan tata ruang"),
      "peraturan tata ruang"
    );
  });

  it("distills long thesis titles into 5 core keywords without filler words", () => {
    const compacted = compactRegulationKeywords(
      "Pengaruh Alih Fungsi Lahan Pertanian terhadap Struktur Ekonomi Wilayah di Kota Pekanbaru Umum"
    );
    assert.equal(compacted, "Alih Fungsi Lahan Pertanian Struktur");
  });
});
