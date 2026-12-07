import fs from "fs";
import path from "path";
import { buildUniversalCatalogBab } from "@/lib/academic/universal-outline";

export interface CatalogSubbab {
  nomor?: string;
  judul: string;
  penjelasan?: string;
  subbab?: { nomor?: string; judul: string; penjelasan?: string }[];
}

export interface CatalogBab {
  nomor: string;
  judul: string;
  baku?: boolean;
  penjelasan?: string;
  asalPenjelasan?: string;
  labelPenjelasan?: string;
  subbab?: CatalogSubbab[];
}

export interface CatalogVarian {
  nama: string;
  bab: CatalogBab[];
  halaman?: string;
}

export interface CatalogFormat {
  margin_cm?: { atas?: number; bawah?: number; kiri?: number; kanan?: number };
  ukuran_isi_pt?: number;
  ukuran_judul_bab_pt?: number;
  spasi_isi?: number;
  kertas?: string;
  huruf?: string;
  rata?: string;
  nomor_halaman?: string;
  judul_bab?: string;
  penomoran?: string;
  gaya_sitasi?: string;
  lain?: string;
}

export interface CatalogPedoman {
  id: string;
  fakultas: string | null;
  prodi: string | null;
  jenjang: string | null;
  jenisNaskah: string | null;
  judul: string;
  tahun: number | null;
  urlDokumen?: string | null;
  urlHalaman?: string | null;
  format: CatalogFormat;
  varian: CatalogVarian[];
}

export interface CatalogCampus {
  slug: string;
  nama: string;
  singkatan: string;
  kota: string | null;
  situs: string | null;
  logoUrl: string | null;
  pedoman: CatalogPedoman[];
}

export interface CatalogListItem {
  slug: string;
  nama: string;
  singkatan: string;
  kota: string | null;
  logoUrl: string | null;
  pedomanCount: number;
  jenjangList: string[];
  defaultPedomanId: string;
  defaultJudul: string;
}

const LOGO_EXTENSIONS = ["png", "webp", "jpg", "jpeg", "svg"];

const UNIVERSAL_CAMPUS: CatalogCampus = {
  slug: "universal",
  nama: "Pedoman Universal (Rekomendasi Aman)",
  singkatan: "UNIV",
  kota: "Nasional",
  situs: null,
  logoUrl: null,
  pedoman: [
    {
      id: "universal",
      fakultas: null,
      prodi: null,
      jenjang: "S1",
      jenisNaskah: "skripsi",
      judul: "Pedoman Universal Penulisan Skripsi (A4, 4-4-3-3 cm, Times New Roman 12 pt, Spasi 1,5, APA 7th)",
      tahun: 2026,
      format: {
        margin_cm: { kiri: 4, atas: 4, kanan: 3, bawah: 3 },
        ukuran_isi_pt: 12,
        ukuran_judul_bab_pt: 14,
        spasi_isi: 1.5,
        kertas: "A4 (21 cm x 29,7 cm)",
        huruf: "Times New Roman",
        rata: "kiri-kanan (justify)",
        penomoran: "Bab angka Romawi (BAB I), subbab angka Arab maksimal 3 tingkat (1.1, 1.1.1)",
        gaya_sitasi: "APA 7th",
        lain: "Inden paragraf baris pertama 1,25 cm; judul bab 14 pt cetak tebal.",
      },
      varian: [
        {
          nama: "Skripsi Standar 5 Bab",
          bab: buildUniversalCatalogBab(),
        },
      ],
    },
  ],
};

let cachedCampuses: CatalogCampus[] | null = null;
let cachedLogos: Map<string, string> | null = null;

function getLogoMap(): Map<string, string> {
  if (cachedLogos) return cachedLogos;
  const map = new Map<string, string>();
  const dir = path.join(process.cwd(), "public", "logo-kampus");
  try {
    if (fs.existsSync(dir)) {
      for (const entry of fs.readdirSync(dir)) {
        map.set(entry.toLowerCase(), entry);
      }
    }
  } catch {
    // Abaikan jika folder tidak terbaca
  }
  cachedLogos = map;
  return map;
}

