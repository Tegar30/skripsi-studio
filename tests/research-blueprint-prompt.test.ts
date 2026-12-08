import test from "node:test";
import assert from "node:assert/strict";
import { formatBlueprintContract } from "../src/lib/research-blueprint-prompt";

const quant = {
  topik: "Adopsi AI di UMKM",
  rumusanMasalah: [
    "Apakah literasi digital berpengaruh terhadap adopsi AI?",
    "Apakah dukungan pimpinan berpengaruh?",
  ],
  tujuanPenelitian: ["Menganalisis pengaruh literasi digital"],
  metodePenelitian: "Kuantitatif",
  objekLokasi: "UMKM Bandung",
  teknikAnalisis: "Regresi Linear Berganda",
  variabel: {
    independen: "Literasi Digital",
    dependen: "Adopsi AI",
    intervening: "",
  },
  hipotesis: ["H1: X berpengaruh positif terhadap Y"],
};

test("formatBlueprintContract returns empty string for null/empty blueprint", () => {
  assert.equal(formatBlueprintContract(null, { chapterNumber: 1 }), "");
  assert.equal(formatBlueprintContract(undefined, {}), "");
  assert.equal(formatBlueprintContract({}, { chapterNumber: 2 }), "");
});

test("quantitative contract lists numbered problems, variables, hypotheses and no qualitative labels", () => {
  const out = formatBlueprintContract(quant, {
    chapterNumber: 1,
    method: "Kuantitatif",
  });
  assert.match(out, /KONTRAK RESEARCH BLUEPRINT/);
  assert.match(out, /1\. Apakah literasi digital/);
  assert.match(out, /2\. Apakah dukungan pimpinan/);
  assert.match(out, /Literasi Digital/);
  assert.match(out, /Hipotesis/);
  assert.doesNotMatch(out, /Informan/);
});

test("qualitative and rnd contracts show their own adaptive fields", () => {
  const qual = formatBlueprintContract(
    {
      topik: "Budaya remote",
      metodePenelitian: "Kualitatif",
      fokusPenelitian: "Komunikasi asinkron",
      informan: "5 manajer",
      rumusanMasalah: ["Bagaimana adaptasi?"],
    },
    { chapterNumber: 3, method: "Kualitatif" }
  );
  assert.match(qual, /Fokus penelitian/);
  assert.match(qual, /Informan/);
  assert.doesNotMatch(qual, /Hipotesis/);

  const rnd = formatBlueprintContract(
    {
      topik: "Media AR",
      metodePenelitian: "R&D",
      produkTarget: "Modul AR",
      modelPengembangan: "ADDIE",
      rumusanMasalah: ["Bagaimana kelayakan?"],
    },
    { chapterNumber: 3, method: "R&D" }
  );
  assert.match(rnd, /Produk target/);
  assert.match(rnd, /ADDIE/);
});

test("chapter rules differ per chapter", () => {
  const b1 = formatBlueprintContract(quant, {
    chapterNumber: 1,
    method: "Kuantitatif",
  });
  const b2 = formatBlueprintContract(quant, {
    chapterNumber: 2,
    method: "Kuantitatif",
  });
  const b3 = formatBlueprintContract(quant, {
    chapterNumber: 3,
    method: "Kuantitatif",
  });
  const b4 = formatBlueprintContract(quant, {
    chapterNumber: 4,
    method: "Kuantitatif",
  });
  assert.match(b1, /ATURAN BAB I/);
  assert.match(b2, /ATURAN BAB II/);
  assert.match(b3, /ATURAN BAB III/);
  assert.match(b4, /ATURAN BAB HASIL & PEMBAHASAN/);
  assert.doesNotMatch(b1, /ATURAN BAB II/);
  assert.match(
    formatBlueprintContract(quant, { chapterNumber: 5, method: "Kuantitatif" }),
    /ATURAN BAB PENUTUP/
  );
  assert.match(
    formatBlueprintContract(quant, {
      chapterNumber: 5,
      totalChapters: 6,
      method: "Kuantitatif",
    }),
    /ATURAN BAB HASIL & PEMBAHASAN/
  );
  assert.match(
    formatBlueprintContract(quant, {
      chapterNumber: 6,
      totalChapters: 6,
      method: "Kuantitatif",
    }),
    /ATURAN BAB PENUTUP/
  );
});

test("revise and suggest actions add their own guard line", () => {
  const rev = formatBlueprintContract(quant, {
    chapterNumber: 2,
    action: "revise",
  });
  assert.match(rev, /Revisi tidak boleh mengubah/);
  const sug = formatBlueprintContract(quant, {
    chapterNumber: 2,
    action: "suggest",
  });
  assert.match(sug, /judul sub-bab/i);
});

test("legacy varX/varY blueprint still yields a contract and output is bounded", () => {
  const legacy = formatBlueprintContract(
    { varX: "Motivasi", varY: "Kinerja" },
    { chapterNumber: 2, method: "Kuantitatif" }
  );
  assert.match(legacy, /Motivasi/);
  assert.match(legacy, /Kinerja/);

  const huge = formatBlueprintContract(
    {
      topik: "T".repeat(10000),
      latarBelakangSingkat: "L".repeat(10000),
      rumusanMasalah: Array(50).fill("R".repeat(500)),
    },
    { chapterNumber: 1 }
  );
  assert.ok(huge.length <= 4500, `length ${huge.length}`);
});
