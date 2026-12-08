import { NextResponse } from "next/server";
import {
  getBrowsingProviderId,
  getMethodProfile,
  runAiGeneration,
  runParagraphAiGeneration,
} from "@/lib/ai-client";
import { withAuth } from "@/lib/route-auth";
import { cleanText, isUuid } from "@/lib/server-validation";
import { parseRefSettings } from "@/lib/preferences";
import { getChapterRules } from "@/lib/academic/chapter-rules";
import { resolveRules } from "@/lib/academic/rule-resolver";
import { buildPrompt } from "@/lib/academic/prompt-builder";
import {
  retrieveReferences,
  type ReferenceContext,
  type ReferenceRecord,
} from "@/lib/academic/reference-retriever";
import { validateOutput } from "@/lib/academic/output-validator";
import { buildAiContext, chapterRulesToResolved } from "@/lib/ai-context";
import { createSupabaseProjectRepository } from "@/lib/project-repository";
import { searchAcademicSources } from "@/lib/academic/source-search";
import { parseChapterNumber } from "@/lib/academic/chapter-number";
import {
  formatSectionBlueprint,
  getSectionBlueprint,
} from "@/lib/academic/section-prompts";
import { formatBlueprintContract } from "@/lib/research-blueprint-prompt";
import { buildSectionRecipeBlock } from "@/lib/academic/section-recipes";
import {
  buildParagraphSystemInstruction,
  sanitizeParagraphOutput,
} from "@/lib/writing-rules";
import { extractPreviousChapterContext } from "@/lib/project-store";
import type { Project, SubChapter } from "@/lib/types";

type ActionMode =
  "auto_write" | "revise_selection" | "revise_instruction" | "legacy";

function readRefSettings(project: Project | null): {
  minYear: number;
  block: string;
} {
  const parsed = parseRefSettings(
    project?.ref_settings,
    project?.sumber_referensi
  );
  return {
    minYear: parsed.minYear,
    block: [
      "=== PENGATURAN REFERENSI PROYEK ===",
      `Tahun terbit minimum jurnal: ${parsed.minYear}`,
      `Asal referensi: ${parsed.refOrigin}`,
      `Sumber referensi: ${parsed.refSources.join(", ")}`,
      `Bahasa penulisan: ${parsed.language}`,
      `Pencarian fenomena internet: ${parsed.internetSearch ? "aktif" : "nonaktif"}`,
    ].join("\n"),
  };
}

function buildHierarchy(
  subchapters: SubChapter[],
  subchapterId: string | undefined
): string {
  if (!subchapterId) return "";
  const byId = new Map(subchapters.map((sub) => [sub.id, sub]));
  const chain: string[] = [];
  let cursor = byId.get(subchapterId);
  const guard = new Set<string>();
  while (cursor && !guard.has(cursor.id)) {
    guard.add(cursor.id);
    chain.unshift(`${cursor.id} ${cursor.title}`);
    cursor = cursor.parent_id ? byId.get(cursor.parent_id) : undefined;
  }
  return chain.join(" > ");
}

function stripParagraphMarkers(text: string): string {
  return text.replace(/^\s*\[P\d+\]\s*/gm, "").trim();
}

