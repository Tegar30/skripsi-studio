import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  isPdfBuffer,
  isZipBuffer,
  guessReferenceMetadata,
  extractReferenceDocument,
} from "../src/lib/reference-extractor";

describe("reference-extractor", () => {
  it("validates PDF and ZIP magic bytes", () => {
    assert.equal(isPdfBuffer(Buffer.from("%PDF-1.7\n...")), true);
    assert.equal(isPdfBuffer(Buffer.from("NOTPDF")), false);
    assert.equal(isPdfBuffer(Buffer.from("%PDF")), false);

    assert.equal(
      isZipBuffer(Buffer.from([0x50, 0x4b, 0x03, 0x04, 0x14])),
      true
    );
    assert.equal(isZipBuffer(Buffer.from([0x50, 0x4b, 0x00])), false);
    assert.equal(isZipBuffer(Buffer.from("hello")), false);
  });

  it("guesses regulation, journal, book, and fallback metadata", () => {
    const reg = guessReferenceMetadata(
      "Peraturan Pemerintah Nomor 12 Tahun 2023 tentang Pengelolaan Data\nBudi Santoso, Siti Aminah\n",
      "pp_12_2023.pdf"
    );
    assert.equal(reg.sourceType, "regulation");
    assert.equal(reg.year, 2023);
    assert.deepEqual(reg.authors, ["Budi Santoso", "Siti Aminah"]);

    const journal = guessReferenceMetadata(
      "Analisis Sentimen Mahasiswa Menggunakan IndoBERT\nAbstract\nDOI: https://doi.org/10.1234/abc\n2024",
      "paper.pdf"
    );
    assert.equal(journal.sourceType, "journal");
    assert.equal(
      journal.title,
      "Analisis Sentimen Mahasiswa Menggunakan IndoBERT"
    );
    assert.equal(journal.year, 2024);

    const book = guessReferenceMetadata(
      "Metodologi Penelitian Kualitatif Modern\nISBN 978-602-1234-56-7\nPenerbit Erlangga 2021",
      "buku.pdf"
    );
    assert.equal(book.sourceType, "book");
    assert.equal(book.year, 2021);

    const fallback = guessReferenceMetadata("Pendek", "skripsi_bab_1.pdf");
    assert.equal(fallback.title, "skripsi bab 1");
    assert.equal(fallback.sourceType, "web");
  });

  it("extracts valid PDF and rejects invalid or scanned PDFs", async () => {
    const pdfBuf = Buffer.from("%PDF-1.4\nbody");
    const okRes = await extractReferenceDocument(
      pdfBuf,
      { type: "application/pdf", name: "sample.pdf" },
      {
        parsePdf: async () => ({
          text: "Analisis Kualitas Layanan Akademik Berbasis Web\n2024",
          total: 3,
        }),
      }
    );
    assert.equal(okRes.ok, true);
    if (okRes.ok) {
      assert.equal(okRes.metadata.pages, 3);
      assert.equal(okRes.suggestedMetadata.year, 2024);
    }

    const badMagic = await extractReferenceDocument(Buffer.from("bad"), {
      type: "application/pdf",
      name: "bad.pdf",
    });
    assert.deepEqual(badMagic, {
      ok: false,
      status: 400,
      error: "Isi file tidak sesuai format PDF yang valid.",
    });

    const scanned = await extractReferenceDocument(
      pdfBuf,
      { type: "application/pdf", name: "scan.pdf" },
      { parsePdf: async () => ({ text: "   ", total: 2 }) }
    );
    assert.deepEqual(scanned, {
      ok: false,
      status: 400,
      error: "File PDF hasil scan tanpa teks. Mohon unggah PDF berteks.",
    });
  });

  it("extracts valid DOCX and rejects invalid, empty, or unsupported files", async () => {
    const zipBuf = Buffer.from([0x50, 0x4b, 0x03, 0x04, 0x00]);
    const okDocx = await extractReferenceDocument(
      zipBuf,
      {
        type: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
        name: "doc.docx",
      },
      {
        parseDocx: async () => ({
          value: "Implementasi Sistem Informasi Perpustakaan Digital\n2022",
          messages: [],
        }),
      }
    );
    assert.equal(okDocx.ok, true);
    if (okDocx.ok) {
      assert.equal(okDocx.suggestedMetadata.year, 2022);
    }

    const badDocx = await extractReferenceDocument(Buffer.from("notzip"), {
      type: "",
      name: "bad.docx",
    });
    assert.deepEqual(badDocx, {
      ok: false,
      status: 400,
      error: "Isi file tidak sesuai format DOCX yang valid.",
    });

    const emptyDocx = await extractReferenceDocument(
      zipBuf,
      { type: "", name: "empty.docx" },
      { parseDocx: async () => ({ value: "  \n ", messages: [] }) }
    );
    assert.deepEqual(emptyDocx, {
      ok: false,
      status: 400,
      error: "File DOCX tidak mengandung teks. Mohon unggah file yang valid.",
    });

    const unsupported = await extractReferenceDocument(Buffer.from("hi"), {
      type: "text/plain",
      name: "notes.txt",
    });
    assert.deepEqual(unsupported, {
      ok: false,
      status: 400,
      error:
        "Format file tidak didukung. Hanya PDF atau DOCX yang diperbolehkan.",
    });
  });
});