function resolveLogoUrl(rawLogo: unknown, slug: string, singkatan: string): string | null {
  const logos = getLogoMap();
  if (typeof rawLogo === "string" && rawLogo.trim()) {
    const base = path.basename(rawLogo.trim()).toLowerCase();
    const matched = logos.get(base);
    if (matched) return `/logo-kampus/${matched}`;
  }
  const cleanSlug = slug.trim().toLowerCase();
  if (cleanSlug) {
    for (const ext of LOGO_EXTENSIONS) {
      const matched = logos.get(`${cleanSlug}.${ext}`);
      if (matched) return `/logo-kampus/${matched}`;
    }
  }
  const cleanAbbr = singkatan.toLowerCase().replace(/[^a-z0-9]/g, "");
  if (cleanAbbr) {
    for (const ext of LOGO_EXTENSIONS) {
      const matched = logos.get(`${cleanAbbr}.${ext}`);
      if (matched) return `/logo-kampus/${matched}`;
    }
  }
  return null;
}

function cleanLabelPenjelasan(raw: unknown): string | undefined {
  if (typeof raw !== "string") return undefined;
  const cleaned = raw.replace(/\bmantra\b/gi, "").replace(/\s{2,}/g, " ").trim();
  return cleaned || undefined;
}

function sanitizeValue(val: unknown): unknown {
  if (Array.isArray(val)) return val.map(sanitizeValue);
  if (val && typeof val === "object") {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(val as Record<string, unknown>)) {
      if (k === "_url" || k === "_index_card_text") continue;
      if (k === "labelPenjelasan") {
        const cleaned = cleanLabelPenjelasan(v);
        if (cleaned) out[k] = cleaned;
        continue;
      }
      out[k] = sanitizeValue(v);
    }
    return out;
  }
  return val;
}

function loadCampuses(): CatalogCampus[] {
  if (cachedCampuses) return cachedCampuses;
  const filePath = path.join(process.cwd(), "src", "data", "pedoman_kampus.json");
  let list: CatalogCampus[] = [UNIVERSAL_CAMPUS];

  try {
    const raw = fs.readFileSync(filePath, "utf8");
    const parsed = JSON.parse(raw) as { campuses?: unknown[] };
    const campuses = Array.isArray(parsed.campuses) ? parsed.campuses : [];
    const mapped: CatalogCampus[] = campuses.map((item) => {
      const clean = sanitizeValue(item) as Record<string, unknown>;
      const slug = String(clean.slug ?? "");
      const nama = String(clean.nama ?? "");
      const singkatan = String(clean.singkatan ?? "");
      const kota = typeof clean.kota === "string" ? clean.kota : null;
      const situs = typeof clean.situs === "string" ? clean.situs : null;
      const logoUrl = resolveLogoUrl(clean.logo, slug, singkatan);
      const pedoman = Array.isArray(clean.pedoman) ? (clean.pedoman as CatalogPedoman[]) : [];
      return { slug, nama, singkatan, kota, situs, logoUrl, pedoman };
    });
    list = [UNIVERSAL_CAMPUS, ...mapped];
  } catch (err) {
    console.error("Failed to load pedoman_kampus.json:", err);
  }

  cachedCampuses = list;
  return list;
}

function toSearchText(val: unknown): string {
  if (Array.isArray(val)) return val.map((v) => String(v ?? "")).join(" ").toLowerCase();
  return typeof val === "string" ? val.toLowerCase() : "";
}