/** Hapus baris judul sub-bab duplikat di awal output AI (misal "1.1 Latar Belakang" atau "## Latar Belakang"). */
function stripLeadingSubchapterHeading(
  text: string,
  subchapterId: string,
  subchapterTitle: string
): string {
  const lines = text.replace(/\r\n/g, "\n").split("\n");
  const norm = (s: string) =>
    s
      .replace(/^#{1,6}\s*/, "")
      .replace(/^\*+|\*+$/g, "")
      .replace(/^_+|_+$/g, "")
      .replace(/\s+/g, " ")
      .trim()
      .toLowerCase();

  const targetTitle = norm(subchapterTitle);
  const targetWithId = norm(`${subchapterId} ${subchapterTitle}`);
  const targetWithDot = norm(`${subchapterId}. ${subchapterTitle}`);

  while (lines.length > 0 && !lines[0].trim()) lines.shift();
  if (lines.length > 0) {
    const first = norm(lines[0]);
    if (
      (targetTitle && first === targetTitle) ||
      (subchapterId && (first === targetWithId || first === targetWithDot))
    ) {
      lines.shift();
      while (lines.length > 0 && !lines[0].trim()) lines.shift();
    }
  }
  return lines.join("\n").trim();
}

function countParagraphs(text: string): number {
  return text
    .split(/\n\s*\n|\r?\n/)
    .map((part) => part.trim())
    .filter(Boolean).length;
}

function numberParagraphs(text: string): string {
  const paragraphs = text
    .split(/\n\s*\n|\r?\n/)
    .map((part) => part.trim())
    .filter(Boolean);
  return paragraphs
    .map((paragraph, index) => `[P${index + 1}] ${paragraph}`)
    .join("\n\n");
}

export const POST = withAuth(async (request, { supabase, user }) => {
  try {
    const body = await request.json();
    const projectId = body?.projectId;
    const actionRaw = typeof body?.action === "string" ? body.action : "";
    const action: ActionMode =
      actionRaw === "auto_write" ||
      actionRaw === "revise_selection" ||
      actionRaw === "revise_instruction"
        ? actionRaw
        : "legacy";

    const chapterTitle = cleanText(body?.chapterTitle, 300);
    const subchapterTitle = cleanText(body?.subchapterTitle, 300);
    const subchapterId = cleanText(body?.subchapterId, 100);
    const promptText = cleanText(body?.prompt, 8000);
    const instruction = cleanText(body?.instruction, 8000);
    const selectedText = cleanText(body?.selectedText, 8000);
    const surroundingText = cleanText(body?.surroundingText, 8000);
    const currentContent = cleanText(body?.currentContent, 40000);
    const previousSubchapterText = cleanText(
      body?.previousSubchapterText,
      6000
    );

    if (
      action === "auto_write" &&
      (!chapterTitle || !subchapterTitle || !isUuid(projectId))
    ) {
      return NextResponse.json(
        {
          error:
            "projectId, chapterTitle, dan subchapterTitle wajib untuk auto_write",
        },
        { status: 400 }
      );
    }
    if (action === "revise_selection" && (!selectedText || !instruction)) {
      return NextResponse.json(
        { error: "selectedText dan instruction wajib untuk revise_selection" },
        { status: 400 }
      );
    }
    if (action === "revise_instruction" && (!currentContent || !instruction)) {
      return NextResponse.json(
        {
          error:
            "currentContent dan instruction wajib untuk revise_instruction",
        },
        { status: 400 }
      );
    }
    if (
      action === "legacy" &&
      (!chapterTitle || !subchapterTitle || !promptText)
    ) {
      return NextResponse.json({ error: "Kolom wajib diisi" }, { status: 400 });
    }

    let project: Project | null = null;
    if (isUuid(projectId)) {
      project = await createSupabaseProjectRepository(supabase).get(projectId, {
        userId: user.id,
      });
    }

    const chapterNumber = parseChapterNumber(
      body?.chapterNumber ?? chapterTitle
    );

    // Preferensi: milik proyek lebih diutamakan, akun sebagai cadangan.
    const { data: accountSettings } = await supabase
      .from("user_account_settings")
      .select("layout_preferences, writing_style_prompts")
      .eq("user_id", user.id)
      .maybeSingle();

    // References retrieval
    let dbRefs: ReferenceRecord[] = [];
    if (project) {
      const { data } = await supabase
        .from("project_references")
        .select("*")
        .eq("project_id", project.id);
      dbRefs = data || [];
    }

    const { minYear, block: refSettingsBlock } = readRefSettings(project);
    const refQuery = [
      chapterTitle,
      subchapterTitle,
      promptText,
      instruction,
      selectedText,
    ]
      .filter(Boolean)
      .join(" ");
    let selectedRefs: ReferenceContext[] = retrieveReferences({
      references: dbRefs,
      chapterTitle: chapterTitle || `BAB ${chapterNumber}`,
      subchapterTitle,
      prompt: refQuery,
      minYear,
    });

    // Pencarian sumber internet terverifikasi untuk semua penyedia AI.
    // Dijalankan otomatis saat korpus referensi proyek kosong dan pengaturan
    // internetSearch tidak dimatikan.
    const refSettings = (project?.ref_settings ?? {}) as Record<
      string,
      unknown
    >;
    const internetSearchOn = refSettings.internetSearch !== false;
    const refLanguage =
      typeof refSettings.language === "string"
        ? refSettings.language
        : "Indonesia";
    if (
      action === "auto_write" &&
      internetSearchOn &&
      selectedRefs.length < 3
    ) {
      const searchQuery = [project?.title, chapterTitle, subchapterTitle]
        .filter(Boolean)
        .join(" ");
      if (searchQuery.trim()) {
        let found = await searchAcademicSources(searchQuery, {
          minYear,
          language: refLanguage,
          limit: 5,
        });
        if (found.length === 0 && project?.title) {
          const fallbackQuery = [project.title, project.method]
            .filter(Boolean)
            .join(" ");
          found = await searchAcademicSources(fallbackQuery, {
            minYear,
            language: "Indonesia + Inggris",
            limit: 5,
          });
        }
        const existingDoi = new Set(
          dbRefs
            .map((r) =>
              String(r.metadata?.doi ?? "")
                .toLowerCase()
                .trim()
            )
            .filter(Boolean)
        );
        const existingTitle = new Set(
          dbRefs
            .map((r) =>
              String(r.metadata?.title ?? "")
                .toLowerCase()
                .replace(/[^a-z0-9]/g, "")
                .slice(0, 200)
            )
            .filter(Boolean)
        );
        const fresh = found.filter((item) => {
          const doi = (item.doi ?? "").toLowerCase().trim();
          const title = item.title
            .toLowerCase()
            .replace(/[^a-z0-9]/g, "")
            .slice(0, 200);
          if (doi && existingDoi.has(doi)) return false;
          if (!doi && title && existingTitle.has(title)) return false;
          return true;
        });

        if (fresh.length > 0 && project) {
          const rows = fresh.map((item) => ({
            project_id: project.id,
            file_url:
              item.url ||
              (item.doi
                ? `https://doi.org/${item.doi}`
                : `search://${encodeURIComponent(item.title)}`),
            url: item.url || (item.doi ? `https://doi.org/${item.doi}` : null),
            source_type: item.sourceType,
            extracted_text: `${item.title}\n\n${item.snippet}`.slice(
              0,
              100_000
            ),
            metadata: {
              title: item.title,
              authors: item.authors,
              year: item.year,
              journal: item.journal,
              doi: item.doi,
              url: item.url,
              sourceType: item.sourceType,
            },
            is_verified: true,
          }));
          const { error: insertErr } = await supabase
            .from("project_references")
            .insert(rows);
          if (
            insertErr &&
            /column .* does not exist/i.test(insertErr.message || "")
          ) {
            await supabase.from("project_references").insert(
              rows.map(({ url: _u, source_type: _st, ...rest }) => {
                void _u;
                void _st;
                return rest;
              })
            );
          }

          const internetRefs: ReferenceContext[] = fresh.map((item, index) => ({
            citeKey: `[REF-${selectedRefs.length + index + 1}]`,
            title: item.title,
            authors: item.authors,
            year: item.year,
            sourceType: item.sourceType,
            snippet: item.snippet,
            verified: true,
          }));
          selectedRefs = [...selectedRefs, ...internetRefs];
        }
      }
    }

    const methodProfile = getMethodProfile(project?.method || body?.method);
    const hasData = Boolean(
      (project?.data_awal && project.data_awal.trim()) ||
      (project?.initial_data_text && project.initial_data_text.trim()) ||
      project?.initial_data_file_url
    );
    const previousContext = project
      ? extractPreviousChapterContext(project, chapterNumber).slice(0, 3000)
      : "";
    const citationStyle = project?.citation_style || "APA 7th";

    const resolvedRuleSet = resolveRules({
      project: project || ({} as Project),
      guideline: project?.guideline,
      method: methodProfile.id,
      chapterNumber,
      subchapterTitle,
      hasData,
      hasReferences: selectedRefs.length > 0,
      authorInstruction: instruction || promptText,
    });
    const chapterRules = [
      ...resolvedRuleSet.rules,
      ...chapterRulesToResolved(
        getChapterRules({
          chapterNumber,
          subchapterTitle,
          method: methodProfile,
          hasData,
        })
      ),
    ];

    // Rak bekal AI: satu seam untuk preferensi, blueprint, aturan, konteks, referensi.
    const totalChapters = project?.chapters?.length;
    const activeCh = project?.chapters?.find(
      (ch) => ch.chapter_number === chapterNumber
    );
    const isClosingChapter = Boolean(
      (totalChapters &&
        totalChapters >= 5 &&
        chapterNumber === totalChapters) ||
      (activeCh && /penutup|kesimpulan|simpulan/i.test(activeCh.title))
    );
    const ai = buildAiContext({
      project,
      accountSettings,
      chapterNumber,
      totalChapters,
      isClosingChapter,
      blueprintAction:
        action === "revise_selection" || action === "revise_instruction"
          ? "revise"
          : "write",
      previousContext,
      resolvedRules: chapterRules,
      references: selectedRefs,
    });
    const prefsInstruction = ai.preferenceBlock;

    // --- Mode revisi paragraf/seleksi ---
    if (action === "revise_selection" || action === "revise_instruction") {
      const blueprint = getSectionBlueprint(
        subchapterTitle || chapterTitle,
        chapterNumber
      );
      const contextBlock = ai.contextBlock;
      const refBlock = ai.refBlock;
      const rulesBlock = ai.rulesBlock;
      const contractBlock = ai.blueprintBlock ? `\n\n${ai.blueprintBlock}` : "";

      if (action === "revise_selection") {
        const result = await runParagraphAiGeneration({
          supabase,
          userId: user.id,
          systemInstruction: buildParagraphSystemInstruction(
            `${prefsInstruction}\n\nKamu merevisi HANYA potongan teks yang dipilih pengguna. Kembalikan HANYA teks pengganti untuk bagian terpilih tersebut, tanpa menulis ulang paragraf lain, tanpa pengantar, dan tanpa penutup.`,
            true
          ),
          prompt: `${formatSectionBlueprint(blueprint)}${rulesBlock}${contractBlock}\n\n=== TEKS DI SEKITAR (KONTEKS SAJA, JANGAN DITULIS ULANG) ===\n${surroundingText}\n\n=== TEKS TERPILIH (REVISI BAGIAN INI SAJA) ===\n${selectedText}\n\n=== INSTRUKSI REVISI ===\n${instruction}${contextBlock}${refBlock}`,
        });
        const validated = validateOutput({
          text: result.text,
          usedReferences: selectedRefs,
          minYear,
          citationStyle,
          chapterNumber,
        });
        return NextResponse.json({
          text: sanitizeParagraphOutput(validated.cleanedText),
          warnings: validated.warnings,
          stats: validated.stats,
          activeProvider: result.activeProvider,
          usedModel: result.usedModel,
        });
      }

      const numbered = numberParagraphs(currentContent);
      const firstCount = countParagraphs(currentContent);
      const result = await runParagraphAiGeneration({
        supabase,
        userId: user.id,
        systemInstruction: buildParagraphSystemInstruction(
          `${prefsInstruction}\n\nKamu merevisi naskah akademik yang sudah bernomor paragraf. Kembalikan naskah utuh dengan penanda [P1], [P2], dan seterusnya. Pertahankan semua penanda dan isi paragraf yang tidak diminta berubah.`,
          true
        ),
        prompt: `${formatSectionBlueprint(blueprint)}${rulesBlock}${contractBlock}\n\n=== NASKAH BERNOMOR ===\n${numbered}\n\n=== INSTRUKSI REVISI ===\n${instruction}${contextBlock}${refBlock}`,
      });

      const revised = stripParagraphMarkers(result.text);
      const validated = validateOutput({
        text: revised,
        usedReferences: selectedRefs,
        minYear,
        citationStyle,
        chapterNumber,
      });
      const warnings = [...validated.warnings];
      const secondCount = countParagraphs(validated.cleanedText);
      if (secondCount !== firstCount) {
        warnings.push(
          `Jumlah paragraf berubah dari ${firstCount} menjadi ${secondCount}. Perubahan dipertahankan; gunakan "Batalkan Perubahan AI Terakhir" bila tidak diinginkan.`
        );
      }
      return NextResponse.json({
        text: sanitizeParagraphOutput(validated.cleanedText),
        warnings,
        stats: validated.stats,
        activeProvider: result.activeProvider,
        usedModel: result.usedModel,
      });
    }

    // --- Mode tulis otomatis 1-klik ---
    if (action === "auto_write") {
      const activeSub = project?.chapters
        ?.flatMap((chapter) => chapter.subchapters ?? [])
        .find(
          (sub) =>
            sub.title.toLowerCase() === subchapterTitle.toLowerCase() ||
            sub.id === subchapterId
        );
      const hierarchy = activeSub
        ? buildHierarchy(
            project?.chapters?.flatMap(
              (chapter) => chapter.subchapters ?? []
            ) ?? [],
            activeSub.id
          )
        : "";
      const activeChapter = project?.chapters?.find(
        (ch) => ch.chapter_number === chapterNumber
      );
      const activeChapterTitles = (project?.chapters ?? [])
        .slice()
        .sort((a, b) => a.chapter_number - b.chapter_number)
        .map((ch) => `BAB ${ch.chapter_number} ${ch.title}`);
      const blueprint = getSectionBlueprint(subchapterTitle, chapterNumber);
      const allowTables =
        /sintesis|terdahulu|empiris|relevan|definisi operasional|desain/i.test(
          subchapterTitle
        );
      const useGrounding =
        internetSearchOn &&
        (selectedRefs.length < 3 ||
          chapterNumber === 1 ||
          /gambaran|profil|regulasi|fenomena|objek|wilayah/i.test(
            subchapterTitle
          ));
      const hasGroundingOrWebRefs = Boolean(
        useGrounding ||
        selectedRefs.some(
          (r) => r.sourceType === "web" || r.sourceType === "regulation"
        )
      );
      const recipeBlock = buildSectionRecipeBlock({
        project,
        chapterNumber,
        chapterTitle,
        subchapterTitle,
        subchapter: activeSub,
        chapter: activeChapter,
        activeChapterTitles,
        previousSubchapterText,
        hasGroundingOrWebRefs,
      });
      const dataBlock = hasData
        ? `Data awal proyek: ${(project?.data_awal || project?.initial_data_text || "").slice(0, 4000) || "(terlampir sebagai berkas)"}`
        : chapterNumber <= 3
          ? "Belum ada data lapangan pribadi. Gunakan referensi terverifikasi dan data sekunder; dilarang menyelipkan penanda [PERLU DATA LAPANGAN: ...] atau mengarang angka."
          : "Belum ada data lapangan pribadi. Jangan mengarang angka atau temuan fiktif; sajikan kerangka analisis yang terstruktur.";

      let webGroundingNote = "";
      if (
        parseRefSettings(project?.ref_settings, project?.sumber_referensi)
          .internetSearch
      ) {
        try {
          const searchRes = await runAiGeneration({
            supabase,
            userId: user.id,
            useGoogleSearch: true,
            temperature: 0.2,
            prompt: `Cari fakta, data resmi (BPS/pemerintah), peraturan perundang-undangan, atau berita tepercaya yang relevan untuk topik skripsi "${project?.title || ""}" khusus bagian "${subchapterTitle || chapterTitle}". Ringkas maksimal 5 poin singkat beserta sumber/tahun/URL-nya. Jika tidak ada hasil valid, jawab kosong.`,
          });
          if (searchRes.groundingUsed && searchRes.text.trim()) {
            webGroundingNote = `Temuan browsing web terverifikasi (Google Search):\n${searchRes.text.trim().slice(0, 2500)}`;
          }
        } catch {
          // Browsing bersifat opsional; jangan blokir penulisan jika gagal.
        }
      }

      const bundle = buildPrompt({
        project: project || ({} as Project),
        chapterNumber,
        chapterTitle,
        subchapterTitle,
        blueprintBlock: ai.blueprintBlock,
        prompt: [
          promptText ? `Instruksi khusus:\n${promptText}` : "",
          recipeBlock,
          formatSectionBlueprint(blueprint),
          hierarchy ? `Hierarki bagian: ${hierarchy}` : "",
          dataBlock,
          webGroundingNote,
          previousContext ? `Konteks antarbab:\n${previousContext}` : "",
        ]
          .filter(Boolean)
          .join("\n\n"),
        action: "generate_content",
        method: methodProfile,
        hasData,
        references: selectedRefs,
        rules: chapterRules,
      });

      const result = await runParagraphAiGeneration({
        supabase,
        userId: user.id,
        systemInstruction: buildParagraphSystemInstruction(
          `${prefsInstruction}\n\n${bundle.systemInstruction}`,
          true,
          {
            allowStructuredLists: blueprint.allowStructuredLists,
            allowTables,
          }
        ),
        prompt: bundle.userPrompt,
        useGoogleSearch: useGrounding,
      });

      // Simpan URL hasil Google Search Grounding ke project_references secara otomatis
      if (
        project &&
        result.groundingSources &&
        result.groundingSources.length > 0
      ) {
        const existingUrls = new Set(
          dbRefs.map((r) => String(r.metadata?.url ?? ""))
        );
        const newGround = result.groundingSources
          .filter((g) => g.url && !existingUrls.has(g.url))
          .slice(0, 5);
        if (newGround.length > 0) {
          const groundRows = newGround.map((g) => ({
            project_id: project.id,
            file_url: g.url,
            url: g.url,
            source_type: "web",
            extracted_text: `${g.title}\nSumber web terverifikasi: ${g.url}`,
            metadata: {
              title: g.title,
              authors: ["Sumber Resmi / Web"],
              year: new Date().getFullYear(),
              url: g.url,
              sourceType: "web",
            },
            is_verified: true,
          }));
          const { error: gErr } = await supabase
            .from("project_references")
            .insert(groundRows);
          if (gErr && /column .* does not exist/i.test(gErr.message || "")) {
            await supabase.from("project_references").insert(
              groundRows.map(({ url: _u, source_type: _st, ...rest }) => {
                void _u;
                void _st;
                return rest;
              })
            );
          }
        }
      }

      const validated = validateOutput({
        text: result.text,
        usedReferences: selectedRefs,
        minYear,
        citationStyle,
        chapterNumber,
      });

      return NextResponse.json({
        text: stripLeadingSubchapterHeading(
          sanitizeParagraphOutput(validated.cleanedText),
          subchapterId,
          subchapterTitle
        ),
        warnings: validated.warnings,
        stats: validated.stats,
        activeProvider: result.activeProvider,
        usedModel: result.usedModel,
      });
    }

    // --- Legacy: perilaku lama dipertahankan (termasuk saran struktur proyek-baru) ---
    const bundle = buildPrompt({
      project: project || ({} as Project),
      chapterNumber,
      chapterTitle,
      subchapterTitle,
      prompt: promptText,
      action: "generate_content",
      method: methodProfile,
      hasData,
      references: selectedRefs,
      rules: chapterRules,
    });

    const result = await runParagraphAiGeneration({
      supabase,
      userId: user.id,
      systemInstruction: buildParagraphSystemInstruction(
        `${prefsInstruction}\n\n${bundle.systemInstruction}`,
        true
      ),
      prompt: bundle.userPrompt,
    });

    const validated = validateOutput({
      text: result.text,
      usedReferences: selectedRefs,
      minYear,
      citationStyle,
      chapterNumber,
    });

    return NextResponse.json({
      text: sanitizeParagraphOutput(validated.cleanedText),
      warnings: validated.warnings,
      stats: validated.stats,
      activeProvider: result.activeProvider,
      usedModel: result.usedModel,
    });
  } catch (error: unknown) {
    const msg = error instanceof Error ? error.message : String(error);
    const status =
      typeof (error as { status?: unknown })?.status === "number"
        ? (error as { status: number }).status
        : 502;
    console.error("AI Generate error:", msg);
    const safeClientError = /kuota|429|RESOURCE_EXHAUSTED/i.test(msg)
      ? "Kuota penyedia AI sedang penuh. Silakan coba lagi atau ganti penyedia/model di Pengaturan."
      : /timeout|aborted/i.test(msg)
        ? "Permintaan ke penyedia AI melebihi batas waktu. Silakan coba lagi."
        : "Gagal menghasilkan teks akademik. Periksa koneksi atau pengaturan penyedia AI Anda.";
    return NextResponse.json({ error: safeClientError }, { status });
  }
});
