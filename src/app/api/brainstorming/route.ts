import { NextResponse, type NextRequest } from "next/server";
import { AI_MODEL, getAiClient } from "@/lib/ai-client";
import { getRouteAuth } from "@/lib/supabase";
import { cleanText } from "@/lib/server-validation";

export async function POST(request: NextRequest) {
  try {
    const { user } = await getRouteAuth(request);
    if (!user) {
      return NextResponse.json({ error: "Sesi login tidak ditemukan" }, { status: 401 });
    }

    const body = await request.json();
    const topic = cleanText(body?.topic, 4000);
    const field = cleanText(body?.field, 200);
    const location = cleanText(body?.location, 200);
    const language = cleanText(body?.language, 50) || "Indonesia";
    const workType = cleanText(body?.workType, 100) || "Skripsi";
    const method = cleanText(body?.method, 100);

    if (!topic || !field) {
      return NextResponse.json(
        { error: "Topik dan bidang ilmu wajib diisi" },
        { status: 400 }
      );
    }

    const prompt = `Buat 10 judul akademik untuk ${workType} dengan topik "${topic}", bidang "${field}", lokasi "${location || "-"}", bahasa "${language}", metode "${method || "-"}". Gunakan format daftar 1-10 tanpa pengantar.`;

    const response = await getAiClient().models.generateContent({
      model: AI_MODEL,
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