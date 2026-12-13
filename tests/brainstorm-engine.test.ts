import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  parseBrainstormJsonArray,
  generateBrainstormTitles,
  combineBrainstormTitles,
} from "../src/lib/academic/brainstorm-engine";
import type { SourceSearchResult } from "../src/lib/academic/source-search";

function makeSource(i: number): SourceSearchResult {
  return {
    title: `Studi Akademik ${i}`,
    authors: [`Penulis ${i}`],
    year: 2022 + (i % 3),
    journal: "Jurnal Ilmu Komputer",
    doi: `10.1234/s${i}`,
    url: `https://example.com/${i}`,
    sourceType: "journal",
    snippet: `Ringkasan studi ${i}`,
    verified: true,
  };
}

describe("brainstorm-engine", () => {
  it("parses markdown-fenced JSON arrays and deduplicates sourceIds", () => {
    const raw =
      '```json\n[{"title":"Judul A","description":"Desc","method":"Kualitatif","sourceIds":["S1","S1","S2"]},{"title":""}]\n```';
    const parsed = parseBrainstormJsonArray(raw);
    assert.equal(parsed.length, 1);
    assert.deepEqual(parsed[0].sourceIds, ["S1", "S2"]);

    assert.deepEqual(parseBrainstormJsonArray("not json"), []);
  });

  it("generates brainstorm titles with broadening fallback when < 6 sources", async () => {
    const queries: string[] = [];
    const res = await generateBrainstormTitles(
      {
        topic: "AI Pendidikan",
        field: "Informatika",
        location: "Bandung",
        language: "Indonesia",
        workType: "Skripsi",
        method: "auto",
      },
      {
        searchSources: async (q) => {
          queries.push(q);
          return queries.length === 1
            ? [makeSource(1), makeSource(2)]
            : [makeSource(2), makeSource(3), makeSource(4), makeSource(5)];
        },
        runAi: async () => ({
          text: JSON.stringify([
            {
              title: "Implementasi AI di Bandung",
              description: "Deskripsi penelitian.",
              method: "Kuantitatif",
              sourceIds: ["S1", "S2", "S3"],
            },
          ]),
          activeProvider: "gemini",
          usedModel: "gemini-2.5-flash",
        }),
      }
    );

    assert.equal(queries.length, 2);
    assert.equal(res.ok, true);
    if (res.ok) {
      assert.equal(res.recommendations.length, 1);
      assert.equal(res.recommendations[0].isCombined, false);
      assert.equal(res.recommendations[0].sources.length, 3);
    }
  });

  it("returns 404 when no real sources are found and 502 on invalid LLM JSON", async () => {
    const emptyRes = await generateBrainstormTitles(
      {
        topic: "Topik Langka",
        field: "Filsafat",
        location: "",
        language: "Indonesia",
        workType: "Skripsi",
        method: "Kualitatif",
      },
      {
        searchSources: async () => [],
        runAi: async () => ({ text: "[]" }),
      }
    );
    assert.equal(emptyRes.ok, false);
    if (!emptyRes.ok) assert.equal(emptyRes.status, 404);

    const badJson = await generateBrainstormTitles(
      {
        topic: "Topik",
        field: "Informatika",
        location: "",
        language: "Indonesia",
        workType: "Skripsi",
        method: "Kualitatif",
      },
      {
        searchSources: async () => [
          makeSource(1),
          makeSource(2),
          makeSource(3),
        ],
        runAi: async () => ({ text: "bukan json" }),
      }
    );
    assert.equal(badJson.ok, false);
    if (!badJson.ok) assert.equal(badJson.status, 502);
  });

  it("combines selected titles even if fresh source search throws", async () => {
    const selected = [
      {
        title: "Judul Satu",
        description: "Desc 1",
        method: "Kuantitatif",
        sources: [{ ...makeSource(1), year: 2023 }],
      },
      {
        title: "Judul Dua",
        description: "Desc 2",
        method: "Kualitatif",
        sources: [{ ...makeSource(2), year: 2024 }],
      },
    ];

    const res = await combineBrainstormTitles(
      {
        selected,
        count: 2,
        focusNote: "Fokus UMKM",
        field: "Manajemen",
        location: "Jakarta",
        language: "Indonesia",
        workType: "Skripsi",
        method: "auto",
        selectedItems: selected,
      },
      {
        searchSources: async () => {
          throw new Error("network down");
        },
        runAi: async () => ({
          text: JSON.stringify([
            {
              title: "Judul Gabungan UMKM",
              description: "Menggabungkan dua pendekatan.",
              method: "Mixed Methods",
              sourceIds: ["S1", "S2"],
            },
          ]),
        }),
      }
    );

    assert.equal(res.ok, true);
    if (res.ok) {
      assert.equal(res.recommendations.length, 1);
      assert.equal(res.recommendations[0].isCombined, true);
      assert.equal(res.recommendations[0].sources.length, 2);
    }
  });
});
