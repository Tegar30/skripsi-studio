import { NextResponse, type NextRequest } from "next/server";
import { getAiClient, AI_MODEL, getMethodProfile } from "@/lib/ai-client";
import { getRouteAuth } from "@/lib/supabase";
import { cleanText, isUuid } from "@/lib/server-validation";
import { getChapterRules } from "@/lib/academic/chapter-rules";
import { buildPrompt } from "@/lib/academic/prompt-builder";
import { retrieveReferences } from "@/lib/academic/reference-retriever";
import { validateOutput } from "@/lib/academic/output-validator";
import type { Project, WritingGuideline } from "@/lib/types";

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

    const body = await request.json();
    const projectId = body?.projectId;
    const chapterTitle = cleanText(body?.chapterTitle, 300);
    const subchapterTitle = cleanText(body?.subchapterTitle, 300);
    const promptText = cleanText(body?.prompt, 8000);
    
    if (!chapterTitle || !subchapterTitle || !promptText) {
      return NextResponse.json({ error: "Kolom wajib diisi" }, { status: 400 });
    }

    // Load project data for context
    let project: Project | null = null;
    if (isUuid(projectId)) {
      const { data } = await supabase
        .from("projects")
        .select("*, chapters(*)")
        .eq("id", projectId)
        .single();
      project = data;
    }

    const methodProfile = getMethodProfile(project?.method || body?.method);
    const chapterNumber = parseInt(chapterTitle.match(/\d+/)?.[0] || "1");
    
    // Load references from DB
    let dbRefs: any[] = [];
    if (project) {
      const { data } = await supabase
        .from("project_references")
        .select("*")
        .eq("project_id", project.id);
      dbRefs = data || [];
    }

    const minYear = project?.ref_settings?.minYear || 2015;
    const selectedRefs = retrieveReferences({
      references: dbRefs,
      chapterTitle,
      subchapterTitle,
      prompt: promptText,
      minYear,
    });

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
      prompt: promptText,
      action: "generate_content",
      method: methodProfile,
      hasData: Boolean(project?.initial_data_text || project?.initial_data_file_url),
      references: selectedRefs,
      rules: chapterRules,
    });

    const response = await getAiClient().models.generateContent({
      model: AI_MODEL,
      contents: `${bundle.systemInstruction}\n\n${bundle.userPrompt}`,
    });

    const rawText = response.text || "";
    const validated = validateOutput({
      text: rawText,
      usedReferences: selectedRefs,
      minYear,
    });

    return NextResponse.json({ 
      text: validated.cleanedText,
      warnings: validated.warnings,
      stats: validated.stats
    });
  } catch (error) {
    console.error("AI Generate error:", error);
    return NextResponse.json({ error: "Gagal menghasilkan teks akademik" }, { status: 502 });
  }
}