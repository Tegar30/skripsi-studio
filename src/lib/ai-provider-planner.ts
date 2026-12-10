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
}

export interface PlannedCandidate {
  label: string;
  type: ProviderType;
  baseUrl: string | null;
  apiKey: string;
  model: string;
}

/**
 * Pure provider candidate planner: sorts, deduplicates, and returns ordered list.
 * Zero I/O, fully deterministic, testable via seam.
 */
export function planProviderCandidates(params: {
  userProviders: ProviderCandidate[];
  browsingProviderId: string | null;
  useGoogleSearch: boolean;
  envGeminiKey?: string;
  envGeminiModel?: string;
}): PlannedCandidate[] {
  const {
    userProviders,
    browsingProviderId,
    useGoogleSearch,
    envGeminiKey,
    envGeminiModel,
  } = params;

  const orderedProviders = [...userProviders].sort((a, b) => {
    if (useGoogleSearch) {
      // Grounding hanya tersedia di Gemini: browsing provider → Gemini → lain.
      const rank = (p: ProviderCandidate) =>
        p.id === browsingProviderId ? 0 : p.provider_type === "gemini" ? 1 : 2;
      return rank(a) - rank(b);
    }
    // Tanpa grounding: provider non-Gemini didahulukan, Gemini jadi fallback.
    const rank = (p: ProviderCandidate) =>
      p.provider_type === "gemini" ? 1 : 0;
    const diff = rank(a) - rank(b);
    if (diff !== 0) return diff;
    return a.id === browsingProviderId
      ? -1
      : b.id === browsingProviderId
        ? 1
        : 0;
  });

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
    for (const mId of enabledModels) {
      pushCandidate({
        label: p.label,
        type: p.provider_type,
        baseUrl: p.base_url,
        apiKey: p.api_key,
        model: mId,
      });
    }
  }

  // Fallback env key
  if (candidates.length === 0 && envGeminiKey) {
    const envModel = envGeminiModel
      ? normalizeGeminiModel(envGeminiModel)
      : undefined;
    const modelsToTry = envModel
      ? [envModel, ...DEFAULT_GEMINI_MODELS.filter((m) => m !== envModel)]
      : DEFAULT_GEMINI_MODELS;

    for (const mId of modelsToTry) {
      pushCandidate({
        label: "Google Gemini (Bawaan)",
        type: "gemini",
        baseUrl: null,
        apiKey: envGeminiKey,
        model: mId,
      });
    }
  }

  return candidates;
}
