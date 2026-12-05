import { NextResponse } from "next/server";
import { GoogleGenAI } from "@google/genai";

const GEMINI_API_KEY = process.env.GEMINI_API_KEY!;
const ai = new GoogleGenAI({ apiKey: GEMINI_API_KEY });

export async function POST(request: Request) {
  try {
    const { topic, language, field, location } = await request.json();

    if (!topic || !field) {
      return NextResponse.json(
        { error: "Topik dan bidang ilmu wajib diisi" },
        { status: 400 }
      );
    }

    const prompt = `Buat 10 judul akademik untuk skripsi dengan topik "${topic}", bidang "${field}", lokasi "${location || "-"}", bahasa "${language || "Indonesia"}". Gunakan format daftar 1-10 tanpa pengantar.`;

    const response = await ai.models.generateContent({
      model: "gemini-3.5-flash-lite",
      contents: prompt,
    });

    const text = response.text || "";
    const titles = text
      .split("\n")
      .map((line) => line.replace(/^\d+[\.\)]\s*/, "").trim())
      .filter((line) => line.length > 0);

    return NextResponse.json({ titles });
  } catch (error) {
    console.error("Brainstorming API error:", error);
    return NextResponse.json(
      { error: "Gagal mengakses API Gemini" },
      { status: 502 }
    );
  }
}