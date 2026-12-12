import { GoogleGenAI } from "@google/genai";
import { type SupabaseClient } from "@supabase/supabase-js";
import {
  METHOD_PROFILES,
  normalizeMethodId,
  getMethodProfile,
  type MethodId,
} from "./academic/methods";
import { ProviderModel, ProviderType, parseProviderModels } from "./account";
import { decryptApiKey } from "./crypto-key";
import { assertSafeExternalUrlWithDns } from "./server-ssrf";
import {
  planProviderCandidates,
  type PlannedCandidate,
} from "./ai-provider-planner";

// ponytail: model gratis Gemini (per pengguna, 2026); urutan = prioritas fallback env. Perbarui bila daftar gratis berubah.
export const DEFAULT_GEMINI_MODELS = [
  "gemini-4-hydrogen",
  "gemini-3.8-flash",
  "gemini-3.5-flash-lite",
];

export function normalizeGeminiModel(model: string): string {
  return model.trim();
}

export interface GroundingSource {
  title: string;
  url: string;
}

export interface AiRunResult {
  text: string;
  activeProvider: string;
  providerType: ProviderType;
  usedModel: string;
  groundingSources?: GroundingSource[];
  groundingUsed?: boolean;
  notice?: string;
}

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

export async function getUserProviders(
  supabase: SupabaseClient,
  userId: string
): Promise<ProviderCandidate[]> {
  const { data, error } = await supabase
    .from("user_api_providers")
    .select(
      "id, label, provider_type, base_url, api_key, models, is_active, priority, enable_grounding"
    )
    .eq("user_id", userId)
    .eq("is_active", true)
    .order("priority", { ascending: true });

  if (error || !data || data.length === 0) {
    return [];
  }

  return data.map((p) => ({
    id: p.id,
    label: p.label,
    provider_type: p.provider_type as ProviderType,
    base_url: p.base_url,
    api_key: p.api_key,
    models: parseProviderModels(p.models),
    priority: p.priority,
    enable_grounding: p.enable_grounding === true,
  }));
}

const AI_TIMEOUT_MS = 110_000;
const GROUNDING_ATTEMPT_TIMEOUT_MS = 60_000;
const GROUNDING_FALLBACK_TIMEOUT_MS = 50_000;

export const GROUNDING_FALLBACK_NOTICE =
  "Pencarian internet tidak tersedia; naskah dibuat tanpa grounding web. Periksa referensi sebelum dipakai.";

export function shouldRetryWithoutGrounding(message: string): boolean {
  return /kuota|429|quota|RESOURCE_EXHAUSTED|grounding|google_?search|\btool\b|not supported|unsupported|timeout|aborted/i.test(
    message
  );
}

/**
 * Grounding efektif = request mengizinkan DAN kandidat Gemini DAN flag baris
 * true DAN env bukan "false". Hanya nilai eksplisit "false" mematikan global.
 */
export function resolveEffectiveGrounding(params: {
  requestAllows: boolean;
  candidateType: ProviderType;
  candidateFlag: boolean;
  envValue: string | undefined;
}): boolean {
  const { requestAllows, candidateType, candidateFlag, envValue } = params;
  return (
    requestAllows &&
    candidateType === "gemini" &&
    candidateFlag === true &&
    envValue !== "false"
  );
}

export async function withGroundingFallback<T>(
  run: (useSearch: boolean, timeoutMs: number) => Promise<T>,
  grounded: boolean,
  timeoutMs = AI_TIMEOUT_MS
): Promise<{ result: T; groundingUsed: boolean }> {
  if (!grounded) {
    return { result: await run(false, timeoutMs), groundingUsed: false };
  }
  try {
    return {
      result: await run(true, GROUNDING_ATTEMPT_TIMEOUT_MS),
      groundingUsed: true,
    };
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    if (!shouldRetryWithoutGrounding(message)) throw err;
    return {
      result: await run(false, GROUNDING_FALLBACK_TIMEOUT_MS),
      groundingUsed: false,
    };
  }
}

