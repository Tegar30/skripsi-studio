import { assertSafeExternalUrl, cleanText } from "./server-validation";
import { decryptApiKey, encryptApiKeyIfConfigured } from "./crypto-key";
import {
  isProviderType,
  maskApiKey,
  parseProviderModels,
  resolveEnableGrounding,
  toPublicProvider,
  type ProviderModel,
  type ProviderType,
} from "./account";

export interface ProviderRow {
  id: string;
  label: string;
  provider_type: string;
  preset: string | null;
  base_url: string | null;
  api_key: string;
  models: unknown;
  is_active: boolean;
  priority: number;
  enable_grounding: boolean;
}

export function serializeProviderRow(row: ProviderRow, secretHex?: string) {
  let plainKey = "";
  try {
    plainKey = decryptApiKey(row.api_key || "", secretHex);
  } catch {
    plainKey = "";
  }
  const pub = toPublicProvider({
    id: row.id,
    label: row.label,
    provider_type: row.provider_type as ProviderType,
    preset: row.preset,
    base_url: row.base_url,
    api_key: plainKey,
    models: parseProviderModels(row.models),
    is_active: row.is_active,
    priority: row.priority,
    enable_grounding: resolveEnableGrounding(
      row.enable_grounding,
      row.provider_type as ProviderType
    ),
  });
  return {
    ...pub,
    api_key_masked: maskApiKey(plainKey),
    has_api_key: Boolean(plainKey),
  };
}

export type ProviderCreateValidationResult =
  | {
      ok: true;
      data: {
        label: string;
        provider_type: ProviderType;
        preset: string | null;
        base_url: string | null;
        api_key: string;
        models: ProviderModel[];
        enable_grounding: boolean;
      };
    }
  | { ok: false; error: string; status: 400 };

export function validateProviderCreateInput(
  body: Record<string, unknown>,
  secretHex?: string
): ProviderCreateValidationResult {
  const label = cleanText(body.label, 100);
  const providerType = body.provider_type;
  const preset = cleanText(body.preset, 50);
  const rawBaseUrl = cleanText(body.base_url, 500);
  const apiKey = cleanText(body.api_key, 500);
  const models = parseProviderModels(body.models);

  if (!label || !isProviderType(providerType)) {
    return {
      ok: false,
      error: "Label dan tipe penyedia wajib valid",
      status: 400,
    };
  }

  if (
    body.enable_grounding !== undefined &&
    typeof body.enable_grounding !== "boolean"
  ) {
    return {
      ok: false,
      error: "enable_grounding harus berupa boolean",
      status: 400,
    };
  }

  let safeBaseUrl: string | null = null;
  if (rawBaseUrl) {
    try {
      safeBaseUrl = assertSafeExternalUrl(rawBaseUrl);
    } catch (e) {
      return { ok: false, error: (e as Error).message, status: 400 };
    }
  }

  return {
    ok: true,
    data: {
      label,
      provider_type: providerType,
      preset: preset || null,
      base_url: safeBaseUrl,
      api_key: encryptApiKeyIfConfigured(apiKey, secretHex),
      models,
      enable_grounding: resolveEnableGrounding(
        body.enable_grounding,
        providerType
      ),
    },
  };
}
