import { NextResponse } from "next/server";
import {
  mergeAiNotices,
  runAiGeneration,
  runParagraphAiGeneration,
} from "@/lib/ai-client";
import {
  buildDeduplicationSets,
  filterDuplicates,
} from "@/lib/reference-dedup";
import { withAuth } from "@/lib/route-auth";
import { cleanText, isUuid } from "@/lib/server-validation";
import { parseRefSettings } from "@/lib/preferences";
import { type ReferenceRecord } from "@/lib/academic/reference-retriever";
import { createSupabaseProjectRepository } from "@/lib/project-repository";
import {
  searchAcademicSources,
  type SourceSearchResult,
} from "@/lib/academic/source-search";
import { parseChapterNumber } from "@/lib/academic/chapter-number";
import { type ParagraphSystemInstruction } from "@/lib/writing-rules";
import { runManuscriptGeneration } from "@/lib/academic/manuscript-engine";
import type { Project } from "@/lib/types";
import { enforceRateLimit } from "@/lib/rate-limit";

const ENABLE_GEMINI_GROUNDING = process.env.ENABLE_GEMINI_GROUNDING === "true";

type ActionMode =
  "auto_write" | "revise_selection" | "revise_instruction" | "legacy";

export const POST = withAuth(async (request, { supabase, user }) => {
  const limit = enforceRateLimit(`ai:${user.id}`, 20, 60_000);
  if (!limit.allowed) {
    return NextResponse.json(
      {
        error: `Terlalu banyak permintaan AI. Coba lagi dalam ${limit.retryAfterSeconds} detik.`,
      },
      {
        status: 429,
        headers: { "Retry-After": String(limit.retryAfterSeconds) },
      }
    );
  }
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

    const { data: accountSettings } = await supabase
      .from("user_account_settings")
      .select("layout_preferences, writing_style_prompts")
      .eq("user_id", user.id)
      .maybeSingle();

    let dbRefs: ReferenceRecord[] = [];
    if (project) {
      const { data } = await supabase
        .from("project_references")
        .select("*")
        .eq("project_id", project.id);
      dbRefs = data || [];
    }

    const { minYear } = parseRefSettings(
      project?.ref_settings,
      project?.sumber_referensi
    );

    const refSettings = (project?.ref_settings ?? {}) as Record<
      string,
      unknown
    >;
    const internetSearchOn = refSettings.internetSearch !== false;
    const refLanguage =
      typeof refSettings.language === "string"
        ? refSettings.language
        : "Indonesia";
    if (action === "auto_write" && internetSearchOn && project) {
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
        const { seenDoi, seenTitle } = buildDeduplicationSets(dbRefs);
        const fresh = filterDuplicates<SourceSearchResult>(
          found,
          seenDoi,
          seenTitle
        );

        if (fresh.length > 0) {
          if (request.signal.aborted) {
            throw new Error("Request aborted before DB write");
          }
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

          // Re-fetch dbRefs after insert
          const { data: refreshedData } = await supabase
            .from("project_references")
            .select("*")
            .eq("project_id", project.id);
          dbRefs = refreshedData || dbRefs;
        }
      }
    }

    const citationStyle = project?.citation_style || "APA 7th";
    const aiNotices: string[] = [];
    const jsonOut = (output: { warnings?: string[] }) =>
      NextResponse.json({
        ...output,
        warnings: mergeAiNotices(output.warnings ?? [], aiNotices),
      });

    const runParagraph = async (params: {
      systemInstruction: string;
      prompt: string;
    }) => {
      const result = await runParagraphAiGeneration({
        supabase,
        userId: user.id,
        systemInstruction:
          params.systemInstruction as ParagraphSystemInstruction,
        prompt: params.prompt,
        useGoogleSearch:
          action === "auto_write" && internetSearchOn && chapterNumber <= 1,
      });
      if (result.notice) aiNotices.push(result.notice);
      return {
        text: result.text,
        activeProvider: result.activeProvider,
        usedModel: result.usedModel,
        groundingSources: result.groundingSources,
      };
    };

    if (action === "revise_selection") {
      const output = await runManuscriptGeneration(
        {
          action: "revise_selection",
          project,
          accountSettings,
          chapterTitle,
          chapterNumber,
          subchapterTitle,
          instruction,
          selectedText,
          surroundingText,
          dbRefs,
          minYear,
          citationStyle,
        },
        { runParagraphAi: runParagraph }
      );
      return jsonOut(output);
    }

    if (action === "revise_instruction") {
      const output = await runManuscriptGeneration(
        {
          action: "revise_instruction",
          project,
          accountSettings,
          chapterTitle,
          chapterNumber,
          subchapterTitle,
          instruction,
          currentContent,
          dbRefs,
          minYear,
          citationStyle,
        },
        { runParagraphAi: runParagraph }
      );
      return jsonOut(output);
    }

    if (action === "auto_write") {
      let webGroundingNote = "";
      if (internetSearchOn && ENABLE_GEMINI_GROUNDING) {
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
          // ponytail: browsing opsional, skip jika gagal
        }
      }

      let groundingSources: Array<{ url: string; title: string }> = [];
      const output = await runManuscriptGeneration(
        {
          action: "auto_write",
          project,
          accountSettings,
          chapterTitle,
          chapterNumber,
          subchapterTitle,
          subchapterId,
          subchapters: project?.chapters?.flatMap((ch) => ch.subchapters ?? []),
          instruction: promptText,
          previousSubchapterText,
          dbRefs,
          minYear,
          citationStyle,
          webGroundingNote,
        },
        {
          runParagraphAi: async (params) => {
            const result = await runParagraph(params);
            if (result.groundingSources) {
              groundingSources = result.groundingSources;
            }
            return result;
          },
        }
      );

      if (project && groundingSources.length > 0) {
        const existingUrls = new Set(
          dbRefs.map((r) => String(r.metadata?.url ?? ""))
        );
        const newGround = groundingSources
          .filter((g) => g.url && !existingUrls.has(g.url))
          .slice(0, 5);
        if (newGround.length > 0) {
          if (request.signal.aborted) {
            throw new Error("Request aborted before DB write");
          }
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

      return jsonOut(output);
    }

    // legacy
    const output = await runManuscriptGeneration(
      {
        action: "legacy",
        project,
        accountSettings,
        chapterTitle,
        chapterNumber,
        subchapterTitle,
        legacyPrompt: promptText,
        dbRefs,
        minYear,
        citationStyle,
      },
      { runParagraphAi: runParagraph }
    );
    return jsonOut(output);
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
