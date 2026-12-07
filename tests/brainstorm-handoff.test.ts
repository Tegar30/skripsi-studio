import test from "node:test";
import assert from "node:assert/strict";
import {
  serializeBrainstormHandoff,
  deserializeBrainstormHandoff,
  seedBlueprintFromHandoff,
} from "../src/lib/brainstorm-handoff";

test("serialize and deserialize BrainstormHandoff round-trip cleanly", () => {
  const pkg = {
    title: "Pengaruh Literasi Digital terhadap Adopsi AI",
    description: "Mengkaji kesiapan UMKM dalam mengadopsi AI generatif.",
    topic: "Adopsi AI di UMKM",
    field: "Manajemen",
    location: "Kota Bandung",
    method: "Kuantitatif",
    sources: [
      {
        title: "Digital Literacy in SMEs",
        authors: ["Andi Pratama"],
        year: 2024,
        journal: "Jurnal Ekonomi",
        doi: "10.1234/je.2024.1",
      },
    ],
  };

  const raw = serializeBrainstormHandoff(pkg);
  const parsed = deserializeBrainstormHandoff(raw);
  assert.ok(parsed);
  assert.equal(parsed.title, pkg.title);
  assert.equal(parsed.location, "Kota Bandung");
  assert.equal(parsed.sources.length, 1);
  assert.equal(parsed.sources[0].year, 2024);
});

test("deserializeBrainstormHandoff falls back to query params and survives corrupt JSON", () => {
  const fromQuery = deserializeBrainstormHandoff(null, {
    title: "Judul dari URL",
    method: "Kualitatif",
  });
  assert.ok(fromQuery);
  assert.equal(fromQuery.title, "Judul dari URL");
  assert.equal(fromQuery.method, "Kualitatif");
  assert.deepEqual(fromQuery.sources, []);

  const fromCorrupt = deserializeBrainstormHandoff("{broken json", {
    title: "Fallback Aman",
    method: "R&D",
  });
  assert.ok(fromCorrupt);
  assert.equal(fromCorrupt.title, "Fallback Aman");

  assert.equal(deserializeBrainstormHandoff(null, {}), null);
});

test("seedBlueprintFromHandoff populates initial universal ResearchBlueprint fields", () => {
  const bp = seedBlueprintFromHandoff({
    title: "Pengaruh Literasi Digital",
    description: "Fokus pada kesenjangan adopsi teknologi.",
    topic: "Literasi Digital UMKM",
    field: "Manajemen",
    location: "Bandung",
    method: "Kuantitatif",
    sources: [],
  });
  assert.equal(bp.topik, "Literasi Digital UMKM");
  assert.equal(bp.latarBelakangSingkat, "Fokus pada kesenjangan adopsi teknologi.");
  assert.equal(bp.objekLokasi, "Bandung");
  assert.equal(bp.metodePenelitian, "Kuantitatif");
});
