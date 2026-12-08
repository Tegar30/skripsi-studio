import { NextResponse } from "next/server";
import { withAuth } from "@/lib/route-auth";
import { runAiGeneration } from "@/lib/ai-client";
import { cleanText, jsonError } from "@/lib/server-validation";
import {
  getBlueprintMethodGroup,
  normalizeResearchBlueprint,
} from "@/lib/research-blueprint";

function extractJsonObject(raw: string): Record<string, unknown> {
  const cleaned = raw
    .replace(/^```(?:json)?\s*/i, "")
    .replace(/\s*```\s*$/i, "")
    .trim();
  const start = cleaned.indexOf("{");
  const end = cleaned.lastIndexOf("}");
  if (start === -1 || end === -1 || end <= start) {
    throw new Error("Respons AI tidak mengandung JSON yang valid.");
  }
  return JSON.parse(cleaned.slice(start, end + 1)) as Record<string, unknown>;
}

export const POST = withAuth(async (request, { supabase, user }) => {
  try {
    const body = await request.json();
    const action = body?.action === "sync" ? "sync" : "draft";
    const method = cleanText(body?.method || "", 120);
    const group = getBlueprintMethodGroup(method);

    if (action === "draft") {
      const title = cleanText(body?.title || "", 500);
      if (!title)
        return jsonError(
          "Judul penelitian wajib diisi untuk membuat draft Blueprint.",
          400
        );

      const description = cleanText(body?.description || "", 1500);
      const topic = cleanText(body?.topic || "", 400);
      const field = cleanText(body?.field || "", 200);
      const location = cleanText(body?.location || "", 300);
      const initialDataText = cleanText(body?.initialDataText || "", 3000);
      const existingChaptersText = cleanText(
        body?.existingChaptersText || "",
        6000
      );

      const methodFieldsHint =
        group === "mixed"
          ? `"variabel": {"independen": "...", "dependen": "...", "intervening": "..."}, "hipotesis": ["H1: ...", "H2: ..."], "fokusPenelitian": "...", "informan": "..."`
          : group === "quantitative"
            ? `"variabel": {"independen": "...", "dependen": "...", "intervening": "..."}, "hipotesis": ["H1: ...", "H2: ..."]`
            : group === "qualitative"
              ? `"fokusPenelitian": "...", "informan": "..."`
              : group === "rnd"
                ? `"produkTarget": "...", "modelPengembangan": "..."`
                : `"kerangkaTeori": ["..."]`;

      const systemInstruction =
        "Anda adalah perancang metodologi skripsi akademik Indonesia. Kembalikan HANYA 1 objek JSON valid tanpa markdown fence atau penjelasan tambahan.";

      const prompt = [
        `Susun draf Research Blueprint terstruktur untuk penelitian berikut:`,
        `Judul: ${title}`,
        method ? `Metode: ${method}` : "",
        topic ? `Topik: ${topic}` : "",
        field ? `Bidang ilmu: ${field}` : "",
        location ? `Lokasi/Objek: ${location}` : "",
        description ? `Deskripsi ide: ${description}` : "",
        initialDataText ? `Data awal pengguna:\n${initialDataText}` : "",
        existingChaptersText
          ? `Ringkasan isi bab yang sudah ditulis:\n${existingChaptersText}`
          : "",
        `\nKembalikan objek JSON dengan key berikut (bahasa Indonesia baku, ringkas, presisi):`,
        `Pastikan jumlah dan urutan tujuanPenelitian selaras 1:1 dengan rumusanMasalah.`,
        `{"topik": "...", "latarBelakangSingkat": "...", "rumusanMasalah": ["..."], "tujuanPenelitian": ["..."], "objekLokasi": "...", "metodePenelitian": "${method || "Kualitatif"}", "sumberData": "...", "teknikAnalisis": "...", "kerangkaTeori": ["..."], ${methodFieldsHint}}`,
      ]
        .filter(Boolean)
        .join("\n");

      const result = await runAiGeneration({
        supabase,
        userId: user.id,
        systemInstruction,
        prompt,
        temperature: 0.2,
      });

      const parsed = extractJsonObject(result.text);
      const blueprint = normalizeResearchBlueprint(parsed, method);

      return NextResponse.json({
        blueprint,
        activeProvider: result.activeProvider,
        usedModel: result.usedModel,
      });
    }

    // action === "sync"
    const chapterNumber = Number(body?.chapterNumber) || 1;
    const chapterTitle = cleanText(
      body?.chapterTitle || `BAB ${chapterNumber}`,
      200
    );
    const chapterText = cleanText(body?.chapterText || "", 20000);
    if (!chapterText) {
      return jsonError("Teks bab aktif masih kosong untuk disinkronkan.", 400);
    }

    const currentBlueprint = normalizeResearchBlueprint(
      body?.currentBlueprint,
      method
    );
    const systemInstruction =
      "Anda adalah asisten ekstraksi konsistensi penelitian. Bandingkan teks bab aktif dengan Research Blueprint saat ini, lalu kembalikan HANYA JSON berisi field yang perlu diperbarui atau ditambahkan. Jangan ubah field yang tidak ada di teks bab atau sudah sama. Jangan tulis penjelasan di luar JSON.";

    const prompt = [
      `Bab aktif: ${chapterTitle} (Bab ${chapterNumber})`,
      `Metode: ${method || currentBlueprint.metodePenelitian}`,
      `Research Blueprint saat ini:\n${JSON.stringify(currentBlueprint)}`,
      `\nTeks bab aktif:\n${chapterText}`,
      `\nKembalikan JSON berisi HANYA key yang berubah atau temuan baru (misal: rumusanMasalah, tujuanPenelitian, objekLokasi, sumberData, teknikAnalisis, kerangkaTeori, variabel, hipotesis, fokusPenelitian, informan, produkTarget, modelPengembangan, atau ringkasanTemuan untuk Bab 4-5). Jika tidak ada perubahan berarti, kembalikan {}.`,
    ].join("\n");

    const result = await runAiGeneration({
      supabase,
      userId: user.id,
      systemInstruction,
      prompt,
      temperature: 0.2,
    });

    const proposed = extractJsonObject(result.text);
    return NextResponse.json({
      proposed,
      activeProvider: result.activeProvider,
      usedModel: result.usedModel,
    });
  } catch (error) {
    console.error("AI blueprint error:", error);
    return jsonError(
      error instanceof Error
        ? error.message
        : "Gagal memproses Research Blueprint.",
      500
    );
  }
});