export function mergeAiNotices(
  warnings: string[],
  notices: string[]
): string[] {
  const merged = [...warnings];
  for (const notice of notices) {
    const text = notice.trim();
    if (text && !merged.includes(text)) merged.push(text);
  }
  return merged;
}

async function executeGeminiCall(
  apiKey: string,
  model: string,
  prompt: string,
  systemInstruction?: string,
  useGoogleSearch?: boolean,
  temperature?: number,
  timeoutMs: number = AI_TIMEOUT_MS
): Promise<{
  text: string;
  groundingSources: GroundingSource[];
  groundingUsed: boolean;
}> {
  const client = new GoogleGenAI({ apiKey });
  const baseConfig = {
    ...(systemInstruction ? { systemInstruction } : {}),
    ...(temperature !== undefined ? { temperature } : {}),
    abortSignal: AbortSignal.timeout(timeoutMs),
  };
  // Satu panggilan; retry tanpa tools ditangani withGroundingFallback (bukan di sini).
  const response = await client.models.generateContent({
    model,
    contents: prompt,
    config: useGoogleSearch
      ? { ...baseConfig, tools: [{ googleSearch: {} }] }
      : baseConfig,
  });

  const groundingSources: GroundingSource[] = [];
  const candidates = (
    response as unknown as {
      candidates?: Array<{
        groundingMetadata?: {
          groundingChunks?: Array<{ web?: { uri?: string; title?: string } }>;
        };
      }>;
    }
  ).candidates;
  const chunks = candidates?.[0]?.groundingMetadata?.groundingChunks ?? [];
  for (const chunk of chunks) {
    const uri = chunk?.web?.uri;
    const title = chunk?.web?.title;
    if (uri && typeof uri === "string") {
      groundingSources.push({ title: title || uri, url: uri });
    }
  }

  return {
    text: response.text || "",
    groundingSources,
    groundingUsed: Boolean(useGoogleSearch),
  };
}

async function executeOpenAiCompatibleCall(
  baseUrl: string,
  apiKey: string,
  model: string,
  prompt: string,
  systemInstruction?: string,
  temperature?: number,
  timeoutMs = AI_TIMEOUT_MS
): Promise<string> {
  const safeBase = (await assertSafeExternalUrlWithDns(baseUrl)).replace(
    /\/+$/,
    ""
  );
  const url = `${safeBase}/chat/completions`;
  const messages = [];

  if (systemInstruction) {
    messages.push({ role: "system", content: systemInstruction });
  }
  messages.push({ role: "user", content: prompt });

  const headers: Record<string, string> = {
    "Content-Type": "application/json",
  };
  if (apiKey) {
    headers["Authorization"] = `Bearer ${apiKey}`;
  }

  const response = await fetch(url, {
    method: "POST",
    headers,
    redirect: "error",
    signal: AbortSignal.timeout(timeoutMs),
    body: JSON.stringify({
      model,
      messages,
      temperature: temperature ?? 0.5,
    }),
  });

  if (!response.ok) {
    const errorText = await response.text().catch(() => "");
    const err = new Error(
      `HTTP ${response.status}: ${errorText || response.statusText}`
    );
    (err as unknown as Record<string, unknown>).status = response.status;
    throw err;
  }

  const json = (await response.json()) as {
    choices?: { message?: { content?: string } }[];
  };
  return json.choices?.[0]?.message?.content || "";
}

export async function getBrowsingProviderId(
  supabase: SupabaseClient,
  userId: string
): Promise<string | null> {
  try {
    const { data, error } = await supabase
      .from("user_account_settings")
      .select("layout_preferences")
      .eq("user_id", userId)
      .maybeSingle();
    if (error || !data) return null;
    const prefs = data.layout_preferences as Record<string, unknown> | null;
    const id = prefs?.browsing_provider_id;
    return typeof id === "string" && id.trim() ? id.trim() : null;
  } catch {
    return null;
  }
}

