import { NextResponse, type NextRequest } from "next/server";
import { runAiGeneration, getMethodProfile } from "@/lib/ai-client";
import { getRouteAuth } from "@/lib/supabase";
import { cleanText, isUuid } from "@/lib/server-validation";
import { getChapterRules } from "@/lib/academic/chapter-rules";
import { buildPrompt } from "@/lib/academic/prompt-builder";
import { retrieveReferences } from "@/lib/academic/reference-retriever";
import { validateOutput } from "@/lib/academic/output-validator";
import { type ReferenceRecord } from "@/lib/academic/reference-retriever";
import { loadPreferenceInstruction } from "@/lib/preference-prompt";
import { shouldUseOpenAlexOnly, searchOpenAlex } from "@/lib/academic/source-search";
import type { Project } from "@/lib/types";

function rulesToResolved(rules: ReturnType<typeof getChapterRules>) {
  return rules.map((rule) => ({
    id: rule.id,
    source: "default" as const,
    severity: rule.severity,
    text: rule.instruction,
    locked: rule.severity === "locked",
  }));
}

export async function POST(request: NextRequest) {
  try {
    const { supabase, user } = await getRouteAuth(request);
    if (!user) {
      return NextResponse.json({ error: "Sesi login tidak ditemukan" }, { status: 401 });
    }
    const prefsInstruction = await loadPreferenceInstruction(supabase, user.id);

    const body = await request.json();
    const projectId = body?.projectId;
    const chapterTitle = cleanText(body?.chapterTitle, 300);
    const subchapterTitle = cleanText(body?.subchapterTitle, 300);
    const promptText = cleanText(body?.prompt, 8000);
    
    if (!chapterTitle || !subchapterTitle || !promptText) {
      return NextResponse.json({ error: "Kolom wajib diisi" }, { status: 400 });
    }

    let project: Project | null = null;
    if (isUuid(projectId)) {
      const { data } = await supabase
        .from("projects")
        .select("*, chapters(*)")
        .eq("id", projectId)
        .single();
      project = data;
    }

    // Resolve provider type for source search
    const { data: activeProv } = await supabase
      .from("user_api_providers")
      .select("provider_type")
      .eq("user_id", user.id)
      .eq("is_active", true)
      .order("priority", { ascending: true })
      .limit(1)
      .maybeSingle();
    
    const providerType = activeProv?.provider_type || "gemini";

    // References retrieval
    let dbRefs: ReferenceRecord[] = [];
    if (project) {
      const { data } = await supabase
        .from("project_references")
        .select("*")
        .eq("project_id", project.id);
      dbRefs = data || [];
    }

    const minYear = Number(project?.ref_settings?.minYear ?? 2015);
    const selectedRefs = retrieveReferences({
      references: dbRefs,
      chapterTitle,
      subchapterTitle,
      prompt: promptText,
      minYear,
    });

    // Handle source search if openai_compatible
    let externalContext = "";
    if (shouldUseOpenAlexOnly(providerType)) {
      const openAlex = await searchOpenAlex(`${chapterTitle} ${subchapterTitle} ${promptText}`, { limit: 3 });
      if (openAlex.length > 0) {
        externalContext = "\n\nReferensi Tambahan (OpenAlex):\n" + openAlex.map((r) => `- ${r.title} (${r.year})`).join("\n");
      }
    }

    const methodProfile = getMethodProfile(project?.method || body?.method);
    const chapterNumber = parseInt(chapterTitle.match(/\d+/)?.[0] || "1");

    const chapterRules = rulesToResolved(getChapterRules({
      chapterNumber,
      subchapterTitle,
      method: methodProfile,
      hasData: Boolean(project?.initial_data_text || project?.initial_data_file_url),
    }));

    const bundle = buildPrompt({
      project: project || ({} as Project),
      chapterNumber,
      chapterTitle,
      subchapterTitle,
      prompt: promptText + externalContext,
      action: "generate_content",
      method: methodProfile,
      hasData: Boolean(project?.initial_data_text || project?.initial_data_file_url),
      references: selectedRefs,
      rules: chapterRules,
    });

    const result = await runAiGeneration({
      supabase,
      userId: user.id,
      systemInstruction: `${prefsInstruction}\n\n${bundle.systemInstruction}`,
      prompt: bundle.userPrompt,
    });

    const validated = validateOutput({
      text: result.text,
      usedReferences: selectedRefs,
      minYear,
    });

    return NextResponse.json({ 
      text: validated.cleanedText,
      warnings: validated.warnings,
      stats: validated.stats,
      activeProvider: result.activeProvider,
      usedModel: result.usedModel,
    });
  } catch (error: unknown) {
    console.error("AI Generate error:", error instanceof Error ? error.message : String(error));
    return NextResponse.json({ error: error instanceof Error ? error.message : String(error) || "Gagal menghasilkan teks akademik" }, { status: 502 });
  }
}