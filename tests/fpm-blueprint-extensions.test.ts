import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { normalizeResearchBlueprint } from "../src/lib/research-blueprint";
import { formatBlueprintContract } from "../src/lib/research-blueprint-prompt";
import type { SubChapter } from "../src/lib/types";

describe("FPM blueprint extensions", () => {
  it("normalizes batasanKlaim and ringkasanBab", () => {
    const bp = normalizeResearchBlueprint({
      topik: "Alih Fungsi Lahan",
      batasanKlaim: "Studi di Pekanbaru\n  \nTidak mengklaim kausalitas",
      ringkasanBab: {
        "1": "  Menjelaskan penyusutan lahan pertanian di Pekanbaru.  ",
        "2": "   ",
      },
    });
    assert.deepEqual(bp.batasanKlaim, [
      "Studi di Pekanbaru",
      "Tidak mengklaim kausalitas",
    ]);
    assert.deepEqual(bp.ringkasanBab, {
      "1": "Menjelaskan penyusutan lahan pertanian di Pekanbaru.",
    });
  });

  it("renders batasanKlaim and only prior chapters from ringkasanBab", () => {
    const contract = formatBlueprintContract(
      {
        topik: "Alih Fungsi Lahan",
        batasanKlaim: ["Fokus pada data sekunder 2020-2024"],
        ringkasanBab: {
          "1": "Menyoroti kesenjangan regulasi dan data BPS.",
          "2": "Mengulas teori struktur ekonomi wilayah.",
          "3": "Menjelaskan metode kuantitatif deskriptif.",
          "4": "Menyajikan hasil olah data PDRB.",
        },
      },
      { chapterNumber: 3 }
    );

    assert.match(contract, /Batasan klaim/);
    assert.match(contract, /Fokus pada data sekunder 2020-2024/);
    assert.match(contract, /Benang merah bab sebelumnya:/);
    assert.match(contract, /- Bab 1: Menyoroti kesenjangan regulasi/);
    assert.match(contract, /- Bab 2: Mengulas teori struktur ekonomi/);
    assert.doesNotMatch(contract, /- Bab 3:/);
    assert.doesNotMatch(contract, /- Bab 4:/);
  });

  it("supports SubChapterStatus values on SubChapter", () => {
    const sub: SubChapter = {
      id: "1.1",
      title: "Latar Belakang",
      status: "disetujui",
    };
    assert.equal(sub.status, "disetujui");
  });
});
