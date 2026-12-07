import { NextResponse, type NextRequest } from "next/server";
import { getRouteAuth } from "@/lib/supabase";
import {
  cleanText,
  isUuid,
  parseJsonObject,
} from "@/lib/server-validation";
import { assertSafeExternalUrlWithDns } from "@/lib/server-ssrf";
import { decryptApiKey } from "@/lib/crypto-key";
import { normalizeGeminiModel } from "@/lib/ai-client";
import type { ProviderType } from "@/lib/account";
import { isProviderType } from "@/lib/account";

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

    const providerId = body.providerId;
    const providerType = body.providerType;
    let baseUrl = cleanText(body.baseUrl, 500);
    let apiKey = cleanText(body.apiKey, 500);
    const model = cleanText(body.model, 200);

    if (!isProviderType(providerType)) {
      return NextResponse.json(
        { error: "Jenis penyedia wajib valid (gemini atau openai_compatible)" },
        { status: 400 }
      );
    }

    if (!apiKey && isUuid(providerId)) {
      const { data: saved } = await supabase
        .from("user_api_providers")
        .select("api_key, base_url")
        .eq("id", providerId)
        .eq("user_id", user.id)
        .maybeSingle();
      if (saved?.api_key) {
        try {
          apiKey = decryptApiKey(saved.api_key).trim();
        } catch {
          return NextResponse.json(
            { error: "Kunci API tersimpan tidak dapat didekripsi. Silakan simpan ulang kunci API." },
            { status: 400 }
          );
        }
      }
      if (!baseUrl && saved?.base_url) {
        baseUrl = saved.base_url;
      }
    }

    if (!apiKey) {
      return NextResponse.json(
        { error: "Kunci API wajib diisi untuk pengujian." },
        { status: 400 }
      );
    }

    if (!model) {
      return NextResponse.json(
        { error: "Model wajib diisi untuk pengujian." },
        { status: 400 }
      );
    }

    const testPrompt = 'Balas singkat: "Koneksi berhasil".';
    const type = providerType as ProviderType;

    if (type === "gemini") {
      const normalizedModel = normalizeGeminiModel(model);
      const { GoogleGenAI } = await import("@google/genai");
      const client = new GoogleGenAI({ apiKey });
      const response = await client.models.generateContent({
        model: normalizedModel,
        contents: testPrompt,
      });
      const text = response.text || "";
      return NextResponse.json({
        ok: true,
        model: normalizedModel,
        usedModel: normalizedModel,
        provider: type,
        response: text.slice(0, 200),
      });
    }

    if (!baseUrl) {
      return NextResponse.json(
        { error: "Base URL wajib diisi untuk penyedia OpenAI-compatible." },
        { status: 400 }
      );
    }

    let safeBase: string;
    try {
      safeBase = await assertSafeExternalUrlWithDns(baseUrl);
    } catch (e) {
      return NextResponse.json({ error: (e as Error).message }, { status: 400 });
    }

    const url = `${safeBase}/chat/completions`;
    const response = await fetch(url, {
      method: "POST",
      redirect: "error",
      signal: AbortSignal.timeout(15_000),
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${apiKey}`,
      },
      body: JSON.stringify({
        model,
        messages: [{ role: "user", content: testPrompt }],
        temperature: 0,
        max_tokens: 32,
      }),
    });

    if (!response.ok) {
      return NextResponse.json(
        { error: `Gagal terhubung ke penyedia AI (HTTP ${response.status}). Periksa Base URL, kunci API, dan nama model.` },
        { status: 502 }
      );
    }

    const json = (await response.json()) as {
      choices?: { message?: { content?: string } }[];
    };
    const text = json.choices?.[0]?.message?.content || "";

    return NextResponse.json({
      ok: true,
      model,
      usedModel: model,
      provider: type,
      response: text.slice(0, 200),
    });
  } catch (error) {
    console.error("Test provider error:", error);
    return NextResponse.json(
      { error: "Gagal menguji koneksi penyedia AI." },
      { status: 502 }
    );
  }
}
