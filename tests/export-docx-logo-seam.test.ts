import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { Packer } from "docx";
import { buildDocxDocument } from "../src/lib/exportDocx";
import type { Project } from "../src/lib/types";

describe("exportDocx logo seam", () => {
  it("invokes injected fetchLogo seam without calling global fetch", async () => {
    let calledWith: string | null | undefined;
    // Minimal 1x1 PNG bytes
    const pngBytes = new Uint8Array([
      0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a,
    ]).buffer;

    const project = {
      id: "proj-1",
      title: "Analisis Sistem Akademik",
      author_name: "Budi Santoso",
      nim: "12345678",
      university: "Universitas Contoh",
      faculty: "Teknik",
      department: "Informatika",
      year: 2026,
      logo_url: "https://example.com/logo.png",
      chapters: [],
    } as unknown as Project;

    const doc = await buildDocxDocument(project, [], null, [], {
      fetchLogo: async (url) => {
        calledWith = url;
        return { data: pngBytes, type: "png" };
      },
    });

    assert.equal(calledWith, "https://example.com/logo.png");
    const buffer = await Packer.toBuffer(doc);
    assert.ok(buffer.length > 0);
  });
});
