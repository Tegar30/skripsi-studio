import { NextResponse, type NextRequest } from "next/server";
import { getRouteAuth } from "@/lib/supabase";
import {
  assertSafeExternalUrl,
  cleanText,
  isUuid,
  parseJsonObject,
} from "@/lib/server-validation";
import { decryptApiKey, encryptApiKeyIfConfigured } from "@/lib/crypto-key";
import type { ProviderType } from "@/lib/account";
import {
  isProviderType,
  maskApiKey,
  parseProviderModels,
  toPublicProvider,
} from "@/lib/account";

function serializeProvider(row: {
  id: string;
  label: string;
  provider_type: string;
  preset: string | null;
  base_url: string | null;
  api_key: string;
  models: unknown;
  is_active: boolean;
  priority: number;
}) {
  let plainKey = "";
  try {
    plainKey = decryptApiKey(row.api_key || "");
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
  });
  return {
    ...pub,
    api_key_masked: maskApiKey(plainKey),
    has_api_key: Boolean(plainKey),
  };
}

export async function GET(request: NextRequest) {
  try {
    const { supabase, user } = await getRouteAuth(request);
    if (!user) {
      return NextResponse.json({ error: "Sesi login tidak ditemukan" }, { status: 401 });
    }

    const { data, error } = await supabase
      .from("user_api_providers")
      .select("id, label, provider_type, preset, base_url, api_key, models, is_active, priority")
      .eq("user_id", user.id)
      .order("priority", { ascending: true });

    if (error) throw error;

    const providers = (data || []).map(serializeProvider);
    return NextResponse.json({ providers });
  } catch (error) {
    console.error("Providers GET error:", error);
    return NextResponse.json({ error: "Gagal memuat daftar penyedia" }, { status: 502 });
  }
}

export async function POST(request: NextRequest) {
  try {
    const { supabase, user } = await getRouteAuth(request);
    if (!user) {
      return NextResponse.json({ error: "Sesi login tidak ditemukan" }, { status: 401 });
    }

    const body = await parseJsonObject(request);
    if (!body) {
      return NextResponse.json({ error: "Body JSON tidak valid" }, { status: 400 });
    }

    const label = cleanText(body.label, 100);
    const providerType = body.provider_type;
    const preset = cleanText(body.preset, 50);
    const rawBaseUrl = cleanText(body.base_url, 500);
    const apiKey = cleanText(body.api_key, 500);
    const models = parseProviderModels(body.models);

    if (!label || !isProviderType(providerType)) {
      return NextResponse.json({ error: "Label dan tipe penyedia wajib valid" }, { status: 400 });
    }

    let safeBaseUrl: string | null = null;
    if (rawBaseUrl) {
      try {
        safeBaseUrl = assertSafeExternalUrl(rawBaseUrl);
      } catch (e) {
        return NextResponse.json({ error: (e as Error).message }, { status: 400 });
      }
    }

    const { data: existing } = await supabase
      .from("user_api_providers")
      .select("priority")
      .eq("user_id", user.id)
      .order("priority", { ascending: false })
      .limit(1);
    const nextPriority = existing && existing.length > 0 ? existing[0].priority + 1 : 0;

    const { data, error } = await supabase
      .from("user_api_providers")
      .insert({
        user_id: user.id,
        label,
        provider_type: providerType as ProviderType,
        preset: preset || null,
        base_url: safeBaseUrl,
        api_key: encryptApiKeyIfConfigured(apiKey),
        models,
        is_active: true,
        priority: nextPriority,
      })
      .select("id, label, provider_type, preset, base_url, api_key, models, is_active, priority")
      .single();

    if (error) throw error;

    return NextResponse.json({ provider: serializeProvider(data) }, { status: 201 });
  } catch (error) {
    console.error("Providers POST error:", error);
    return NextResponse.json({ error: "Gagal menambah penyedia" }, { status: 502 });
  }
}

export async function PATCH(request: NextRequest) {
  try {
    const { supabase, user } = await getRouteAuth(request);
    if (!user) {
      return NextResponse.json({ error: "Sesi login tidak ditemukan" }, { status: 401 });
    }

    const body = await parseJsonObject(request);
    if (!body) {
      return NextResponse.json({ error: "Body JSON tidak valid" }, { status: 400 });
    }

    const id = body.id;
    if (!isUuid(id)) {
      return NextResponse.json({ error: "ID penyedia wajib valid" }, { status: 400 });
    }

    const updates: Record<string, unknown> = { updated_at: new Date().toISOString() };

    if (body.label !== undefined) updates.label = cleanText(body.label, 100);
    if (body.provider_type !== undefined && isProviderType(body.provider_type)) {
      updates.provider_type = body.provider_type;
    }
    if (body.preset !== undefined) updates.preset = cleanText(body.preset, 50) || null;
    if (body.base_url !== undefined) {
      const rawBaseUrl = cleanText(body.base_url, 500);
      if (rawBaseUrl) {
        try {
          updates.base_url = assertSafeExternalUrl(rawBaseUrl);
        } catch (e) {
          return NextResponse.json({ error: (e as Error).message }, { status: 400 });
        }
      } else {
        updates.base_url = null;
      }
    }
    if (body.api_key !== undefined) {
      updates.api_key = encryptApiKeyIfConfigured(cleanText(body.api_key, 500));
    }
    if (body.is_active !== undefined) updates.is_active = Boolean(body.is_active);
    if (typeof body.priority === "number" && Number.isFinite(body.priority)) {
      updates.priority = Math.round(body.priority);
    }
    if (body.models !== undefined) {
      updates.models = parseProviderModels(body.models);
    }

    const { data, error } = await supabase
      .from("user_api_providers")
      .update(updates)
      .eq("id", id)
      .eq("user_id", user.id)
      .select("id, label, provider_type, preset, base_url, api_key, models, is_active, priority")
      .maybeSingle();

    if (error) throw error;
    if (!data) {
      return NextResponse.json({ error: "Penyedia tidak ditemukan" }, { status: 404 });
    }

    return NextResponse.json({ success: true, provider: serializeProvider(data) });
  } catch (error) {
    console.error("Providers PATCH error:", error);
    return NextResponse.json({ error: "Gagal memperbarui penyedia" }, { status: 502 });
  }
}

export async function DELETE(request: NextRequest) {
  try {
    const { supabase, user } = await getRouteAuth(request);
    if (!user) {
      return NextResponse.json({ error: "Sesi login tidak ditemukan" }, { status: 401 });
    }

    const id = request.nextUrl.searchParams.get("id");
    if (!isUuid(id)) {
      return NextResponse.json({ error: "ID penyedia wajib valid" }, { status: 400 });
    }

    const { data, error } = await supabase
      .from("user_api_providers")
      .delete()
      .eq("id", id)
      .eq("user_id", user.id)
      .select("id")
      .maybeSingle();

    if (error) throw error;
    if (!data) {
      return NextResponse.json({ error: "Penyedia tidak ditemukan" }, { status: 404 });
    }

    return NextResponse.json({ success: true });
  } catch (error) {
    console.error("Providers DELETE error:", error);
    return NextResponse.json({ error: "Gagal menghapus penyedia" }, { status: 502 });
  }
}
