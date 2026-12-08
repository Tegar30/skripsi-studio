import test from "node:test";
import assert from "node:assert/strict";
import {
  normalizeResearchBlueprint,
  getBlueprintMethodGroup,
  evaluateBlueprintStatus,
  isBlueprintEmpty,
} from "../src/lib/research-blueprint";

test("getBlueprintMethodGroup maps research methods to adaptive groups", () => {
  assert.equal(getBlueprintMethodGroup("Kuantitatif"), "quantitative");
  assert.equal(getBlueprintMethodGroup("Eksperimen"), "quantitative");
  assert.equal(getBlueprintMethodGroup("Mixed Method"), "mixed");
  assert.equal(getBlueprintMethodGroup("Kualitatif"), "qualitative");
  assert.equal(getBlueprintMethodGroup("R&D"), "rnd");
  assert.equal(getBlueprintMethodGroup("rd"), "rnd");
  assert.equal(getBlueprintMethodGroup("rnd"), "rnd");
  assert.equal(getBlueprintMethodGroup("Research and Development"), "rnd");
  assert.equal(getBlueprintMethodGroup("Studi Pustaka"), "literature");
  assert.equal(getBlueprintMethodGroup(""), "literature");
});

test("normalizeResearchBlueprint handles null, partial, and legacy varX/varY inputs", () => {
  const empty = normalizeResearchBlueprint(null, "Kuantitatif");
  assert.equal(empty.topik, "");
  assert.equal(empty.metodePenelitian, "Kuantitatif");
  assert.deepEqual(empty.rumusanMasalah, []);
  assert.deepEqual(empty.tujuanPenelitian, []);
  assert.deepEqual(empty.kerangkaTeori, []);
  assert.deepEqual(empty.hipotesis, []);
  assert.deepEqual(empty.ringkasanTemuan, []);
  assert.equal(isBlueprintEmpty(empty), true);

  const legacy = normalizeResearchBlueprint(
    {
      varX: "  Motivasi Belajar  ",
      varY: "Prestasi Akademik",
      rumusanMasalah: [" Bagaimana pengaruh X? ", "", "   "],
    },
    "Kuantitatif"
  );
  assert.equal(legacy.variabel.independen, "Motivasi Belajar");
  assert.equal(legacy.variabel.dependen, "Prestasi Akademik");
  assert.deepEqual(legacy.rumusanMasalah, ["Bagaimana pengaruh X?"]);
  assert.equal(isBlueprintEmpty(legacy), false);
});

test("evaluateBlueprintStatus distinguishes lengkap vs belum_diisi per method", () => {
  const nullStatus = evaluateBlueprintStatus(null, "Kuantitatif");
  assert.equal(nullStatus.status, "belum_diisi");
  assert.ok(nullStatus.missingFields.length > 0);

  const quantIncomplete = normalizeResearchBlueprint(
    {
      topik: "Adopsi AI di UMKM",
      rumusanMasalah: [
        "Bagaimana pengaruh literasi digital terhadap adopsi AI?",
      ],
      tujuanPenelitian: [
        "Menganalisis pengaruh literasi digital terhadap adopsi AI",
      ],
      metodePenelitian: "Kuantitatif",
      teknikAnalisis: "Regresi Linear Berganda",
    },
    "Kuantitatif"
  );
  const quantMissingVars = evaluateBlueprintStatus(
    quantIncomplete,
    "Kuantitatif"
  );
  assert.equal(quantMissingVars.status, "belum_diisi");
  assert.ok(quantMissingVars.missingFields.includes("variabel.independen"));
  assert.ok(quantMissingVars.missingFields.includes("variabel.dependen"));

  const quantComplete = normalizeResearchBlueprint(
    {
      ...quantIncomplete,
      variabel: {
        independen: "Literasi Digital",
        dependen: "Adopsi AI",
        intervening: "",
      },
    },
    "Kuantitatif"
  );
  const quantOk = evaluateBlueprintStatus(quantComplete, "Kuantitatif");
  assert.equal(quantOk.status, "lengkap");
  assert.deepEqual(quantOk.missingFields, []);

  const qualComplete = normalizeResearchBlueprint(
    {
      topik: "Budaya Kerja Remote",
      rumusanMasalah: ["Bagaimana adaptasi tim?"],
      tujuanPenelitian: ["Mendeskripsikan adaptasi tim"],
      metodePenelitian: "Kualitatif",
      teknikAnalisis: "Analisis Tematik",
      fokusPenelitian: "Dinamika komunikasi asinkron",
    },
    "Kualitatif"
  );
  assert.equal(
    evaluateBlueprintStatus(qualComplete, "Kualitatif").status,
    "lengkap"
  );

  const rndIncomplete = normalizeResearchBlueprint(
    {
      topik: "Media Pembelajaran AR",
      rumusanMasalah: ["Bagaimana kelayakan media AR?"],
      tujuanPenelitian: ["Mengembangkan media AR yang layak"],
      metodePenelitian: "R&D",
      teknikAnalisis: "Analisis Kelayakan Ahli",
    },
    "R&D"
  );
  assert.equal(
    evaluateBlueprintStatus(rndIncomplete, "R&D").status,
    "belum_diisi"
  );
});