export async function runAiGeneration(options: {
  supabase: SupabaseClient;
  userId: string;
  prompt: string;
  systemInstruction?: string;
  useGoogleSearch?: boolean;
  temperature?: number;
  timeoutMs?: number;
}): Promise<AiRunResult> {
  const {
    supabase,
    userId,
    prompt,
    systemInstruction,
    useGoogleSearch,
    temperature,
    timeoutMs = AI_TIMEOUT_MS,
  } = options;
  const [userProviders, browsingProviderId] = await Promise.all([
    getUserProviders(supabase, userId),
    getBrowsingProviderId(supabase, userId),
  ]);

  const planned = planProviderCandidates({
    userProviders,
    browsingProviderId,
    useGoogleSearch: useGoogleSearch ?? false,
    envGeminiKey: process.env.GEMINI_API_KEY?.trim(),
    envGeminiModel: process.env.GEMINI_MODEL?.trim(),
  });

  // Decrypt keys inline
  const candidates: PlannedCandidate[] = [];
  for (const p of planned) {
    let plainKey = p.apiKey;
    if (p.type !== "gemini" || p.label !== "Google Gemini (Bawaan)") {
      try {
        plainKey = decryptApiKey(p.apiKey).trim();
      } catch {
        continue;
      }
    }
    if (!plainKey) continue;
    candidates.push({ ...p, apiKey: plainKey });
  }

  if (candidates.length === 0) {
    const err = new Error(
      "Gemini API Key belum diisi. Silakan masukkan API key kamu di menu Pengaturan."
    );
    (err as Error & { status?: number }).status = 400;
    throw err;
  }

  const attemptErrors: string[] = [];
  const envGroundingValue = process.env.ENABLE_GEMINI_GROUNDING;

  for (const candidate of candidates) {
    const grounded = resolveEffectiveGrounding({
      requestAllows: Boolean(useGoogleSearch),
      candidateType: candidate.type,
      candidateFlag: candidate.enableGrounding,
      envValue: envGroundingValue,
    });
    try {
      let text = "";
      let groundingSources: GroundingSource[] = [];
      let groundingUsed = false;
      let groundingNotice = "";
      if (candidate.type === "gemini") {
        const attempt = await withGroundingFallback(
          async (search, timeoutMs) => {
            const res = await executeGeminiCall(
              candidate.apiKey,
              candidate.model,
              prompt,
              systemInstruction,
              search,
              temperature,
              timeoutMs
            );
            text = res.text;
            groundingSources = res.groundingSources;
            return res;
          },
          grounded,
          timeoutMs
        );
        groundingUsed = attempt.groundingUsed;
        if (grounded && !attempt.groundingUsed && attempt.result.text.trim()) {
          groundingNotice = GROUNDING_FALLBACK_NOTICE;
        }
      } else {
        if (!candidate.baseUrl) {
          throw new Error(
            `base_url tidak ditemukan untuk penyedia ${candidate.label}`
          );
        }
        text = await executeOpenAiCompatibleCall(
          candidate.baseUrl,
          candidate.apiKey,
          candidate.model,
          prompt,
          systemInstruction,
          temperature,
          timeoutMs
        );
      }

      return {
        text,
        activeProvider: candidate.label,
        providerType: candidate.type,
        usedModel: candidate.model,
        groundingSources,
        groundingUsed,
        ...(groundingNotice ? { notice: groundingNotice } : {}),
      };
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : String(err);
      attemptErrors.push(`${candidate.model}: ${message}`);
      console.warn(
        `AI provider attempt failed (${candidate.label} - ${candidate.model}):`,
        message
      );
      // Auto-fallback rotation continue
    }
  }

  throw new Error(
    `Semua penyedia API AI gagal merespons. Detail: ${attemptErrors.join(" | ")}`
  );
}

export { METHOD_PROFILES, normalizeMethodId, getMethodProfile, type MethodId };

import type { ParagraphSystemInstruction } from "./writing-rules";

export function runParagraphAiGeneration(
  params: Omit<Parameters<typeof runAiGeneration>[0], "systemInstruction"> & {
    systemInstruction: ParagraphSystemInstruction;
  }
) {
  return runAiGeneration(params);
}
