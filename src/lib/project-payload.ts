import { assertSafeExternalUrl, isUuid } from "./server-validation";

const VALID_STAGES = new Set(["pra_proposal", "proposal", "full"]);

export function sanitizeStage(value: unknown): string {
  return typeof value === "string" && VALID_STAGES.has(value) ? value : "proposal";
}

export function sanitizeLogoUrl(value: unknown): string | null {
  if (typeof value !== "string" || !value.trim()) return null;
  const trimmed = value.trim();
  if (/^data:image\/(?:png|jpeg|jpg|webp);base64,/i.test(trimmed)) return trimmed;
  try {
    return assertSafeExternalUrl(trimmed).toString();
  } catch {
    return null;
  }
}

export function buildProjectUpdatePayload(projectPayload: Record<string, unknown>) {
  const stage = sanitizeStage(projectPayload.stage);
  return {
    title: projectPayload.title,
    research_type: projectPayload.research_type,
    method: projectPayload.method,
    stage,
    custom_outline: projectPayload.custom_outline ?? null,
    student_name: projectPayload.student_name ?? "",
    student_nim: projectPayload.student_nim ?? "",
    university_name: projectPayload.university_name ?? "",
    major: projectPayload.major ?? "",
    faculty: projectPayload.faculty ?? "",
    logo_url: sanitizeLogoUrl(projectPayload.logo_url),
    citation_style: projectPayload.citation_style ?? "APA 7th",
    initial_data_text: projectPayload.initial_data_text ?? "",
    ref_settings: projectPayload.ref_settings ?? {},
    research_blueprint: projectPayload.research_blueprint ?? null,
    layout_preferences: projectPayload.layout_preferences ?? {},
    writing_style_prompts: projectPayload.writing_style_prompts ?? {},
    updated_at: new Date().toISOString(),
  };
}

export function buildProjectInsertPayload(
  userId: string,
  projectPayload: Record<string, unknown>
) {
  const guidelineId =
    typeof projectPayload.guideline_id === "string" && isUuid(projectPayload.guideline_id)
      ? projectPayload.guideline_id
      : null;

  return {
    user_id: userId,
    guideline_id: guidelineId,
    ...buildProjectUpdatePayload(projectPayload),
  };
}
