import { NextResponse } from "next/server";
import { withAuth } from "@/lib/route-auth";
import { cleanText, isUuid, parseJsonObject } from "@/lib/server-validation";
import { assertSafeExternalUrlWithDns } from "@/lib/server-ssrf";
import { decryptApiKey } from "@/lib/crypto-key";
import { normalizeGeminiModel } from "@/lib/ai-client";
import type { ProviderType } from "@/lib/account";
import { isProviderType } from "@/lib/account";

export const POST = withAuth(async (request, { supabase, user }) => {
  try {
    const body = await parseJsonObject(request);
    if (!body) {
      return NextResponse.json(
        { error: "Body JSON tidak valid" },
        { status: 400 }
      );
    }

    const providerId = body.providerId;
    const providerType = body.providerType;
    let baseUrl = cleanText(body.baseUrl, 500);
    let apiKey = cleanText(body.apiKey, 500);
    const model = cleanText(body.model, 200);
    const modelsRaw = Array.isArray(body.models)
      ? body.models.map((m) => cleanText(m, 200)).filter(Boolean)
      : [];
    const modelsToTest =
      modelsRaw.length > 0 ? modelsRaw : model ? [model] : [];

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
            {
              error:
                "Kunci API tersimpan tidak dapat didekripsi. Silakan simpan ulang kunci API.",
            },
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

    if (modelsToTest.length === 0) {
      return NextResponse.json(
        { error: "Model wajib diisi untuk pengujian." },
        { status: 400 }
      );
    }

    const testPrompt = 'Balas singkat: "Koneksi berhasil".';
    const type = providerType as ProviderType;

    if (type === "gemini") {
      const { GoogleGenAI } = await import("@google/genai");
      const client = new GoogleGenAI({ apiKey });
      const results = await Promise.all(
        modelsToTest.map(async (m) => {
          const normalizedModel = normalizeGeminiModel(m);
          try {
            await client.models.generateContent({
              model: normalizedModel,
              contents: testPrompt,
            });
            return { model: normalizedModel, ok: true };
          } catch (err) {
            return {
              model: normalizedModel,
              ok: false,
              error: ((err as Error).message || "Gagal").slice(0, 120),
            };
          }
        })
      );
      const firstOk = results.find((r) => r.ok);
      return NextResponse.json(
        {
          ok: Boolean(firstOk),
          model: firstOk?.model || results[0].model,
          usedModel: firstOk?.model,
          provider: type,
          results,
          error: firstOk ? undefined : results[0]?.error || "Semua model gagal",
        },
        { status: firstOk ? 200 : 400 }
      );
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
      return NextResponse.json(
        { error: (e as Error).message },
        { status: 400 }
      );
    }

    const url = `${safeBase}/chat/completions`;
    const results = await Promise.all(
      modelsToTest.map(async (m) => {
        try {
          const response = await fetch(url, {
            method: "POST",
            redirect: "error",
            signal: AbortSignal.timeout(15_000),
            headers: {
              "Content-Type": "application/json",
              Authorization: `Bearer ${apiKey}`,
            },
            body: JSON.stringify({
              model: m,
              messages: [{ role: "user", content: testPrompt }],
              temperature: 0,
              max_tokens: 32,
            }),
          });
          if (!response.ok) {
            return { model: m, ok: false, error: `HTTP ${response.status}` };
          }
          return { model: m, ok: true };
        } catch (err) {
          return {
            model: m,
            ok: false,
            error: ((err as Error).message || "Gagal").slice(0, 120),
          };
        }
      })
    );
    const firstOk = results.find((r) => r.ok);
    return NextResponse.json(
      {
        ok: Boolean(firstOk),
        model: firstOk?.model || results[0].model,
        usedModel: firstOk?.model,
        provider: type,
        results,
        error: firstOk
          ? undefined
          : `Gagal terhubung ke penyedia AI (${results[0]?.error || "error"}). Periksa Base URL, kunci API, dan nama model.`,
      },
      { status: firstOk ? 200 : 502 }
    );
  } catch (error) {
    console.error("Test provider error:", error);
    return NextResponse.json(
      { error: "Gagal menguji koneksi penyedia AI." },
      { status: 502 }
    );
  }
});
