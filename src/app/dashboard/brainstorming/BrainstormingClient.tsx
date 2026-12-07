"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { Check, Loader2, Lightbulb, Pencil, Trash2, Save, ExternalLink, X } from "lucide-react";
import { authFetch } from "@/lib/supabase";
import Select from "@/components/ui/Select";

const inputCls = "min-h-12 w-full rounded-md border border-line bg-paper px-3.5 text-base text-ink placeholder:text-muted/70 hover:border-muted/50 focus:border-accent focus:outline-none focus:ring-2 focus:ring-accent/15";
const labelCls = "mb-2 block text-sm font-semibold text-ink";
const LS_KEY = "skripsi_brainstorming";

interface BrainstormSource {
  title: string;
  authors: string[];
  year: number;
  journal?: string;
  doi?: string;
  url?: string;
  snippet?: string;
}

interface Recommendation {
  id: string;
  title: string;
  description: string;
  sources: BrainstormSource[];
}

function sourceLink(source: BrainstormSource): string | null {
  if (source.doi) return `https://doi.org/${source.doi.replace(/^https?:\/\/doi\.org\//i, "")}`;
  return source.url || null;
}

export default function BrainstormingPage() {
  const router = useRouter();
  const [topic, setTopic] = useState("");
  const [language, setLanguage] = useState("Indonesia");
  const [field, setField] = useState("");
  const [location, setLocation] = useState("");
  const [workType, setWorkType] = useState("Skripsi");
  const [method, setMethod] = useState("Kuantitatif");
  const [loading, setLoading] = useState(false);
  const [recs, setRecs] = useState<Recommendation[]>([]);
  const [error, setError] = useState("");
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editTitle, setEditTitle] = useState("");
  const [editDesc, setEditDesc] = useState("");

  // Muat hasil brainstorming tersimpan.
  useEffect(() => {
    queueMicrotask(() => {
      try {
        const raw = localStorage.getItem(LS_KEY);
        if (raw) setRecs(JSON.parse(raw) as Recommendation[]);
      } catch { /* abaikan */ }
    });
  }, []);

  const persist = (next: Recommendation[]) => {
    setRecs(next);
    try {
      localStorage.setItem(LS_KEY, JSON.stringify(next));
    } catch { /* abaikan */ }
  };

  const handleBrainstorm = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!topic.trim() || !field.trim()) {
      setError("Isi topik dan bidang ilmu untuk membuat rekomendasi.");
      return;
    }

    setLoading(true);
    setError("");
    try {
      const res = await authFetch("/api/brainstorming", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ topic, language, field, location, workType, method }),
      });

      const data = await res.json();
      if (res.ok) {
        const items: Recommendation[] = (data.recommendations || []).map((rec: Omit<Recommendation, "id">, idx: number) => ({
          id: `${Date.now()}-${idx}`,
          title: rec.title,
          description: rec.description,
          sources: Array.isArray(rec.sources) ? rec.sources : [],
        }));
        persist(items);
        if (!items.length) setError("Belum ada judul yang dihasilkan. Coba topik yang lebih spesifik.");
      } else {
        setError(data.error || "Gagal membuat rekomendasi judul. Coba lagi.");
      }
    } catch (err) {
      console.error(err);
      setError("Tidak dapat terhubung ke layanan. Periksa koneksi lalu coba lagi.");
    } finally {
      setLoading(false);
    }
  };

  const handleUseTitle = (title: string) => {
    router.push(`/dashboard/proyek-baru?title=${encodeURIComponent(title)}&method=${encodeURIComponent(method)}`);
  };

  const startEdit = (rec: Recommendation) => {
    setEditingId(rec.id);
    setEditTitle(rec.title);
    setEditDesc(rec.description);
  };

  const commitEdit = () => {
    if (!editingId) return;
    persist(recs.map((rec) => (rec.id === editingId ? { ...rec, title: editTitle.trim() || rec.title, description: editDesc.trim() || rec.description } : rec)));
    setEditingId(null);
  };

  const handleDelete = (id: string) => {
    persist(recs.filter((rec) => rec.id !== id));
  };

  return (
    <div className="w-full">
      <header className="max-w-2xl border-b border-line pb-10">
        <h1 className="text-[2rem] font-semibold leading-tight tracking-[-0.035em] sm:text-4xl">Temukan judul penelitian</h1>
        <p className="mt-3 text-base leading-7 text-muted">
          Jelaskan gagasan awal Anda. Rekomendasi akan mengikuti bidang ilmu, jenis karya, dan metode yang dipilih.
        </p>
      </header>

      <div className="mt-10 grid gap-12 lg:grid-cols-[minmax(0,1fr)_15rem] lg:gap-16">
        <form onSubmit={handleBrainstorm} className="min-w-0">
          <fieldset className="min-w-0">
            <legend className="text-lg font-semibold tracking-tight">Gagasan penelitian</legend>
            <p className="mt-1 text-sm leading-6 text-muted">Tuliskan fenomena atau persoalan yang ingin diteliti.</p>
            <div className="mt-6 space-y-6">
              <div>
                <label htmlFor="topik" className={labelCls}>Topik penelitian</label>
                <textarea
                  id="topik"
                  placeholder="Contoh: efektivitas pembelajaran jarak jauh bagi mahasiswa tingkat akhir"
                  value={topic}
                  onChange={(e) => setTopic(e.target.value)}
                  className={`${inputCls} min-h-28 resize-y py-3 leading-7`}
                  rows={3}
                  required
                />
              </div>
              <div className="grid gap-5 sm:grid-cols-2">
                <div>
                  <label htmlFor="bidang" className={labelCls}>Bidang ilmu</label>
                  <input
                    id="bidang"
                    type="text"
                    placeholder="Contoh: Informatika"
                    value={field}
                    onChange={(e) => setField(e.target.value)}
                    className={inputCls}
                    required
                  />
                </div>
                <div>
                  <label htmlFor="bahasa" className={labelCls}>Bahasa judul</label>
                  <Select
                    label="Bahasa judul"
                    value={language}
                    onChange={setLanguage}
                    options={[
                      { value: "Indonesia", label: "Bahasa Indonesia" },
                      { value: "Inggris", label: "Bahasa Inggris" },
                    ]}
                    className="min-h-12"
                  />
                </div>
              </div>
            </div>
          </fieldset>

          <fieldset className="mt-10 min-w-0 border-t border-line pt-8">
            <legend className="float-left w-full text-lg font-semibold tracking-tight">Ruang lingkup</legend>
            <p className="clear-both pt-1 text-sm leading-6 text-muted">Bantu AI mempersempit rekomendasi.</p>
            <div className="clear-both mt-6 grid gap-5 sm:grid-cols-2">
              <div>
                <label htmlFor="jenis-karya" className={labelCls}>Jenis karya</label>
                <Select
                  label="Jenis karya"
                  value={workType}
                  onChange={setWorkType}
                  options={[
                    { value: "Skripsi", label: "Skripsi (S1)" },
                    { value: "Artikel Ilmiah", label: "Ubah skripsi ke artikel" },
                  ]}
                  className="min-h-12"
                />
              </div>
              <div>
                <label htmlFor="metode" className={labelCls}>Metode penelitian</label>
                <Select
                  label="Metode penelitian"
                  value={method}
                  onChange={setMethod}
                  options={[
                    { value: "Kualitatif", label: "Kualitatif" },
                    { value: "Kuantitatif", label: "Kuantitatif" },
                    { value: "Mixed Method", label: "Mixed method" },
                    { value: "Studi Pustaka", label: "Studi pustaka" },
                    { value: "R&D", label: "R&D" },
                    { value: "Eksperimen", label: "Eksperimen / rekayasa" },
                  ]}
                  className="min-h-12"
                />
              </div>
              <div className="sm:col-span-2">
                <label htmlFor="lokasi" className={labelCls}>Lokasi penelitian <span className="font-normal text-muted">(opsional)</span></label>
                <input
                  id="lokasi"
                  type="text"
                  placeholder="Contoh: Universitas Indonesia, Depok"
                  value={location}
                  onChange={(e) => setLocation(e.target.value)}
                  className={inputCls}
                />
              </div>
            </div>
          </fieldset>

          {error ? (
            <p role="alert" className="mt-6 rounded-md border border-red-200 bg-red-50 px-4 py-3 text-sm leading-6 text-red-800">{error}</p>
          ) : null}

          <button
            type="submit"
            disabled={loading}
            className="mt-8 inline-flex min-h-12 w-full items-center justify-center gap-2 rounded-md bg-ink px-5 text-[0.9375rem] font-semibold text-white hover:bg-accent disabled:opacity-50 sm:w-auto"
          >
            {loading ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> : <Lightbulb className="h-4 w-4" aria-hidden="true" />}
            {loading ? "Menyusun rekomendasi..." : "Buat 10 rekomendasi judul"}
          </button>
        </form>

        <aside className="h-fit border-t border-line pt-6 lg:border-l lg:border-t-0 lg:pl-7 lg:pt-0">
          <h2 className="text-sm font-semibold">Agar judul lebih terarah</h2>
          <ul className="mt-4 space-y-3 text-sm leading-6 text-muted">
            <li>Sebutkan objek atau fenomena yang spesifik.</li>
            <li>Tambahkan lokasi jika penelitian terikat tempat.</li>
            <li>Pilih metode yang sesuai kemampuan pengumpulan data.</li>
          </ul>
        </aside>
      </div>

      {recs.length > 0 ? (
        <section aria-labelledby="hasil-judul" className="mt-14 border-t border-line pt-10">
          <div className="flex flex-col gap-2 sm:flex-row sm:items-end sm:justify-between">
            <div>
              <h2 id="hasil-judul" className="text-2xl font-semibold tracking-[-0.025em] text-ink">Pilihan judul</h2>
              <p className="mt-1 text-sm text-muted">Pilih judul yang paling sesuai untuk langsung dibawa ke formulir proyek baru.</p>
            </div>
            <span className="inline-flex w-fit items-center rounded-full border border-line bg-paper px-3 py-1 text-xs font-semibold tabular-nums text-muted">
              {recs.length} rekomendasi
            </span>
          </div>

          <ol className="mt-6 space-y-4">
            {recs.map((rec, idx) => {
              const isEditing = editingId === rec.id;
              return (
                <li key={rec.id} className="rounded-lg border border-line bg-paper p-5 shadow-card sm:p-6">
                  <div className="flex flex-wrap items-center justify-between gap-3 border-b border-line/70 pb-4">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="inline-flex items-center rounded-md bg-accent-soft px-2.5 py-1 text-xs font-semibold tabular-nums text-accent">
                        #{String(idx + 1).padStart(2, "0")}
                      </span>
                      <span className="rounded-md border border-line bg-canvas px-2.5 py-1 text-xs font-medium text-muted">
                        {method}
                      </span>
                      <span className="rounded-md border border-line bg-canvas px-2.5 py-1 text-xs font-medium tabular-nums text-muted">
                        {rec.sources.length} referensi
                      </span>
                    </div>

                    {!isEditing ? (
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => handleUseTitle(rec.title)}
                          className="inline-flex min-h-9 items-center justify-center gap-1.5 rounded-md bg-ink px-3.5 text-xs font-semibold text-white transition-colors hover:bg-accent"
                        >
                          <Check className="h-3.5 w-3.5" aria-hidden="true" />
                          Gunakan judul
                        </button>
                        <button
                          type="button"
                          onClick={() => startEdit(rec)}
                          className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-md border border-line bg-canvas text-muted hover:border-accent hover:text-accent"
                          aria-label={`Edit ${rec.title}`}
                        >
                          <Pencil className="h-3.5 w-3.5" aria-hidden="true" />
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDelete(rec.id)}
                          className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-md border border-line bg-canvas text-muted hover:border-red-200 hover:bg-red-50 hover:text-red-700"
                          aria-label={`Hapus ${rec.title}`}
                        >
                          <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                        </button>
                      </div>
                    ) : null}
                  </div>

                  <div className="mt-4 min-w-0 space-y-3">
                    {isEditing ? (
                      <div className="space-y-2.5">
                        <input
                          value={editTitle}
                          onChange={(e) => setEditTitle(e.target.value)}
                          className={`${inputCls} min-h-10 text-sm`}
                          aria-label="Judul rekomendasi"
                        />
                        <textarea
                          value={editDesc}
                          onChange={(e) => setEditDesc(e.target.value)}
                          rows={3}
                          className={`${inputCls} min-h-20 resize-y py-2 text-sm`}
                          aria-label="Deskripsi rekomendasi"
                        />
                        <div className="flex gap-2">
                          <button type="button" onClick={commitEdit} className="inline-flex min-h-9 items-center gap-1.5 rounded-md bg-ink px-3 text-xs font-semibold text-white hover:bg-accent">
                            <Save className="h-3.5 w-3.5" aria-hidden="true" /> Simpan
                          </button>
                          <button type="button" onClick={() => setEditingId(null)} className="inline-flex min-h-9 items-center gap-1.5 rounded-md border border-line px-3 text-xs font-semibold text-muted hover:text-ink">
                            <X className="h-3.5 w-3.5" aria-hidden="true" /> Batal
                          </button>
                        </div>
                      </div>
                    ) : (
                      <>
                        <h3 className="text-lg font-semibold leading-7 tracking-[-0.015em] text-ink">{rec.title}</h3>
                        {rec.description ? <p className="text-sm leading-6 text-muted">{rec.description}</p> : null}
                        {rec.sources.length > 0 ? (
                          <div className="rounded-md border border-line/80 bg-canvas p-3.5">
                            <p className="mb-2 text-[11px] font-semibold uppercase tracking-wide text-muted">
                              Referensi Pendukung ({rec.sources.length})
                            </p>
                            <ul className="space-y-1.5">
                              {rec.sources.map((source, sIdx) => {
                                const link = sourceLink(source);
                                return (
                                  <li key={`${source.title}-${sIdx}`} className="text-xs leading-5 text-muted">
                                    <span className="inline-flex items-start gap-1.5">
                                      <span className="text-accent" aria-hidden="true">•</span>
                                      <span>
                                        {source.authors.slice(0, 3).join(", ")}
                                        {source.authors.length > 0 ? " " : ""}({source.year}). {source.title}
                                        {source.journal ? `. ${source.journal}` : ""}
                                        {link ? (
                                          <>
                                            {" "}
                                            <a
                                              href={link}
                                              target="_blank"
                                              rel="noopener noreferrer"
                                              className="inline-flex items-center gap-0.5 font-semibold text-accent hover:underline"
                                            >
                                              {source.doi ? "DOI" : "Tautan"}
                                              <ExternalLink className="h-3 w-3" aria-hidden="true" />
                                            </a>
                                          </>
                                        ) : null}
                                      </span>
                                    </span>
                                  </li>
                                );
                              })}
                            </ul>
                          </div>
                        ) : null}
                      </>
                    )}
                  </div>
                </li>
              );
            })}
          </ol>
          <p className="mt-5 text-sm leading-6 text-muted">Judul yang dipilih akan dibawa ke formulir proyek baru dan masih dapat Anda ubah.</p>
        </section>
      ) : null}
    </div>
  );
}
