export type ProviderType = "gemini" | "openai_compatible";

export interface ProviderModel {
  id: string;
  enabled: boolean;
}

export interface ApiProvider {
  id: string;
  label: string;
  provider_type: ProviderType;
  preset: string | null;
  base_url: string | null;
  api_key: string;
  models: ProviderModel[];
  is_active: boolean;
  priority: number;
  enable_grounding: boolean;
}

export interface PublicApiProvider extends Omit<ApiProvider, "api_key"> {
  api_key_masked: string;
}

export interface AccountSettings {
  full_name: string;
  nim: string;
  university_name: string;
  faculty: string;
  major: string;
  citation_style: string;
  layout_preferences?: unknown;
  writing_style_prompts?: unknown;
}

export interface ProviderPreset {
  id: string;
  label: string;
  providerType: ProviderType;
  baseUrl: string;
  models: string[];
}

export const CITATION_STYLES = [
  "APA 7",
  "IEEE",
  "Chicago",
  "Turabian",
] as const;

export const PROVIDER_PRESETS: ProviderPreset[] = [
  {
    id: "google_gemini",
    label: "Google Gemini",
    providerType: "gemini",
    baseUrl: "",
    models: ["gemini-4-hydrogen", "gemini-3.8-flash", "gemini-3.5-flash-lite"],
  },
  {
    id: "openrouter",
    label: "OpenRouter",
    providerType: "openai_compatible",
    baseUrl: "https://openrouter.ai/api/v1",
    models: [
      "openai/gpt-4o-mini",
      "anthropic/claude-3.5-sonnet",
      "google/gemini-2.0-flash-001",
    ],
  },
  {
    id: "groq",
    label: "Groq",
    providerType: "openai_compatible",
    baseUrl: "https://api.groq.com/openai/v1",
    models: ["llama-3.3-70b-versatile", "llama-3.1-8b-instant"],
  },
  {
    id: "cerebras",
    label: "Cerebras",
    providerType: "openai_compatible",
    baseUrl: "https://api.cerebras.ai/v1",
    models: ["llama-3.3-70b", "llama3.1-8b"],
  },
  {
    id: "deepseek",
    label: "DeepSeek",
    providerType: "openai_compatible",
    baseUrl: "https://api.deepseek.com/v1",
    models: ["deepseek-chat", "deepseek-reasoner"],
  },
  {
    id: "custom",
    label: "Custom OpenAI-Compatible",
    providerType: "openai_compatible",
    baseUrl: "",
    models: [],
  },
];

export function maskApiKey(key: string): string {
  const trimmed = key.trim();
  if (trimmed.length <= 8) return "••••";
  return `${trimmed.slice(0, 4)}...${trimmed.slice(-4)}`;
}

export function isProviderType(value: unknown): value is ProviderType {
  return value === "gemini" || value === "openai_compatible";
}

/**
 * Grounding hanya untuk Gemini dan hanya bila eksplisit true.
 * Nilai non-boolean / provider non-Gemini selalu false.
 */
export function resolveEnableGrounding(
  value: unknown,
  providerType: ProviderType
): boolean {
  return providerType === "gemini" && value === true;
}

export function parseProviderModels(value: unknown): ProviderModel[] {
  if (!Array.isArray(value)) return [];
  const models: ProviderModel[] = [];
  for (const entry of value) {
    if (typeof entry === "string" && entry.trim()) {
      models.push({ id: entry.trim(), enabled: true });
    } else if (entry && typeof entry === "object") {
      const raw = entry as Record<string, unknown>;
      const id = typeof raw.id === "string" ? raw.id.trim() : "";
      if (id) models.push({ id, enabled: raw.enabled !== false });
    }
  }
  return models;
}

export function toPublicProvider(provider: ApiProvider): PublicApiProvider {
  const { api_key, ...rest } = provider;
  return { ...rest, api_key_masked: maskApiKey(api_key) };
}

export function parseAccountSettings(value: unknown): AccountSettings {
  const raw = (value && typeof value === "object" ? value : {}) as Record<
    string,
    unknown
  >;
  const read = (key: string) =>
    typeof raw[key] === "string" ? (raw[key] as string) : "";
  return {
    full_name: read("full_name"),
    nim: read("nim"),
    university_name: read("university_name"),
    faculty: read("faculty"),
    major: read("major"),
    citation_style: read("citation_style") || "APA 7th",
    layout_preferences: raw.layout_preferences,
    writing_style_prompts: raw.writing_style_prompts,
  };
}
