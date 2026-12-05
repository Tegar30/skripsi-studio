import { NextResponse } from "next/server";
import { GoogleGenAI } from "@google/genai";

const GEMINI_API_KEY = process.env.GEMINI_API_KEY!;
const ai = new GoogleGenAI({ apiKey: GEMINI_API_KEY });

export async function POST(request: Request) {
  try {
    const { chapterTitle, subchapterTitle, prompt, guideline } = await request.json();

    if (!chapterTitle || !subchapterTitle || !prompt) {
      return NextResponse.json(
        { error: "Semua kolom wajib diisi" },
        { status: 400 }
      );
    }

    const systemInstruction = `Tulis teks akademik berbahasa Indonesia baku untuk skripsi.
Subjek: ${chapterTitle} - ${subchapterTitle}
Instruksi Penulis: ${prompt}
Pedoman Penulisan: ${JSON.stringify(guideline || {})}
Hindari tanda pisah panjang (em dash —). Gunakan bahasa alami tanpa klise berlebihan.`;

    const response = await ai.models.generateContent({
      model: "gemini-3.5-flash-lite",
      contents: systemInstruction,
    });

    return NextResponse.json({ text: response.text });
  } catch (error) {
    console.error("AI Generate API error:", error);
    return NextResponse.json(
      { error: "Layanan AI gagal merespons. Silakan coba lagi." },
      { status: 502 }
    );
  }
}