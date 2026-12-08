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

export const DEFAULT_GEMINI_MODELS = [
  "gemini-3.5-flash-lite",
  "gemini-3.5-flash",
  "gemini-3-flash",
];

export function normalizeGeminiModel(model: string): string {
  const trimmed = model.trim();
  if (
    trimmed === "gemini-2.5-flash-lite" ||
    trimmed === "models/gemini-2.5-flash-lite"
  ) {
    return "gemini-3.5-flash-lite";
  }
  return trimmed;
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
    .select(
      "id, label, provider_type, base_url, api_key, models, is_active, priority"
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
  }));
}

const AI_TIMEOUT_MS = 180_000;

async function executeGeminiCall(
  apiKey: string,
  model: string,
  prompt: string,
  systemInstruction?: string,
  useGoogleSearch?: boolean
): Promise<{ text: string; groundingSources: GroundingSource[] }> {
  const client = new GoogleGenAI({ apiKey });
  const baseConfig = {
    ...(systemInstruction ? { systemInstruction } : {}),
    abortSignal: AbortSignal.timeout(AI_TIMEOUT_MS),
  };
  let response;
  try {
    response = await client.models.generateContent({
      model,
      contents: prompt,
      config: useGoogleSearch
        ? { ...baseConfig, tools: [{ googleSearch: {} }] }
        : baseConfig,
    });
  } catch (err) {
    if (!useGoogleSearch) throw err;
    const msg = err instanceof Error ? err.message : String(err);
    const isToolUnsupported =
      /tool|grounding|google_?search|not supported|unsupported/i.test(msg);
    if (!isToolUnsupported) {
      throw err;
    }
    response = await client.models.generateContent({
      model,
      contents: prompt,
      config: {
        ...(systemInstruction ? { systemInstruction } : {}),
        abortSignal: AbortSignal.timeout(AI_TIMEOUT_MS),
      },
    });
  }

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

  return { text: response.text || "", groundingSources };
}

async function executeOpenAiCompatibleCall(
  baseUrl: string,
  apiKey: string,
  model: string,
  prompt: string,
  systemInstruction?: string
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
    signal: AbortSignal.timeout(AI_TIMEOUT_MS),
    body: JSON.stringify({
      model,
      messages,
      temperature: 0.7,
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

export async function runAiGeneration(options: {
  supabase: SupabaseClient;
  userId: string;
  prompt: string;
  systemInstruction?: string;
  useGoogleSearch?: boolean;
}): Promise<AiRunResult> {
  const { supabase, userId, prompt, systemInstruction, useGoogleSearch } =
    options;
  const userProviders = await getUserProviders(supabase, userId);

  const candidates: Array<{
    label: string;
    type: ProviderType;
    baseUrl: string | null;
    apiKey: string;
    model: string;
  }> = [];

  const seen = new Set<string>();
  const pushCandidate = (c: {
    label: string;
    type: ProviderType;
    baseUrl: string | null;
    apiKey: string;
    model: string;
  }) => {
    const model = c.type === "gemini" ? normalizeGeminiModel(c.model) : c.model;
    const key = `${c.type}|${c.baseUrl ?? ""}|${c.apiKey}|${model}`;
    if (seen.has(key)) return;
    seen.add(key);
    candidates.push({ ...c, model });
  };

  if (userProviders.length > 0) {
    for (const p of userProviders) {
      let plainKey = "";
      try {
        plainKey = decryptApiKey(p.api_key || "").trim();
      } catch {
        continue;
      }
      if (!plainKey) continue;
      const enabledModels = p.models.filter((m) => m.enabled).map((m) => m.id);
      if (enabledModels.length === 0) continue;
      for (const mId of enabledModels) {
        pushCandidate({
          label: p.label,
          type: p.provider_type,
          baseUrl: p.base_url,
          apiKey: plainKey,
          model: mId,
        });
      }
    }
  }

  // Cadangan opsional dari environment server jika pengguna belum mengisi kunci manual
  const envKey = process.env.GEMINI_API_KEY?.trim();
  if (candidates.length === 0 && envKey) {
    const envModel = process.env.GEMINI_MODEL
      ? normalizeGeminiModel(process.env.GEMINI_MODEL)
      : undefined;
    const modelsToTry = envModel
      ? [envModel, ...DEFAULT_GEMINI_MODELS.filter((m) => m !== envModel)]
      : DEFAULT_GEMINI_MODELS;

    for (const mId of modelsToTry) {
      pushCandidate({
        label: "Google Gemini (Bawaan)",
        type: "gemini",
        baseUrl: null,
        apiKey: envKey,
        model: mId,
      });
    }
  }

  if (candidates.length === 0) {
    const err = new Error(
      "Gemini API Key belum diisi. Silakan masukkan API key kamu di menu Pengaturan."
    );
    (err as Error & { status?: number }).status = 400;
    throw err;
  }

  const attemptErrors: string[] = [];

  for (const candidate of candidates) {
    try {
      let text = "";
      let groundingSources: GroundingSource[] = [];
      if (candidate.type === "gemini") {
        const res = await executeGeminiCall(
          candidate.apiKey,
          candidate.model,
          prompt,
          systemInstruction,
          useGoogleSearch
        );
        text = res.text;
        groundingSources = res.groundingSources;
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
