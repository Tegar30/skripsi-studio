import { NextResponse, type NextRequest } from "next/server";
import { runAiGeneration } from "@/lib/ai-client";
import { getRouteAuth } from "@/lib/supabase";
import { cleanText } from "@/lib/server-validation";

export async function POST(request: NextRequest) {
  try {
    const { supabase, user } = await getRouteAuth(request);
    if (!user) {
      return NextResponse.json({ error: "Sesi login tidak ditemukan" }, { status: 401 });
    }

    const body = await request.json();
    const { title, chapterId, parentId, method, researchType } = body;

    if (!title || !chapterId || !parentId) {
      return NextResponse.json({ error: "title, chapterId, parentId wajib diisi" }, { status: 400 });
    }

    const result = await runAiGeneration({
      supabase,
      userId: user.id,
      systemInstruction: `Anda adalah penulis akademik. Berikan 3-7 judul sub-bab yang sesuai untuk konteks tersebut. Setiap judul harus singkat (3-8 kata) dan relevan. Format: satu per baris.`,
      prompt: `Berikan daftar sub-bab untuk topik "${cleanText(title, 300)}" dalam konteks skripsi ${cleanText(researchType || "kualitatif", 100)} dengan metode ${cleanText(method || "kualitatif", 100)}. Hanya kembalikan daftar judul, tanpa penjelasan tambahan.`,
    });

    const suggestions = result.text
      .split("\n")
      .map((t) => t.trim())
      .filter(Boolean)
      .slice(0, 7)
      .map((t) => ({
        id: crypto.randomUUID(),
        title: t,
        parent_id: parentId,
        level: 3,
        enabled: true,
        order: 0,
      }));

    return NextResponse.json({ suggestions });
  } catch (error) {
    console.error("Suggest subchapters error:", error);
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "Gagal menghasilkan saran" },
      { status: 502 }
    );
  }
}