export function listCatalog(options: {
  q?: string;
  jenjang?: string;
  limit?: number;
} = {}): { items: CatalogListItem[]; total: number } {
  const all = loadCampuses();
  const q = (options.q ?? "").trim().toLowerCase();
  const jenjang = (options.jenjang ?? "").trim().toLowerCase();
  const limit = Math.min(Math.max(options.limit ?? 30, 1), 300);

  const filtered = all.filter((campus) => {
    if (jenjang && campus.slug !== "universal") {
      const hasJenjang = campus.pedoman.some((p) => toSearchText(p.jenjang).includes(jenjang));
      if (!hasJenjang) return false;
    }
    if (!q) return true;
    if (
      toSearchText(campus.nama).includes(q) ||
      toSearchText(campus.singkatan).includes(q) ||
      toSearchText(campus.kota).includes(q)
    ) {
      return true;
    }
    return campus.pedoman.some(
      (p) =>
        toSearchText(p.fakultas).includes(q) ||
        toSearchText(p.prodi).includes(q) ||
        toSearchText(p.judul).includes(q)
    );
  });

  const items: CatalogListItem[] = filtered.slice(0, limit).map((c) => {
    const jenjangSet = new Set<string>();
    for (const p of c.pedoman) {
      if (Array.isArray(p.jenjang)) {
        for (const j of p.jenjang) if (j) jenjangSet.add(String(j));
      } else if (typeof p.jenjang === "string" && p.jenjang) {
        jenjangSet.add(p.jenjang);
      }
    }
    const first = c.pedoman[0];
    return {
      slug: c.slug,
      nama: c.nama,
      singkatan: c.singkatan,
      kota: c.kota,
      logoUrl: c.logoUrl,
      pedomanCount: c.pedoman.length,
      jenjangList: Array.from(jenjangSet),
      defaultPedomanId: first?.id ?? "",
      defaultJudul: first?.judul ?? "",
    };
  });

  return { items, total: filtered.length };
}

export function getCatalogDetail(params: {
  slug?: string | null;
  id?: string | null;
}): { campus: CatalogCampus; pedoman: CatalogPedoman } | null {
  const all = loadCampuses();
  const slug = (params.slug ?? "").trim().toLowerCase();
  const id = (params.id ?? "").trim();

  if (id) {
    for (const campus of all) {
      const found = campus.pedoman.find((p) => p.id === id);
      if (found) return { campus, pedoman: found };
    }
  }
  if (slug) {
    const campus = all.find((c) => c.slug.toLowerCase() === slug);
    if (campus && campus.pedoman[0]) {
      return { campus, pedoman: campus.pedoman[0] };
    }
  }
  return null;
}

export interface CatalogLogoItem {
  slug: string;
  nama: string;
  singkatan: string;
  logoUrl: string;
}

export function listLogos(q = "", limit = 30): CatalogLogoItem[] {
  const all = loadCampuses();
  const logosMap = getLogoMap();
  const needle = q.trim().toLowerCase();
  const cap = Math.min(Math.max(limit, 1), 100);
  const seenUrls = new Set<string>();
  const results: CatalogLogoItem[] = [];

  for (const c of all) {
    if (!c.logoUrl) continue;
    seenUrls.add(c.logoUrl.toLowerCase());
    if (
      !needle ||
      c.nama.toLowerCase().includes(needle) ||
      c.singkatan.toLowerCase().includes(needle) ||
      c.slug.toLowerCase().includes(needle) ||
      (c.kota ?? "").toLowerCase().includes(needle)
    ) {
      results.push({
        slug: c.slug,
        nama: c.nama,
        singkatan: c.singkatan,
        logoUrl: c.logoUrl,
      });
      if (results.length >= cap) return results;
    }
  }

  for (const [lowerName, actualName] of logosMap.entries()) {
    const url = `/logo-kampus/${actualName}`;
    if (seenUrls.has(url.toLowerCase())) continue;
    const base = lowerName.replace(/\.[^.]+$/, "");
    if (!needle || base.includes(needle)) {
      results.push({
        slug: base,
        nama: base.toUpperCase(),
        singkatan: base.toUpperCase(),
        logoUrl: url,
      });
      if (results.length >= cap) return results;
    }
  }

  return results;
}
