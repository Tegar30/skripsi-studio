import { NextResponse } from "next/server";
import { runAiGeneration, getMethodProfile } from "@/lib/ai-client";
import { withAuth } from "@/lib/route-auth";
import { cleanText } from "@/lib/server-validation";
import { parseChapterNumber } from "@/lib/academic/chapter-number";
import { formatBlueprintContract } from "@/lib/research-blueprint-prompt";

export const POST = withAuth(async (request, { supabase, user }) => {
  try {
    const body = await request.json();
    const {
      title,
      chapterId,
      chapterNumber: rawChapterNumber,
      method,
      researchType,
      chapterTitle,
      projectTitle,
      guidelineText,
      guidelineNote,
      blueprint,
    } = body;
    const parsedChapterNumber =
      typeof rawChapterNumber === "number" &&
      Number.isFinite(rawChapterNumber) &&
      rawChapterNumber > 0
        ? rawChapterNumber
        : typeof chapterTitle === "string" && chapterTitle.trim()
          ? parseChapterNumber(chapterTitle)
          : Number.parseInt(String(chapterId), 10) || undefined;
    const parentId = typeof body?.parentId === "string" ? body.parentId : null;
    const targetLevel =
      body?.targetLevel === 2 || body?.targetLevel === 4 ? body.targetLevel : 3;
    const existingChildren: string[] = Array.isArray(body?.existingChildren)
      ? body.existingChildren
          .filter((item: unknown): item is string => typeof item === "string")
          .slice(0, 30)
      : [];
    const existingTitles: string[] = Array.isArray(body?.existingTitles)
      ? body.existingTitles
          .filter((item: unknown): item is string => typeof item === "string")
          .slice(0, 30)
      : [];
    const lockedTitles: string[] = Array.isArray(body?.lockedTitles)
      ? body.lockedTitles
          .filter((item: unknown): item is string => typeof item === "string")
          .slice(0, 30)
      : [];

    if (!title || !chapterId) {
      return NextResponse.json(
        { error: "title dan chapterId wajib diisi" },
        { status: 400 }
      );
    }
    // Tingkat 3 dan 4 butuh induk; tingkat 2 boleh langsung di bawah bab.
    if (targetLevel !== 2 && !parentId) {
      return NextResponse.json(
        { error: "parentId wajib untuk targetLevel 3 atau 4" },
        { status: 400 }
      );
    }

    const avoidBlock = [
      existingTitles.length > 0
        ? `Judul yang sudah ada (jangan diulang): ${existingTitles.join("; ")}`
        : "",
      existingChildren.length > 0
        ? `Anak yang sudah ada pada induk ini (jangan diulang): ${existingChildren.join("; ")}`
        : "",
      lockedTitles.length > 0
        ? `Subbab terkunci (jangan diubah atau diganti): ${lockedTitles.join("; ")}`
        : "",
    ]
      .filter(Boolean)
      .join("\n");

    const isLevel2 = targetLevel === 2;
    const contextBlock = [
      chapterTitle ? `Bab aktif: ${cleanText(chapterTitle, 300)}` : "",
      !isLevel2 && projectTitle
        ? `Judul skripsi: ${cleanText(projectTitle, 400)}`
        : "",
      guidelineNote
        ? `Penjelasan bab dari pedoman kampus: ${cleanText(guidelineNote, 2000)}`
        : "",
      !isLevel2 && blueprint
        ? formatBlueprintContract(blueprint, {
            chapterNumber: parsedChapterNumber,
            method: typeof method === "string" ? method : undefined,
            action: "suggest",
          })
        : "",
      guidelineText
        ? `Pedoman kampus (ringkas): ${cleanText(guidelineText, 3000)}`
        : "",
    ]
      .filter(Boolean)
      .join("\n");

    const systemInstruction = isLevel2
      ? `Anda adalah editor struktur skripsi. Berikan 3-7 judul sub-bab tingkat 2 yang SINGKAT, BAKU, dan UMUM (1-4 kata saja, contoh: "Latar Belakang", "Rumusan Masalah", "Tujuan Penelitian", "Manfaat Penelitian", "Ruang Lingkup", "Landasan Teori", "Penelitian Terdahulu", "Desain Penelitian", "Teknik Pengumpulan Data", "Hasil Penelitian", "Pembahasan", "Kesimpulan", "Saran"). DILARANG memasukkan judul skripsi, topik spesifik, lokasi, atau metode ke dalam judul sub-bab tingkat 2. Format: satu per baris.`
      : `Anda adalah penulis akademik. Berikan 3-7 judul sub-bab tingkat ${targetLevel} yang spesifik dan kontekstual sesuai topik dan metode penelitian (3-8 kata). Format: satu per baris.`;

    const methodLabel = getMethodProfile(
      typeof method === "string" ? method : undefined
    ).label;
    const prompt = isLevel2
      ? `Berikan daftar sub-bab tingkat 2 yang baku dan singkat untuk "${cleanText(title, 300)}" pada skripsi metode ${methodLabel}.\n${contextBlock ? contextBlock + "\n" : ""}${avoidBlock ? avoidBlock + "\n" : ""}Hanya kembalikan daftar judul singkat (1-4 kata), tanpa penomoran dan tanpa penjelasan tambahan.`
      : `Berikan daftar sub-bab untuk bagian "${cleanText(title, 300)}" pada level ${targetLevel} dalam konteks skripsi ${cleanText(researchType || "kualitatif", 100)} dengan metode ${methodLabel}.\n${contextBlock ? contextBlock + "\n" : ""}${avoidBlock ? avoidBlock + "\n" : ""}Hanya kembalikan daftar judul, tanpa penomoran dan tanpa penjelasan tambahan.`;

    const result = await runAiGeneration({
      supabase,
      userId: user.id,
      systemInstruction,
      prompt,
    });

    const existingLower = new Set(
      [...existingChildren, ...existingTitles].map((t) =>
        t.trim().toLowerCase()
      )
    );
    const seen = new Set<string>();
    const suggestions = result.text
      .split("\n")
      .map((t) => t.replace(/^[-*\d.)\s]+/, "").trim())
      .filter((t) => {
        const key = t.toLowerCase();
        if (!t || existingLower.has(key) || seen.has(key)) return false;
        seen.add(key);
        return true;
      })
      .slice(0, 7)
      .map((t) => ({
        id: crypto.randomUUID(),
        title: t,
        parent_id: targetLevel === 2 ? null : parentId,
        level: targetLevel,
        enabled: true,
        order: 0,
      }));

    return NextResponse.json({ suggestions });
  } catch (error) {
    const status =
      typeof (error as { status?: unknown })?.status === "number"
        ? (error as { status: number }).status
        : 502;
    console.error("Suggest subchapters error:", error);
    return NextResponse.json(
      {
        error:
          error instanceof Error ? error.message : "Gagal menghasilkan saran",
      },
      { status }
    );
  }
});
