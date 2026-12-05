import { NextResponse, type NextRequest } from "next/server";
import { getRouteAuth } from "@/lib/supabase";
import { cleanText, isUuid } from "@/lib/server-validation";
import type { ProviderType } from "@/lib/account";
import { isProviderType, maskApiKey, parseProviderModels } from "@/lib/account";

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

    const providers = (data || []).map((p) => ({
      id: p.id,
      label: p.label,
      provider_type: p.provider_type as ProviderType,
      preset: p.preset,
      base_url: p.base_url,
      api_key: p.api_key,
      api_key_masked: maskApiKey(p.api_key),
      models: parseProviderModels(p.models),
      is_active: p.is_active,
      priority: p.priority,
    }));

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

    const body = await request.json();
    const label = cleanText(body?.label, 100);
    const providerType = body?.provider_type;
    const preset = cleanText(body?.preset, 50);
    const baseUrl = cleanText(body?.base_url, 500);
    const apiKey = cleanText(body?.api_key, 500);
    const models = parseProviderModels(body?.models);

    if (!label || !isProviderType(providerType)) {
      return NextResponse.json({ error: "Label dan tipe penyedia wajib valid" }, { status: 400 });
    }

    // Get max priority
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
        base_url: baseUrl || null,
        api_key: apiKey,
        models,
        is_active: true,
        priority: nextPriority,
      })
      .select("id, label, provider_type, preset, base_url, api_key, models, is_active, priority")
      .single();

    if (error) throw error;

    return NextResponse.json({
      provider: {
        ...data,
        models: parseProviderModels(data.models),
        api_key_masked: maskApiKey(data.api_key),
      },
    }, { status: 201 });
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

    const body = await request.json();
    const id = body?.id;
    if (!isUuid(id)) {
      return NextResponse.json({ error: "ID penyedia wajib valid" }, { status: 400 });
    }

    const updates: Record<string, unknown> = { updated_at: new Date().toISOString() };

    if (body.label !== undefined) updates.label = cleanText(body.label, 100);
    if (body.provider_type !== undefined && isProviderType(body.provider_type)) {
      updates.provider_type = body.provider_type;
    }
    if (body.preset !== undefined) updates.preset = cleanText(body.preset, 50) || null;
    if (body.base_url !== undefined) updates.base_url = cleanText(body.base_url, 500) || null;
    if (body.api_key !== undefined) updates.api_key = cleanText(body.api_key, 500);
    if (body.is_active !== undefined) updates.is_active = Boolean(body.is_active);
    if (typeof body.priority === "number" && Number.isFinite(body.priority)) {
      updates.priority = Math.round(body.priority);
    }
    if (body.models !== undefined) {
      updates.models = parseProviderModels(body.models);
    }

    const { error } = await supabase
      .from("user_api_providers")
      .update(updates)
      .eq("id", id)
      .eq("user_id", user.id);

    if (error) throw error;

    return NextResponse.json({ success: true });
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

    const { error } = await supabase
      .from("user_api_providers")
      .delete()
      .eq("id", id)
      .eq("user_id", user.id);

    if (error) throw error;

    return NextResponse.json({ success: true });
  } catch (error) {
    console.error("Providers DELETE error:", error);
    return NextResponse.json({ error: "Gagal menghapus penyedia" }, { status: 502 });
  }
}