import { NextResponse } from "next/server";
import * as mammoth from "mammoth";
import { PDFParse } from "pdf-parse";

export async function POST(request: Request) {
  try {
    const formData = await request.formData();
    const file = formData.get("file") as File | null;

    if (!file) {
      return NextResponse.json(
        { error: "File tidak ditemukan" },
        { status: 400 }
      );
    }

    const buffer = Buffer.from(await file.arrayBuffer());
    const fileType = file.type;
    const fileName = file.name;

    if (fileType === "application/pdf" || fileName.toLowerCase().endsWith(".pdf")) {
      const parser = new PDFParse({ data: new Uint8Array(buffer) });
      const textResult = await parser.getText();
      await parser.destroy();

      const extracted = textResult.text || "";
      const pageCount = textResult.total || 0;

      if (pageCount > 0 && !extracted.trim()) {
        return NextResponse.json(
          { error: "File PDF hasil scan tanpa teks. Mohon unggah PDF berteks." },
          { status: 400 }
        );
      }

      return NextResponse.json({
        extractedText: extracted,
        metadata: {
          pages: pageCount,
          fileName,
        },
      });
    }

    if (
      fileType ===
        "application/vnd.openxmlformats-officedocument.wordprocessingml.document" ||
      fileName.toLowerCase().endsWith(".docx")
    ) {
      const result = await mammoth.extractRawText({ buffer });

      if (!result.value.trim()) {
        return NextResponse.json(
          { error: "File DOCX tidak mengandung teks. Mohon unggah file yang valid." },
          { status: 400 }
        );
      }

      return NextResponse.json({
        extractedText: result.value,
        metadata: {
          fileName,
          messages: result.messages,
        },
      });
    }

    return NextResponse.json(
      { error: "Format file tidak didukung. Hanya PDF atau DOCX yang diperbolehkan." },
      { status: 400 }
    );
  } catch (error) {
    console.error("Extract API error:", error);
    return NextResponse.json(
      { error: "Gagal mengekstrak teks dari file" },
      { status: 502 }
    );
  }
}
