/**
 * Query planner: pilih kategori pencarian + kata kunci per kategori.
 * Tiga jalur: LLM JSON valid → JSON ber-code fence → heuristik kata kunci.
 * Pure: tanpa I/O.
 */

import type { SearchPlan, SearchPlanCategory, SourceCategory } from "./types";
import { SOURCE_CATEGORIES } from "./types";

export type { SearchPlan, SearchPlanCategory, SourceCategory } from "./types";

/** Pangkas daftar kategori ke maksimal 3 (aturan desain). */
const MAX_CATEGORIES = 3;

/** Buang kategori tak dikenal, maks 3, isi regionCode bila ada. */
export function sanitizePlan(raw: unknown): SearchPlan | null {
  if (!raw || typeof raw !== "object") return null;
  const categories = (raw as { categories?: unknown }).categories;
  if (!Array.isArray(categories)) return null;

  const cleaned: SearchPlanCategory[] = [];
  for (const entry of categories) {
    if (!entry || typeof entry !== "object") continue;
    const e = entry as Record<string, unknown>;
    const name = String(e.name ?? "")
      .trim()
      .toLowerCase();
    if (!SOURCE_CATEGORIES.includes(name as SourceCategory)) continue;
    const keywords = String(e.keywords ?? "").trim();
    if (!keywords) continue;
    cleaned.push({
      name: name as SourceCategory,
      keywords: keywords.slice(0, 300),
      regionCode: e.regionCode ? String(e.regionCode).slice(0, 20) : undefined,
    });
    if (cleaned.length >= MAX_CATEGORIES) break;
  }
  return cleaned.length > 0 ? { categories: cleaned } : null;
}

/** Parse keluaran LLM: JSON murni atau terbungkus blok kode ```json. */
export function parseSearchPlan(text: string): SearchPlan | null {
  const trimmed = text.trim();
  const candidates: string[] = [trimmed];

  // Blok kode: ```json ... ``` atau ``` ... ```
  const fence = trimmed.match(/```(?:json)?\s*([\s\S]*?)```/i);
  if (fence) candidates.push(fence[1].trim());

  // Objek JSON pertama di tengah teks lain.
  const brace = trimmed.match(/\{[\s\S]*\}/);
  if (brace) candidates.push(brace[0]);

  for (const candidate of candidates) {
    try {
      const plan = sanitizePlan(JSON.parse(candidate));
      if (plan) return plan;
    } catch {
      // coba kandidat berikutnya
    }
  }
  return null;
}

/** Heuristik kata kunci → kategori, bila LLM gagal atau non-aktif. */
export function heuristicPlan(
  topic: string,
  subchapterTitle?: string
): SearchPlan {
  const t = topic.toLowerCase();
  const categories: SearchPlanCategory[] = [];

  const push = (
    name: SourceCategory,
    keywords: string,
    regionCode?: string
  ) => {
    if (categories.length >= MAX_CATEGORIES) return;
    if (categories.some((c) => c.name === name)) return;
    categories.push({
      name,
      keywords: keywords.trim().slice(0, 300),
      regionCode,
    });
  };

  const baseKeywords = topic.slice(0, 300);

  if (
    /bps|statistik|jumlah|penduduk|ekonomi|inflasi|kemiskinan|pengangguran|pdrb|umkm|transportasi|lalu lintas|angkutan|mobilitas|tata ruang|kepadatan|kesehatan|morbiditas|mortalitas|stunting|gizi|imunisasi/.test(
      t
    )
  ) {
    const region = t.match(/\b\d{2}\.\d{2}\.\d{2}\b/)?.[0];
    push("bps", baseKeywords, region ?? "0000");
  }
  if (
    /peraturan|regulasi|perundang|undang|\buu\b|\bpp\b|\bppk\b|perda|perpres|permen|permendikbud|kepmen|putusan|hukum|yuridis|kebijakan|tata ruang|\bkep\./.test(
      t
    )
  ) {
    push("regulation", baseKeywords);
  }
  if (/bmkg|gempa|cuaca|iklim|banjir|longsor|kebakaran|kekeringan/.test(t)) {
    push("bmkg", baseKeywords, "0000");
  }
  if (
    /berita|terbaru|fenomena|kasus|event|terkini|aktual|perkembangan|tren|kemacetan|kecelakaan|wabah/.test(
      t
    )
  ) {
    push("news", baseKeywords);
  }
  // Academic selalu masuk: inti skripsi adalah teori/literatur.
  if (
    categories.length === 0 ||
    !categories.some((c) => c.name === "academic")
  ) {
    if (categories.length < MAX_CATEGORIES) {
      push("academic", baseKeywords);
    }
  }
  // Untuk Latar Belakang / Pendahuluan, pastikan ada kombinasi fenomena (news/bps) + regulasi.
  if (subchapterTitle && /latar belakang|pendahuluan/i.test(subchapterTitle)) {
    const hasEmpirical = categories.some(
      (c) => c.name === "bps" || c.name === "news"
    );
    if (!hasEmpirical) {
      push("news", baseKeywords);
    }
    if (!categories.some((c) => c.name === "regulation")) {
      push("regulation", baseKeywords);
    }
  }
  return { categories };
}

export async function planSearchWithLlm(
  params: {
    topic: string;
    subchapterTitle: string;
    field: string;
    location?: string;
  },
  generate: (prompt: string) => Promise<string>,
  timeoutMs = 3_000
): Promise<SearchPlan> {
  const fallback = heuristicPlan(params.topic, params.subchapterTitle);
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    const text = await Promise.race([
      generate(buildPlannerPrompt(params)),
      new Promise<never>((_, reject) => {
        timer = setTimeout(
          () => reject(new Error("Planner LLM timeout")),
          Math.min(timeoutMs, 3_000)
        );
      }),
    ]);
    return parseSearchPlan(text) ?? fallback;
  } catch {
    return fallback;
  } finally {
    if (timer) clearTimeout(timer);
  }
}

export function buildPlannerPrompt(params: {
  topic: string;
  subchapterTitle: string;
  field: string;
  location?: string;
}): string {
  return `Kamu perencana pencarian referensi untuk skripsi.

Topik: ${params.topic}
Subbab: ${params.subchapterTitle}
Bidang ilmu: ${params.field}
Lokasi: ${params.location || "-"}

Pilih MAKSIMAL 3 kategori pencarian yang paling relevan dari daftar berikut:
- academic: artikel jurnal/buku untuk definisi dan teori (Bab II).
- news: berita media untuk data fakta, fenomena aktual, kondisi wilayah.
- regulation: peraturan/undang-undang melalui pencarian web gratis.
- bps: data statistik resmi (Badan Pusat Statistik).
- bmkg: data cuaca/iklim/bencana (BMKG).

Kembalikan HANYA JSON tanpa teks tambahan, format:
{"categories":[{"name":"academic","keywords":"kata kunci pencarian","regionCode":"opsional 0000 atau kode wilayah"}]}

regionCode hanya untuk bps. Untuk bmkg masukkan nama wilayah pada keywords, bukan kode adm4.`;
}
