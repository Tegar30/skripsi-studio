import { NextResponse, type NextRequest } from "next/server";
import { getRouteAuth } from "@/lib/supabase";
import { cleanText } from "@/lib/server-validation";
import type { ProviderType } from "@/lib/account";
import { isProviderType } from "@/lib/account";

export async function POST(request: NextRequest) {
  try {
    const { user } = await getRouteAuth(request);
    if (!user) {
      return NextResponse.json({ error: "Sesi login tidak ditemukan" }, { status: 401 });
    }

    const body = await request.json();
    const providerType = body?.providerType;
    const baseUrl = cleanText(body?.baseUrl, 500);
    const apiKey = cleanText(body?.apiKey, 500);
    const model = cleanText(body?.model, 200);

    if (!isProviderType(providerType)) {
      return NextResponse.json(
        { error: "Jenis penyedia wajib valid (gemini atau openai_compatible)" },
        { status: 400 }
      );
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
      const { GoogleGenAI } = await import("@google/genai");
      const client = new GoogleGenAI({ apiKey });
      const response = await client.models.generateContent({
        model,
        contents: testPrompt,
      });
      const text = response.text || "";
      return NextResponse.json({
        ok: true,
        model,
        usedModel: model,
        provider: type,
        response: text.slice(0, 200),
      });
    }

    // openai_compatible
    if (!baseUrl) {
      return NextResponse.json(
        { error: "Base URL wajib diisi untuk penyedia OpenAI-compatible." },
        { status: 400 }
      );
    }

    const cleanBase = baseUrl.replace(/\/+$/, "");
    const url = `${cleanBase}/chat/completions`;

    const response = await fetch(url, {
      method: "POST",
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
      const errText = await response.text().catch(() => response.statusText);
      return NextResponse.json(
        { error: `HTTP ${response.status}: ${errText.slice(0, 300)}` },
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
    const message = error instanceof Error ? error.message : "Gagal menguji koneksi";
    console.error("Test provider error:", error);
    return NextResponse.json({ error: message }, { status: 502 });
  }
}