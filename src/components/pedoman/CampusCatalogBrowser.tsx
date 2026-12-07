"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { ArrowLeft, Building2, Check, ChevronDown, ChevronRight, ExternalLink, Loader2, Search } from "lucide-react";
import { authFetch } from "@/lib/supabase";

export interface CatalogItemSummary {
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

export interface CatalogDetailResponse {
  campus: {
    slug: string;
    nama: string;
    singkatan: string;
    kota: string | null;
    situs?: string | null;
    logoUrl: string | null;
    pedoman: {
      id: string;
      fakultas: string | null;
      prodi: string | null;
      jenjang: string | null;
      judul: string;
      tahun: number | null;
      urlDokumen?: string | null;
      urlHalaman?: string | null;
      format: {
        margin_cm?: { atas?: number; bawah?: number; kiri?: number; kanan?: number };
        ukuran_isi_pt?: number;
        ukuran_judul_bab_pt?: number;
        spasi_isi?: number;
        kertas?: string;
        huruf?: string;
        rata?: string;
        penomoran?: string;
        gaya_sitasi?: string;
        lain?: string;
      };
      varian: {
        nama: string;
        bab: {
          nomor: string;
          judul: string;
          penjelasan?: string;
          subbab?: {
            nomor?: string;
            judul: string;
            penjelasan?: string;
            subbab?: { nomor?: string; judul: string; penjelasan?: string }[];
          }[];
        }[];
      }[];
    }[];
  };
  pedoman: CatalogDetailResponse["campus"]["pedoman"][number];
}

function CampusBadge({ logoUrl, singkatan, nama }: { logoUrl: string | null; singkatan: string; nama: string }) {
  const [imgError, setImgError] = useState(false);
  if (logoUrl && !imgError) {
    return (
      // eslint-disable-next-line @next/next/no-img-element -- logo lokal dari /logo-kampus/ dengan fallback lencana
      <img
        src={logoUrl}
        alt={`Logo ${nama}`}
        width={40}
        height={40}
        onError={() => setImgError(true)}
        className="h-10 w-10 shrink-0 rounded-md border border-line bg-paper object-contain p-1"
      />
    );
  }
  return (
    <span
      aria-hidden="true"
      className="flex h-10 w-10 shrink-0 items-center justify-center rounded-md border border-line bg-accent-soft text-[11px] font-bold tracking-tight text-accent"
    >
      {(singkatan || nama.slice(0, 4)).slice(0, 5).toUpperCase()}
    </span>
  );
}

export function CampusCatalogBrowser({
  mode = "browse",
  selectedId,
  onSelectDetail,
}: {
  mode?: "browse" | "picker";
  selectedId?: string | null;
  onSelectDetail?: (detail: CatalogDetailResponse, variantIndex: number) => void;
}) {
  const [q, setQ] = useState("");
  const [jenjang, setJenjang] = useState("");
  const [items, setItems] = useState<CatalogItemSummary[]>([]);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(true);
  const [activeDetail, setActiveDetail] = useState<CatalogDetailResponse | null>(null);
  const [activeVariantIdx, setActiveVariantIdx] = useState(0);
  const [expandedSub, setExpandedSub] = useState<string | null>(null);
  const [loadingDetail, setLoadingDetail] = useState(false);

  useEffect(() => {
    let cancelled = false;
    const timer = setTimeout(async () => {
      setLoading(true);
      try {
        const sp = new URLSearchParams();
        if (q.trim()) sp.set("q", q.trim());
        if (jenjang) sp.set("jenjang", jenjang);
        sp.set("limit", mode === "picker" ? "24" : "36");
        const res = await authFetch(`/api/guidelines/catalog?${sp.toString()}`);
        if (res.ok && !cancelled) {
          const data = await res.json();
          setItems(data.items || []);
          setTotal(data.total || 0);
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    }, 180);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [q, jenjang, mode]);

  const openCampus = async (slug: string, pedomanId?: string) => {
    setLoadingDetail(true);
    try {
      const sp = new URLSearchParams();
      if (pedomanId) sp.set("id", pedomanId);
      else sp.set("slug", slug);
      const res = await authFetch(`/api/guidelines/catalog?${sp.toString()}`);
      if (res.ok) {
        const data = (await res.json()) as CatalogDetailResponse;
        setActiveDetail(data);
        setActiveVariantIdx(0);
        setExpandedSub(null);
        if (mode === "picker" && onSelectDetail && data.pedoman.varian.length <= 1) {
          onSelectDetail(data, 0);
        }
      }
    } finally {
      setLoadingDetail(false);
    }
  };

  if (mode === "browse" && activeDetail) {
    const activeVariant = activeDetail.pedoman.varian[activeVariantIdx] ?? activeDetail.pedoman.varian[0];
    const fmt = activeDetail.pedoman.format;
    const formatRows: Array<[string, string]> = [
      [
        "Margin",
        `Atas ${fmt.margin_cm?.atas ?? 4} cm · Bawah ${fmt.margin_cm?.bawah ?? 3} cm · Kiri ${fmt.margin_cm?.kiri ?? 4} cm · Kanan ${fmt.margin_cm?.kanan ?? 3} cm`,
      ],
      [
        "Huruf & Ukuran",
        `${fmt.huruf || "Times New Roman"} · Isi ${fmt.ukuran_isi_pt || 12} pt${fmt.ukuran_judul_bab_pt ? ` · Judul Bab ${fmt.ukuran_judul_bab_pt} pt` : ""}`,
      ],
      ["Spasi Isi", String(fmt.spasi_isi || 1.5)],
      ...(fmt.kertas ? [["Kertas", fmt.kertas] as [string, string]] : []),
      ...(fmt.rata ? [["Perataan", fmt.rata] as [string, string]] : []),
      ["Gaya Sitasi", fmt.gaya_sitasi || "APA 7th"],
      ...(fmt.penomoran ? [["Penomoran", fmt.penomoran] as [string, string]] : []),
      ...(fmt.lain ? [["Catatan Tambahan", fmt.lain] as [string, string]] : []),
    ];

    return (
      <div className="space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <button
            type="button"
            onClick={() => setActiveDetail(null)}
            className="inline-flex items-center gap-1.5 text-sm font-medium text-muted hover:text-ink"
          >
            <ArrowLeft className="h-4 w-4" aria-hidden="true" /> Kembali ke semua kampus
          </button>
          <Link
            href={`/dashboard/proyek-baru?campus=${encodeURIComponent(activeDetail.campus.slug)}&pedoman=${encodeURIComponent(activeDetail.pedoman.id)}&varian=${activeVariantIdx}`}
            className="inline-flex min-h-10 items-center rounded-md bg-ink px-4 text-sm font-semibold text-white hover:bg-accent"
          >
            Gunakan Pedoman Ini
          </Link>
        </div>

        <div className="rounded-xl border border-line bg-paper p-5 sm:p-6">
          <div className="flex items-start gap-3.5">
            <CampusBadge
              logoUrl={activeDetail.campus.logoUrl}
              singkatan={activeDetail.campus.singkatan}
              nama={activeDetail.campus.nama}
            />
            <div className="min-w-0 flex-1">
              <h3 className="text-lg font-semibold tracking-tight text-ink">{activeDetail.campus.nama}</h3>
              <p className="text-xs text-muted">
                {activeDetail.campus.singkatan}
                {activeDetail.campus.kota ? ` · ${activeDetail.campus.kota}` : ""}
                {activeDetail.pedoman.tahun ? ` · ${activeDetail.pedoman.tahun}` : ""}
              </p>
              <p className="mt-1.5 text-sm text-muted">{activeDetail.pedoman.judul}</p>
            </div>
          </div>

          {(activeDetail.campus.pedoman.length > 1 || activeDetail.pedoman.varian.length > 1) && (
            <div className="mt-5 grid grid-cols-1 gap-3 border-t border-line pt-4 sm:grid-cols-2">
              {activeDetail.campus.pedoman.length > 1 && (
                <div>
                  <label htmlFor="detail-pedoman-select" className="mb-1 block text-xs font-semibold text-muted">
                    Dokumen Pedoman ({activeDetail.campus.pedoman.length})
                  </label>
                  <select
                    id="detail-pedoman-select"
                    value={activeDetail.pedoman.id}
                    onChange={(e) => openCampus(activeDetail.campus.slug, e.target.value)}
                    className="min-h-10 w-full rounded-md border border-line bg-canvas px-3 text-xs text-ink"
                  >
                    {activeDetail.campus.pedoman.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.jenjang ? `[${p.jenjang}] ` : ""}{p.fakultas ? `${p.fakultas} — ` : ""}{p.judul}
                      </option>
                    ))}
                  </select>
                </div>
              )}
              {activeDetail.pedoman.varian.length > 1 && (
                <div>
                  <label htmlFor="detail-variant-select" className="mb-1 block text-xs font-semibold text-muted">
                    Varian Struktur Bab ({activeDetail.pedoman.varian.length})
                  </label>
                  <select
                    id="detail-variant-select"
                    value={activeVariantIdx}
                    onChange={(e) => {
                      setActiveVariantIdx(Number(e.target.value));
                      setExpandedSub(null);
                    }}
                    className="min-h-10 w-full rounded-md border border-line bg-canvas px-3 text-xs text-ink"
                  >
                    {activeDetail.pedoman.varian.map((v, idx) => (
                      <option key={v.nama} value={idx}>
                        {v.nama} ({v.bab.length} Bab)
                      </option>
                    ))}
                  </select>
                </div>
              )}
            </div>
          )}
        </div>

        {activeVariant && activeVariant.bab.length > 0 && (
          <div className="space-y-3">
            <div className="flex items-center justify-between">
              <h4 className="text-sm font-semibold text-ink">
                Struktur Bab · {activeVariant.nama} ({activeVariant.bab.length} Bab)
              </h4>
              <span className="text-xs text-muted">Klik sub-bab untuk melihat catatan</span>
            </div>
            <div className="grid grid-cols-1 gap-3 md:grid-cols-2 lg:grid-cols-3">
              {activeVariant.bab.map((bab, bIdx) => (
                <div key={`${bab.nomor}-${bIdx}`} className="flex flex-col rounded-xl border border-line bg-paper p-4">
                  <div className="flex items-center justify-between gap-2">
                    <span className="rounded bg-accent-soft px-2 py-0.5 text-[11px] font-semibold text-accent">
                      {bab.nomor}
                    </span>
                    <span className="text-[11px] text-muted">{bab.subbab?.length ?? 0} sub-bab</span>
                  </div>
                  <h5 className="mt-2 text-sm font-semibold uppercase tracking-wide text-ink">{bab.judul}</h5>
                  {bab.penjelasan ? (
                    <p className="mt-1.5 text-xs leading-5 text-muted">{bab.penjelasan}</p>
                  ) : null}
                  {bab.subbab && bab.subbab.length > 0 ? (
                    <ul className="mt-3 space-y-1 border-t border-line/70 pt-3">
                      {bab.subbab.map((sub, sIdx) => {
                        const subKey = `${bIdx}-${sIdx}`;
                        const isOpen = expandedSub === subKey;
                        return (
                          <li key={subKey}>
                            <button
                              type="button"
                              onClick={() => setExpandedSub(isOpen ? null : subKey)}
                              className="flex w-full items-start gap-1.5 rounded px-1 py-1 text-left text-xs text-ink hover:bg-canvas"
                            >
                              {sub.penjelasan ? (
                                isOpen ? (
                                  <ChevronDown className="mt-0.5 h-3.5 w-3.5 shrink-0 text-accent" />
                                ) : (
                                  <ChevronRight className="mt-0.5 h-3.5 w-3.5 shrink-0 text-muted" />
                                )
                              ) : (
                                <span className="mt-1.5 h-1 w-1 shrink-0 rounded-full bg-muted/60" />
                              )}
                              <span>
                                {sub.nomor ? <span className="font-medium text-muted">{sub.nomor} </span> : null}
                                {sub.judul}
                              </span>
                            </button>
                            {isOpen && sub.penjelasan ? (
                              <p className="ml-5 mt-1 rounded bg-canvas px-2.5 py-1.5 text-[11px] leading-5 text-muted">
                                {sub.penjelasan}
                              </p>
                            ) : null}
                          </li>
                        );
                      })}
                    </ul>
                  ) : null}
                </div>
              ))}
            </div>
          </div>
        )}

        <div className="rounded-xl border border-line bg-paper p-5 sm:p-6">
          <h4 className="mb-4 text-sm font-semibold text-ink">Format Penulisan</h4>
          <dl className="divide-y divide-line/70 text-xs">
            {formatRows.map(([label, value]) => (
              <div key={label} className="grid grid-cols-1 gap-1 py-2.5 sm:grid-cols-[160px_minmax(0,1fr)] sm:gap-4">
                <dt className="font-medium text-muted">{label}</dt>
                <dd className="leading-5 text-ink">{value}</dd>
              </div>
            ))}
          </dl>
          <div className="mt-4 flex flex-wrap items-center justify-between gap-3 border-t border-line pt-4 text-xs">
            <div className="min-w-0">
              <span className="font-medium text-muted">Sumber: </span>
              {(() => {
                const docUrl = activeDetail.pedoman.urlDokumen || activeDetail.pedoman.urlHalaman;
                if (docUrl && /^https?:\/\//i.test(docUrl)) {
                  return (
                    <a
                      href={docUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 font-medium text-accent underline underline-offset-2 hover:text-ink"
                    >
                      {activeDetail.pedoman.judul}
                      <ExternalLink className="h-3 w-3 shrink-0" aria-hidden="true" />
                    </a>
                  );
                }
                return <span className="text-ink">{activeDetail.pedoman.judul}</span>;
              })()}
              <p className="mt-1 text-[11px] text-muted">
                Ringkasan disusun dari pedoman resmi; cocokkan selalu dengan pedoman terbaru dari kampus/prodimu.
              </p>
            </div>
            <Link
              href={`/dashboard/proyek-baru?campus=${encodeURIComponent(activeDetail.campus.slug)}&pedoman=${encodeURIComponent(activeDetail.pedoman.id)}&varian=${activeVariantIdx}`}
              className="inline-flex min-h-9 shrink-0 items-center rounded-md bg-ink px-3.5 text-xs font-semibold text-white hover:bg-accent"
            >
              Gunakan Pedoman Ini
            </Link>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
        <div className="relative flex-1">
          <label htmlFor={`catalog-search-${mode}`} className="sr-only">Cari pedoman kampus</label>
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted" aria-hidden="true" />
          <input
            id={`catalog-search-${mode}`}
            type="search"
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="Cari nama kampus, singkatan, kota, fakultas, atau prodi…"
            className="min-h-11 w-full rounded-md border border-line bg-paper pl-9 pr-3.5 text-sm text-ink placeholder:text-muted/65 focus-visible:border-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/20"
          />
        </div>
        <div className="w-full sm:w-40">
          <label htmlFor={`catalog-jenjang-${mode}`} className="sr-only">Filter jenjang</label>
          <select
            id={`catalog-jenjang-${mode}`}
            value={jenjang}
            onChange={(e) => setJenjang(e.target.value)}
            className="min-h-11 w-full rounded-md border border-line bg-paper px-3 text-sm text-ink focus-visible:border-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/20"
          >
            <option value="">Semua jenjang</option>
            <option value="S1">S1 / Skripsi</option>
            <option value="S2">S2 / Tesis</option>
            <option value="S3">S3 / Disertasi</option>
            <option value="D3">D3 / Vokasi</option>
          </select>
        </div>
      </div>

      <p className="text-xs tabular-nums text-muted">
        Menampilkan {items.length} dari {total} kampus tersedia (termasuk Pedoman Universal).
      </p>

      {loading ? (
        <div role="status" aria-live="polite" className="flex items-center gap-2 py-6 text-sm text-muted">
          <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> Memuat katalog pedoman…
        </div>
      ) : items.length === 0 ? (
        <div className="rounded-lg border border-dashed border-line bg-paper p-8 text-center">
          <Building2 className="mx-auto h-6 w-6 text-muted" aria-hidden="true" />
          <p className="mt-2 text-sm font-semibold text-ink">Kampus tidak ditemukan</p>
          <p className="mt-1 text-xs text-muted">Coba kata kunci lain atau pilih Pedoman Universal.</p>
        </div>
      ) : mode === "picker" ? (
        <div className="grid max-h-60 grid-cols-1 gap-2 overflow-y-auto pr-1 sm:grid-cols-2">
          {items.map((item) => {
            const isSelected = selectedId === item.defaultPedomanId;
            return (
              <button
                key={item.slug}
                type="button"
                onClick={() => openCampus(item.slug, item.defaultPedomanId)}
                className={`flex items-center gap-2.5 rounded-md border px-3 py-2 text-left transition-colors ${
                  isSelected
                    ? "border-accent bg-accent-soft/60 text-ink"
                    : "border-line bg-paper text-ink hover:border-accent/50"
                }`}
              >
                <CampusBadge logoUrl={item.logoUrl} singkatan={item.singkatan} nama={item.nama} />
                <span className="min-w-0 flex-1 truncate text-xs font-semibold">{item.nama}</span>
                {isSelected && <Check className="h-4 w-4 shrink-0 text-accent" aria-hidden="true" />}
              </button>
            );
          })}
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
          {items.map((item) => {
            const isSelected = selectedId === item.defaultPedomanId;
            return (
              <div
                key={item.slug}
                className={`flex flex-col justify-between gap-3 rounded-lg border p-4 transition-colors ${
                  isSelected ? "border-accent bg-accent-soft/50" : "border-line bg-paper hover:border-accent/50"
                }`}
              >
                <div className="flex items-start gap-3">
                  <CampusBadge logoUrl={item.logoUrl} singkatan={item.singkatan} nama={item.nama} />
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <h3 className="text-sm font-semibold text-ink">{item.nama}</h3>
                      {item.slug === "universal" && (
                        <span className="rounded bg-accent-soft px-1.5 py-0.5 text-[11px] font-semibold text-accent">
                          Rekomendasi
                        </span>
                      )}
                    </div>
                    <p className="mt-0.5 text-xs text-muted">
                      {item.singkatan}{item.kota ? ` · ${item.kota}` : ""} · {item.pedomanCount} pedoman
                      {item.jenjangList.length > 0 ? ` (${item.jenjangList.join(", ")})` : ""}
                    </p>
                    <p className="mt-1.5 line-clamp-2 text-xs leading-5 text-muted">{item.defaultJudul}</p>
                  </div>
                </div>

                <div className="flex items-center justify-end gap-2 border-t border-line/70 pt-3">
                  <button
                    type="button"
                    onClick={() => openCampus(item.slug, item.defaultPedomanId)}
                    className="inline-flex min-h-9 items-center rounded-md border border-line bg-canvas px-3 text-xs font-semibold text-ink hover:border-accent hover:text-accent"
                  >
                    Lihat Detail
                  </button>
                  <Link
                    href={`/dashboard/proyek-baru?campus=${encodeURIComponent(item.slug)}&pedoman=${encodeURIComponent(item.defaultPedomanId)}`}
                    className="inline-flex min-h-9 items-center rounded-md bg-ink px-3 text-xs font-semibold text-white hover:bg-accent"
                  >
                    Gunakan di Proyek Baru
                  </Link>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {loadingDetail && (
        <div role="status" aria-live="polite" className="flex items-center gap-2 text-xs text-muted">
          <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" /> Memuat detail pedoman…
        </div>
      )}

      {mode === "picker" && activeDetail && (
        <div className="rounded-lg border border-accent/30 bg-accent-soft/40 p-5 space-y-4">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="flex items-center gap-3">
              <CampusBadge
                logoUrl={activeDetail.campus.logoUrl}
                singkatan={activeDetail.campus.singkatan}
                nama={activeDetail.campus.nama}
              />
              <div>
                <h4 className="text-base font-semibold text-ink">{activeDetail.campus.nama}</h4>
                <p className="text-xs text-muted">{activeDetail.pedoman.judul}</p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => setActiveDetail(null)}
              className="text-xs font-semibold text-muted hover:text-ink"
            >
              Tutup
            </button>
          </div>

          {activeDetail.pedoman.varian.length > 0 && (
            <div className="space-y-2">
              <p className="text-xs font-semibold text-ink">Varian Struktur Bab</p>
              <div className="flex flex-wrap gap-2">
                {activeDetail.pedoman.varian.map((v, vIdx) => (
                  <button
                    key={v.nama}
                    type="button"
                    onClick={() => onSelectDetail?.(activeDetail, vIdx)}
                    className="inline-flex min-h-9 items-center gap-1.5 rounded-md bg-ink px-3 text-xs font-semibold text-white hover:bg-accent"
                  >
                    Pakai Varian: {v.nama} ({v.bab.length} Bab)
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
