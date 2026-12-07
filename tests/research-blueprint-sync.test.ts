import test from "node:test";
import assert from "node:assert/strict";
import {
  computeBlueprintDiff,
  applyApprovedBlueprintSync,
} from "../src/lib/research-blueprint-sync";
import { normalizeResearchBlueprint } from "../src/lib/research-blueprint";

test("computeBlueprintDiff detects only non-empty changed fields", () => {
  const current = normalizeResearchBlueprint(
    {
      topik: "Adopsi AI di UMKM",
      rumusanMasalah: ["Bagaimana pengaruh X terhadap Y?"],
      metodePenelitian: "Kuantitatif",
      teknikAnalisis: "Regresi Linear",
      variabel: { independen: "Literasi Digital", dependen: "Adopsi AI", intervening: "" },
    },
    "Kuantitatif"
  );

  const proposed = {
    topik: "Adopsi AI di UMKM",
    rumusanMasalah: [
      "Bagaimana pengaruh literasi digital terhadap adopsi AI?",
      "Apakah dukungan pimpinan memediasi pengaruh tersebut?",
    ],
    ringkasanTemuan: ["Literasi digital berpengaruh positif signifikan (p < 0.01)."],
    teknikAnalisis: "",
  };

  const diffs = computeBlueprintDiff(current, proposed, "Kuantitatif");
  const keys = diffs.map((d) => d.key);
  assert.ok(keys.includes("rumusanMasalah"));
  assert.ok(keys.includes("ringkasanTemuan"));
  assert.ok(!keys.includes("topik"));
  assert.ok(!keys.includes("teknikAnalisis"));
});

test("applyApprovedBlueprintSync updates only approved keys and preserves others", () => {
  const current = normalizeResearchBlueprint(
    {
      topik: "Adopsi AI di UMKM",
      rumusanMasalah: ["Rumusan lama?"],
      tujuanPenelitian: ["Tujuan lama"],
      metodePenelitian: "Kuantitatif",
      teknikAnalisis: "Regresi Linear",
    },
    "Kuantitatif"
  );

  const proposed = {
    rumusanMasalah: ["Rumusan baru?"],
    tujuanPenelitian: ["Tujuan baru"],
    ringkasanTemuan: ["Temuan baru Bab 4"],
  };

  const merged = applyApprovedBlueprintSync(
    current,
    proposed,
    ["ringkasanTemuan"],
    "Kuantitatif"
  );

  assert.deepEqual(merged.rumusanMasalah, ["Rumusan lama?"]);
  assert.deepEqual(merged.tujuanPenelitian, ["Tujuan lama"]);
  assert.deepEqual(merged.ringkasanTemuan, ["Temuan baru Bab 4"]);
  assert.equal(merged.teknikAnalisis, "Regresi Linear");
});
