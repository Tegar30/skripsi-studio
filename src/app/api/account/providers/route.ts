import { NextResponse } from "next/server";
import { withAuth } from "@/lib/route-auth";
import {
  assertSafeExternalUrl,
  cleanText,
  isUuid,
  parseJsonObject,
} from "@/lib/server-validation";
import { encryptApiKeyIfConfigured } from "@/lib/crypto-key";
import {
  serializeProviderRow,
  validateProviderCreateInput,
} from "@/lib/provider-payload";
import {
  isProviderType,
  parseProviderModels,
  resolveEnableGrounding,
} from "@/lib/account";
import type { ProviderType } from "@/lib/account";

export const GET = withAuth(async (request, { supabase, user }) => {
  try {
    const { data, error } = await supabase
      .from("user_api_providers")
      .select(
        "id, label, provider_type, preset, base_url, api_key, models, is_active, priority, enable_grounding"
      )
      .eq("user_id", user.id)
      .order("priority", { ascending: true });

    if (error) throw error;

    const providers = (data || []).map((row) => serializeProviderRow(row));
    return NextResponse.json({ providers });
  } catch (error) {
    console.error("Providers GET error:", error);
    return NextResponse.json(
      { error: "Gagal memuat daftar penyedia" },
      { status: 502 }
    );
  }
});

export const POST = withAuth(async (request, { supabase, user }) => {
  try {
    const body = await parseJsonObject(request);
    if (!body) {
      return NextResponse.json(
        { error: "Body JSON tidak valid" },
        { status: 400 }
      );
    }

    const validated = validateProviderCreateInput(body);
    if (!validated.ok) {
      return NextResponse.json(
        { error: validated.error },
        { status: validated.status }
      );
    }

    const { data: existing } = await supabase
      .from("user_api_providers")
      .select("priority")
      .eq("user_id", user.id)
      .order("priority", { ascending: false })
      .limit(1);
    const nextPriority =
      existing && existing.length > 0 ? existing[0].priority + 1 : 0;

    const { data, error } = await supabase
      .from("user_api_providers")
      .insert({
        user_id: user.id,
        ...validated.data,
        is_active: true,
        priority: nextPriority,
      })
      .select(
        "id, label, provider_type, preset, base_url, api_key, models, is_active, priority, enable_grounding"
      )
      .single();

    if (error) throw error;

    return NextResponse.json(
      { provider: serializeProviderRow(data) },
      { status: 201 }
    );
  } catch (error) {
    console.error("Providers POST error:", error);
    return NextResponse.json(
      { error: "Gagal menambah penyedia" },
      { status: 502 }
    );
  }
});

export const PATCH = withAuth(async (request, { supabase, user }) => {
  try {
    const body = await parseJsonObject(request);
    if (!body) {
      return NextResponse.json(
        { error: "Body JSON tidak valid" },
        { status: 400 }
      );
    }

    const id = body.id;
    if (!isUuid(id)) {
      return NextResponse.json(
        { error: "ID penyedia wajib valid" },
        { status: 400 }
      );
    }

    const updates: Record<string, unknown> = {
      updated_at: new Date().toISOString(),
    };

    if (body.label !== undefined) updates.label = cleanText(body.label, 100);
    if (
      body.provider_type !== undefined &&
      isProviderType(body.provider_type)
    ) {
      updates.provider_type = body.provider_type;
    }
    if (body.preset !== undefined)
      updates.preset = cleanText(body.preset, 50) || null;
    if (body.base_url !== undefined) {
      const rawBaseUrl = cleanText(body.base_url, 500);
      if (rawBaseUrl) {
        try {
          updates.base_url = assertSafeExternalUrl(rawBaseUrl);
        } catch (e) {
          return NextResponse.json(
            { error: (e as Error).message },
            { status: 400 }
          );
        }
      } else {
        updates.base_url = null;
      }
    }
    if (body.api_key !== undefined) {
      updates.api_key = encryptApiKeyIfConfigured(cleanText(body.api_key, 500));
    }
    if (body.is_active !== undefined)
      updates.is_active = Boolean(body.is_active);
    if (typeof body.priority === "number" && Number.isFinite(body.priority)) {
      updates.priority = Math.round(body.priority);
    }
    if (body.models !== undefined) {
      updates.models = parseProviderModels(body.models);
    }

    if (body.enable_grounding !== undefined) {
      if (typeof body.enable_grounding !== "boolean") {
        return NextResponse.json(
          { error: "enable_grounding harus berupa boolean" },
          { status: 400 }
        );
      }
      let effectiveType: ProviderType | undefined = isProviderType(
        body.provider_type
      )
        ? body.provider_type
        : undefined;
      if (!effectiveType) {
        const { data: current } = await supabase
          .from("user_api_providers")
          .select("provider_type")
          .eq("id", id)
          .eq("user_id", user.id)
          .maybeSingle();
        if (!current) {
          return NextResponse.json(
            { error: "Penyedia tidak ditemukan" },
            { status: 404 }
          );
        }
        effectiveType = isProviderType(current.provider_type)
          ? current.provider_type
          : undefined;
      }
      updates.enable_grounding = resolveEnableGrounding(
        body.enable_grounding,
        effectiveType ?? "openai_compatible"
      );
    } else if (
      updates.provider_type !== undefined &&
      updates.provider_type !== "gemini"
    ) {
      updates.enable_grounding = false;
    }

    const { data, error } = await supabase
      .from("user_api_providers")
      .update(updates)
      .eq("id", id)
      .eq("user_id", user.id)
      .select(
        "id, label, provider_type, preset, base_url, api_key, models, is_active, priority, enable_grounding"
      )
      .maybeSingle();

    if (error) throw error;
    if (!data) {
      return NextResponse.json(
        { error: "Penyedia tidak ditemukan" },
        { status: 404 }
      );
    }

    return NextResponse.json({
      success: true,
      provider: serializeProviderRow(data),
    });
  } catch (error) {
    console.error("Providers PATCH error:", error);
    return NextResponse.json(
      { error: "Gagal memperbarui penyedia" },
      { status: 502 }
    );
  }
});

export const DELETE = withAuth(async (request, { supabase, user }) => {
  try {
    const id = request.nextUrl.searchParams.get("id");
    if (!isUuid(id)) {
      return NextResponse.json(
        { error: "ID penyedia wajib valid" },
        { status: 400 }
      );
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
      return NextResponse.json(
        { error: "Penyedia tidak ditemukan" },
        { status: 404 }
      );
    }

    return NextResponse.json({ success: true });
  } catch (error) {
    console.error("Providers DELETE error:", error);
    return NextResponse.json(
      { error: "Gagal menghapus penyedia" },
      { status: 502 }
    );
  }
});
