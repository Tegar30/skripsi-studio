import { GoogleGenAI } from "@google/genai";
import { type SupabaseClient } from "@supabase/supabase-js";
import { METHOD_PROFILES, normalizeMethodId, getMethodProfile, type MethodId } from "./academic/methods";
import { ProviderModel, ProviderType, parseProviderModels } from "./account";
export const AI_MODEL = process.env.GEMINI_MODEL || "gemini-3.5-flash-lite";
export const DEFAULT_GEMINI_MODELS = [
  "gemini-3.5-flash-lite",
  "gemini-3.5-flash",
  "gemini-3-flash",
  "gemini-2.5-flash-lite",
];

let fallbackClient: GoogleGenAI | null = null;

export function isAiConfigured(): boolean {
  return Boolean(process.env.GEMINI_API_KEY);
}

export function getAiClient(): GoogleGenAI {
  if (!process.env.GEMINI_API_KEY) {
    throw new Error("GEMINI_API_KEY belum dikonfigurasi");
  }
  fallbackClient ??= new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY });
  return fallbackClient;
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
}

export interface ProviderCandidate {
  id: string;
  label: string;
  provider_type: ProviderType;
  base_url: string | null;
  api_key: string;
  models: ProviderModel[];
  priority: number;
}

export async function getUserProviders(
  supabase: SupabaseClient,
  userId: string
): Promise<ProviderCandidate[]> {
  const { data, error } = await supabase
    .from("user_api_providers")
    .select("id, label, provider_type, base_url, api_key, models, is_active, priority")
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
  }));
}

async function executeGeminiCall(
  apiKey: string,
  model: string,
  prompt: string,
  systemInstruction?: string,
  useGoogleSearch?: boolean
): Promise<{ text: string; groundingSources: GroundingSource[] }> {
  const client = new GoogleGenAI({ apiKey });
  const contents = systemInstruction ? `${systemInstruction}\n\n${prompt}` : prompt;
  const response = await client.models.generateContent({
    model,
    contents,
    config: useGoogleSearch ? { tools: [{ googleSearch: {} }] } : undefined,
  });

  const groundingSources: GroundingSource[] = [];
  const candidates = (response as unknown as { candidates?: Array<{ groundingMetadata?: { groundingChunks?: Array<{ web?: { uri?: string; title?: string } }> } }> }).candidates;
  const chunks = candidates?.[0]?.groundingMetadata?.groundingChunks ?? [];
  for (const chunk of chunks) {
    const uri = chunk?.web?.uri;
    const title = chunk?.web?.title;
    if (uri && typeof uri === "string") {
      groundingSources.push({ title: title || uri, url: uri });
    }
  }

  return { text: response.text || "", groundingSources };
}

async function executeOpenAiCompatibleCall(
  baseUrl: string,
  apiKey: string,
  model: string,
  prompt: string,
  systemInstruction?: string
): Promise<string> {
  const cleanBase = baseUrl.replace(/\/+$/, "");
  const url = `${cleanBase}/chat/completions`;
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
    body: JSON.stringify({
      model,
      messages,
      temperature: 0.7,
    }),
  });

  if (!response.ok) {
    const errorText = await response.text().catch(() => "");
    const err = new Error(`HTTP ${response.status}: ${errorText || response.statusText}`);
    (err as unknown as Record<string, unknown>).status = response.status;
    throw err;
  }

  const json = (await response.json()) as { choices?: { message?: { content?: string } }[] };
  return json.choices?.[0]?.message?.content || "";
}

export async function runAiGeneration(options: {
  supabase: SupabaseClient;
  userId: string;
  prompt: string;
  systemInstruction?: string;
  useGoogleSearch?: boolean;
}): Promise<AiRunResult> {
  const { supabase, userId, prompt, systemInstruction, useGoogleSearch } = options;
  const userProviders = await getUserProviders(supabase, userId);

  const candidates: Array<{
    label: string;
    type: ProviderType;
    baseUrl: string | null;
    apiKey: string;
    model: string;
  }> = [];

  if (userProviders.length > 0) {
    for (const p of userProviders) {
      const enabledModels = p.models.filter((m) => m.enabled).map((m) => m.id);
      if (enabledModels.length === 0) continue;
      for (const mId of enabledModels) {
        candidates.push({
          label: p.label,
          type: p.provider_type,
          baseUrl: p.base_url,
          apiKey: p.api_key,
          model: mId,
        });
      }
    }
  }

  // Fallback to env GEMINI_API_KEY + DEFAULT_GEMINI_MODELS if no user candidates
  if (candidates.length === 0 && process.env.GEMINI_API_KEY) {
    const envKey = process.env.GEMINI_API_KEY;
    const envModel = process.env.GEMINI_MODEL;
    const modelsToTry = envModel
      ? [envModel, ...DEFAULT_GEMINI_MODELS.filter((m) => m !== envModel)]
      : DEFAULT_GEMINI_MODELS;

    for (const mId of modelsToTry) {
      candidates.push({
        label: "Google Gemini (Bawaan)",
        type: "gemini",
        baseUrl: null,
        apiKey: envKey,
        model: mId,
      });
    }
  }

  if (candidates.length === 0) {
    throw new Error("Kunci API AI belum dikonfigurasi pada akun maupun server.");
  }

  let lastError: unknown = null;

  for (const candidate of candidates) {
    try {
      let text = "";
      let groundingSources: GroundingSource[] = [];
      if (candidate.type === "gemini") {
        const res = await executeGeminiCall(candidate.apiKey, candidate.model, prompt, systemInstruction, useGoogleSearch);
        text = res.text;
        groundingSources = res.groundingSources;
      } else {
        if (!candidate.baseUrl) {
          throw new Error(`base_url tidak ditemukan untuk penyedia ${candidate.label}`);
        }
        text = await executeOpenAiCompatibleCall(
          candidate.baseUrl,
          candidate.apiKey,
          candidate.model,
          prompt,
          systemInstruction
        );
      }

      return {
        text,
        activeProvider: candidate.label,
        providerType: candidate.type,
        usedModel: candidate.model,
        groundingSources,
      };
    } catch (err: unknown) {
      lastError = err;
      const message = err instanceof Error ? err.message : String(err);
      console.warn(
        `AI provider attempt failed (${candidate.label} - ${candidate.model}):`,
        message
      );
      // Auto-fallback rotation continue
    }
  }

  const msg = lastError instanceof Error ? lastError.message : String(lastError);
  throw new Error(`Semua penyedia API AI gagal merespons. Kesalahan terakhir: ${msg}`);
}

export { METHOD_PROFILES, normalizeMethodId, getMethodProfile, type MethodId };