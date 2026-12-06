import { NextResponse, type NextRequest } from "next/server";
import { runAiGeneration } from "@/lib/ai-client";
import { getRouteAuth } from "@/lib/supabase";
import { cleanText } from "@/lib/server-validation";
import { searchOpenAlex, shouldUseOpenAlexOnly } from "@/lib/academic/source-search";
import { loadPreferenceInstruction } from "@/lib/preference-prompt";

export async function POST(request: NextRequest) {
  try {
    const { supabase, user } = await getRouteAuth(request);
    if (!user) {
      return NextResponse.json({ error: "Sesi login tidak ditemukan" }, { status: 401 });
    }
    const prefsInstruction = await loadPreferenceInstruction(supabase, user.id);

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

    // Cek apakah penyedia aktif bertipe openai_compatible untuk memakai OpenAlex
    // Kita jalankan runAiGeneration untuk mendeteksi activeProvider & usedModel sekaligus mendapatkan hasil.
    // Tapi kita butuh tahu providerType duluan atau biarkan runAiGeneration yang menangani.
    // Spec: "Pada src/lib/academic/source-search.ts dan /api/brainstorming, lewati Google Search Grounding dan gunakan OpenAlex saja jika penyedia aktif bertipe openai_compatible."
    
    // Mari ambil penyedia aktif pertama pengguna:
    const { data: activeProv } = await supabase
      .from("user_api_providers")
      .select("provider_type")
      .eq("user_id", user.id)
      .eq("is_active", true)
      .order("priority", { ascending: true })
      .limit(1)
      .maybeSingle();

    const providerType = activeProv?.provider_type || "gemini";
    let externalContext = "";

    if (shouldUseOpenAlexOnly(providerType)) {
      const openAlexResults = await searchOpenAlex(`${topic} ${field}`, { limit: 3 });
      if (openAlexResults.length > 0) {
        externalContext = "\n\nReferensi Terkait (OpenAlex):\n" + openAlexResults.map((r) => `- ${r.title} (${r.year})`).join("\n");
      }
    }

    const prompt = `Buat 10 judul akademik untuk ${workType} dengan topik "${topic}", bidang "${field}", lokasi "${location || "-"}", bahasa "${language}", metode "${method || "-"}".${externalContext}\n\nGunakan format daftar 1-10 tanpa pengantar.`;

    const result = await runAiGeneration({
      supabase,
      userId: user.id,
      systemInstruction: prefsInstruction,
      prompt,
    });

    const titles = result.text
      .split("\n")
      .map((line) => line.replace(/^\d+[\.\)]\s*/, "").trim())
      .filter((line) => line.length > 0);

    return NextResponse.json({
      titles,
      activeProvider: result.activeProvider,
      usedModel: result.usedModel,
    });
  } catch (error: unknown) {
    console.error("Brainstorming API error:", error instanceof Error ? error.message : String(error));
    return NextResponse.json(
      { error: error instanceof Error ? error.message : String(error) || "Gagal mengakses layanan AI" },
      { status: 502 }
    );
  }
}