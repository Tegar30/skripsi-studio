import { ProviderModel, ProviderType } from "./account";
import { normalizeGeminiModel, DEFAULT_GEMINI_MODELS } from "./ai-client";

export interface ProviderCandidate {
  id: string;
  label: string;
  provider_type: ProviderType;
  base_url: string | null;
  api_key: string;
  models: ProviderModel[];
  priority: number;
  enable_grounding: boolean;
}

export interface PlannedCandidate {
  providerId: string;
  label: string;
  type: ProviderType;
  baseUrl: string | null;
  apiKey: string;
  model: string;
  enableGrounding: boolean;
}

/**
 * Pure provider candidate planner: sorts, deduplicates, and returns ordered list.
 * Non-Gemini providers always come first; grounding or legacy browsing flags
 * never reorder candidates. Zero I/O, fully deterministic, testable via seam.
 */
export function planProviderCandidates(params: {
  userProviders: ProviderCandidate[];
  browsingProviderId: string | null;
  useGoogleSearch: boolean;
  envGeminiKey?: string;
  envGeminiModel?: string;
}): PlannedCandidate[] {
  const { userProviders, envGeminiKey, envGeminiModel } = params;

  const ranked = (provider: ProviderCandidate) =>
    provider.provider_type === "gemini" ? 1 : 0;
  // Stable sort: input already ordered by priority; Gemini becomes fallback.
  const orderedProviders = [...userProviders].sort(
    (a, b) => ranked(a) - ranked(b)
  );

  const candidates: PlannedCandidate[] = [];
  const seen = new Set<string>();

  const pushCandidate = (c: PlannedCandidate) => {
    const model = c.type === "gemini" ? normalizeGeminiModel(c.model) : c.model;
    const key = `${c.type}|${c.baseUrl ?? ""}|${c.apiKey}|${model}`;
    if (seen.has(key)) return;
    seen.add(key);
    candidates.push({ ...c, model });
  };

  for (const p of orderedProviders) {
    if (!p.api_key.trim()) continue;
    const enabledModels = p.models.filter((m) => m.enabled).map((m) => m.id);
    if (enabledModels.length === 0) continue;
    const enableGrounding =
      p.provider_type === "gemini" && p.enable_grounding === true;
    for (const mId of enabledModels) {
      pushCandidate({
        providerId: p.id,
        label: p.label,
        type: p.provider_type,
        baseUrl: p.base_url,
        apiKey: p.api_key,
        model: mId,
        enableGrounding,
      });
    }
  }

  // Fallback env key: tidak pernah membawa grounding karena bukan baris provider.
  if (candidates.length === 0 && envGeminiKey) {
    const envModel = envGeminiModel
      ? normalizeGeminiModel(envGeminiModel)
      : undefined;
    const modelsToTry = envModel
      ? [envModel, ...DEFAULT_GEMINI_MODELS.filter((m) => m !== envModel)]
      : DEFAULT_GEMINI_MODELS;

    for (const mId of modelsToTry) {
      pushCandidate({
        providerId: "env",
        label: "Google Gemini (Bawaan)",
        type: "gemini",
        baseUrl: null,
        apiKey: envGeminiKey,
        model: mId,
        enableGrounding: false,
      });
    }
  }

  return candidates;
}
