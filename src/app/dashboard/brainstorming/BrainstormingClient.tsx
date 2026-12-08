"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import {
  Check,
  Loader2,
  Lightbulb,
  Pencil,
  Trash2,
  Save,
  ExternalLink,
  X,
  Sparkles,
} from "lucide-react";
import { authFetch } from "@/lib/supabase";
import Select from "@/components/ui/Select";
import { saveBrainstormHandoff } from "@/lib/brainstorm-handoff";
import { AUTO_METHOD_VALUE, isAutoMethod } from "@/lib/brainstorm-combine";

const inputCls =
  "min-h-12 w-full rounded-md border border-line bg-paper px-3.5 text-base text-ink placeholder:text-muted/70 hover:border-muted/50 focus-visible:border-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/15";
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
  method?: string;
  isCombined?: boolean;
  sourceNote?: string;
  sources: BrainstormSource[];
}

function sourceLink(source: BrainstormSource): string | null {
  if (source.doi)
    return `https://doi.org/${source.doi.replace(/^https?:\/\/doi\.org\//i, "")}`;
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
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [combineCount, setCombineCount] = useState<1 | 3 | 5>(3);
  const [combineFocus, setCombineFocus] = useState("");
  const [combining, setCombining] = useState(false);

  // Muat hasil brainstorming tersimpan.
  useEffect(() => {
    queueMicrotask(() => {
      try {
        const raw = localStorage.getItem(LS_KEY);
        if (raw) setRecs(JSON.parse(raw) as Recommendation[]);
      } catch {
        /* abaikan */
      }
    });
  }, []);

  const persist = (next: Recommendation[]) => {
    setRecs(next);
    try {
      localStorage.setItem(LS_KEY, JSON.stringify(next));
    } catch {
      /* abaikan */
    }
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
        body: JSON.stringify({
          topic,
          language,
          field,
          location,
          workType,
          method,
        }),
      });

      const data = await res.json();
      if (res.ok) {
        const items: Recommendation[] = (data.recommendations || []).map(
          (rec: Omit<Recommendation, "id">, idx: number) => ({
            id: `${Date.now()}-${idx}`,
            title: rec.title,
            description: rec.description,
            method: rec.method,
            isCombined: false,
            sources: Array.isArray(rec.sources) ? rec.sources : [],
          })
        );
        if (items.length) {
          persist([...items, ...recs]);
        } else {
          setError(
            "Belum ada judul yang dihasilkan. Coba topik yang lebih spesifik."
          );
        }
      } else {
        setError(data.error || "Gagal membuat rekomendasi judul. Coba lagi.");
      }
    } catch (err) {
      console.error(err);
      setError(
        "Tidak dapat terhubung ke layanan. Periksa koneksi lalu coba lagi."
      );
    } finally {
      setLoading(false);
    }
  };

  const toggleSelect = (id: string) => {
    setSelectedIds((prev) => {
      if (prev.includes(id)) return prev.filter((item) => item !== id);
      if (prev.length >= 5) return prev;
      return [...prev, id];
    });
  };

  const handleCombine = async () => {
    const selected = recs.filter((r) => selectedIds.includes(r.id));
    if (selected.length < 2 || combining) return;

    setCombining(true);
    setError("");
    try {
      const res = await authFetch("/api/brainstorming", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "combine",
          selected: selected.map((r) => ({
            title: r.title,
            description: r.description,
            method: r.method,
            sources: r.sources,
          })),
          count: combineCount,
          focusNote: combineFocus,
          field,
          location,
          language,
          workType,
          method,
        }),
      });
      const data = await res.json();
      if (res.ok) {
        const items: Recommendation[] = (data.recommendations || []).map(
          (rec: Omit<Recommendation, "id">, idx: number) => ({
            id: `${Date.now()}-comb-${idx}`,
            title: rec.title,
            description: rec.description,
            method: rec.method,
            isCombined: true,
            sources: Array.isArray(rec.sources) ? rec.sources : [],
          })
        );
        if (items.length) {
          persist([...items, ...recs]);
          setSelectedIds([]);
          setCombineFocus("");
        } else {
          setError("Gagal menggabungkan judul. Coba pilih kombinasi lain.");
        }
      } else {
        setError(data.error || "Gagal menggabungkan rekomendasi judul.");
      }
    } catch (err) {
      console.error(err);
      setError("Tidak dapat terhubung ke layanan AI saat menggabungkan judul.");
    } finally {
      setCombining(false);
    }
  };

  const handleUseTitle = (rec: Recommendation) => {
    const chosenMethod =
      rec.method || (isAutoMethod(method) ? "Kualitatif" : method);
    saveBrainstormHandoff({
      title: rec.title,
      description: rec.description,
      topic,
      field,
      location,
      method: chosenMethod,
      sources: rec.sources,
    });
    router.push(
      `/dashboard/proyek-baru?title=${encodeURIComponent(rec.title)}&method=${encodeURIComponent(chosenMethod)}`
    );
  };

  const startEdit = (rec: Recommendation) => {
    setEditingId(rec.id);
    setEditTitle(rec.title);
    setEditDesc(rec.description);
  };

  const commitEdit = () => {
    if (!editingId) return;
    persist(
      recs.map((rec) =>
        rec.id === editingId
          ? {
              ...rec,
              title: editTitle.trim() || rec.title,
              description: editDesc.trim() || rec.description,
            }
          : rec
      )
    );
    setEditingId(null);
  };

  const handleDelete = (id: string) => {
    setSelectedIds((prev) => prev.filter((item) => item !== id));
    persist(recs.filter((rec) => rec.id !== id));
  };

  return (
    <div className="w-full">
      <header className="max-w-2xl border-b border-line pb-5">
        <h1 className="text-balance text-3xl font-bold leading-tight tracking-[-0.03em] sm:text-4xl">
          Temukan Judul Penelitian
        </h1>
        <p className="mt-1.5 text-base text-muted">
          Jelaskan gagasan awal Anda. Rekomendasi akan mengikuti bidang ilmu,
          jenis karya, dan metode yang dipilih.
        </p>
      </header>

      <div className="mt-6 grid gap-8 lg:grid-cols-[minmax(21rem,26rem)_minmax(0,1fr)] lg:items-start">
        <form
          onSubmit={handleBrainstorm}
          className="min-w-0 lg:sticky lg:top-6"
        >
          <fieldset className="min-w-0">
            <legend className="text-lg font-bold tracking-tight">
              Gagasan Penelitian
            </legend>
            <p className="mt-1 text-sm text-muted">
              Tuliskan fenomena atau persoalan yang ingin diteliti.
            </p>
            <div className="mt-4 space-y-4">
              <div>
                <label htmlFor="topik" className={labelCls}>
                  Topik Penelitian
                </label>
                <textarea
                  id="topik"
                  placeholder="Contoh: efektivitas pembelajaran jarak jauh bagi mahasiswa tingkat akhir"
                  value={topic}
                  onChange={(e) => setTopic(e.target.value)}
                  className={`${inputCls} min-h-24 resize-y py-2.5 leading-6`}
                  rows={3}
                  required
                />
              </div>
              <div className="grid gap-4 sm:grid-cols-2">
                <div>
                  <label htmlFor="bidang" className={labelCls}>
                    Bidang Ilmu
                  </label>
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
                  <label htmlFor="bahasa" className={labelCls}>
                    Bahasa Judul
                  </label>
                  <Select
                    label="Bahasa Judul"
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

          <fieldset className="mt-6 min-w-0 border-t border-line pt-6">
            <legend className="float-left w-full text-lg font-bold tracking-tight">
              Ruang Lingkup
            </legend>
            <p className="clear-both pt-1 text-sm text-muted">
              Bantu AI mempersempit rekomendasi.
            </p>
            <div className="clear-both mt-4 grid gap-4 sm:grid-cols-2">
              <div>
                <label htmlFor="jenis-karya" className={labelCls}>
                  Jenis Karya
                </label>
                <Select
                  label="Jenis Karya"
                  value={workType}
                  onChange={setWorkType}
                  options={[
                    { value: "Skripsi", label: "Skripsi (S1)" },
                    {
                      value: "Artikel Ilmiah",
                      label: "Ubah Skripsi ke Artikel",
                    },
                  ]}
                  className="min-h-12"
                />
              </div>
              <div>
                <label htmlFor="metode" className={labelCls}>
                  Metode Penelitian
                </label>
                <Select
                  label="Metode Penelitian"
                  value={method}
                  onChange={setMethod}
                  options={[
                    {
                      value: AUTO_METHOD_VALUE,
                      label: "Belum Tahu (Biarkan AI Menentukan)",
                    },
                    { value: "Kualitatif", label: "Kualitatif" },
                    { value: "Kuantitatif", label: "Kuantitatif" },
                    { value: "Mixed Method", label: "Mixed Method" },
                    { value: "Studi Pustaka", label: "Studi Pustaka" },
                    { value: "R&D", label: "R&D" },
                    { value: "Eksperimen", label: "Eksperimen / Rekayasa" },
                  ]}
                  className="min-h-12"
                />
              </div>
              <div className="sm:col-span-2">
                <label htmlFor="lokasi" className={labelCls}>
                  Lokasi Penelitian{" "}
                  <span className="font-normal text-muted">(opsional)</span>
                </label>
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
            <p
              role="alert"
              className="mt-5 rounded-md border border-red-200 bg-red-50 px-4 py-3 text-sm leading-6 text-red-800 dark:border-red-800/60 dark:bg-red-950/40 dark:text-red-300"
            >
              {error}
            </p>
          ) : null}

          <button
            type="submit"
            disabled={loading}
            className="mt-6 inline-flex min-h-12 w-full items-center justify-center gap-2 rounded-md bg-ink px-5 text-sm font-bold text-white hover:bg-accent disabled:opacity-50 sm:w-auto"
          >
            {loading ? (
              <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
            ) : (
              <Lightbulb className="h-4 w-4" aria-hidden="true" />
            )}
            {loading ? "Menyusun rekomendasi…" : "Buat 10 Rekomendasi Judul"}
          </button>
        </form>

        <div className="min-w-0">
          {recs.length > 0 ? (
            <section aria-labelledby="hasil-judul">
              <div className="flex flex-col gap-2 sm:flex-row sm:items-end sm:justify-between">
                <div>
                  <h2
                    id="hasil-judul"
                    className="text-2xl font-bold tracking-[-0.025em] text-ink"
                  >
                    Pilihan Judul
                  </h2>
                  <p className="mt-1 text-sm text-muted">
                    Pilih judul untuk dibawa ke proyek baru, atau centang 2–5
                    judul untuk digabung dengan AI.
                  </p>
                </div>
                <span className="inline-flex w-fit items-center rounded-full border border-line bg-paper px-3 py-1 text-xs font-bold tabular-nums text-muted">
                  {recs.length} rekomendasi
                </span>
              </div>

              {selectedIds.length >= 2 && (
                <div className="mt-4 space-y-3 rounded-lg border border-accent/40 bg-accent-soft/40 p-4">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <Sparkles className="h-4 w-4 text-accent" />
                      <span className="text-sm font-bold text-ink">
                        {selectedIds.length}/5 judul dipilih untuk digabungkan
                      </span>
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-xs font-semibold text-muted">
                        Hasil:
                      </span>
                      {([1, 3, 5] as const).map((n) => (
                        <button
                          key={n}
                          type="button"
                          onClick={() => setCombineCount(n)}
                          className={`rounded-md border px-2.5 py-1 text-xs font-bold ${
                            combineCount === n
                              ? "border-accent bg-ink text-white"
                              : "border-line bg-paper text-ink hover:border-accent"
                          }`}
                        >
                          {n} Judul
                        </button>
                      ))}
                      <button
                        type="button"
                        onClick={() => setSelectedIds([])}
                        className="rounded-md border border-line bg-paper px-2.5 py-1 text-xs font-semibold text-muted hover:text-ink"
                      >
                        Batal Pilih
                      </button>
                    </div>
                  </div>
                  <div className="flex flex-col gap-2 sm:flex-row">
                    <input
                      type="text"
                      value={combineFocus}
                      onChange={(e) => setCombineFocus(e.target.value)}
                      placeholder="Arahan gabungan (opsional), mis. ambil variabel judul 1 + lokasi judul 2…"
                      className="min-h-10 flex-1 rounded-md border border-line bg-paper px-3 text-sm text-ink placeholder:text-muted/70 focus-visible:border-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/15"
                    />
                    <button
                      type="button"
                      disabled={combining}
                      onClick={() => void handleCombine()}
                      className="inline-flex min-h-10 items-center justify-center gap-1.5 rounded-md bg-ink px-4 text-sm font-bold text-white hover:bg-accent disabled:opacity-50"
                    >
                      {combining ? (
                        <Loader2 className="h-4 w-4 animate-spin" />
                      ) : (
                        <Sparkles className="h-4 w-4" />
                      )}
                      {combining ? "Menggabungkan..." : "Gabungkan dengan AI"}
                    </button>
                  </div>
                </div>
              )}

              <ol className="mt-5 space-y-4">
                {recs.map((rec, idx) => {
                  const isEditing = editingId === rec.id;
                  const isSelected = selectedIds.includes(rec.id);
                  const selectionFull = selectedIds.length >= 5 && !isSelected;
                  return (
                    <li
                      key={rec.id}
                      className={`rounded-lg border p-4 shadow-card transition-colors sm:p-5 ${
                        isSelected
                          ? "border-accent bg-accent-soft/20"
                          : "border-line bg-paper"
                      }`}
                    >
                      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-line/70 pb-3">
                        <div className="flex flex-wrap items-center gap-2">
                          <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-md border border-line bg-canvas px-2 py-1 text-xs font-semibold text-ink hover:border-accent">
                            <input
                              type="checkbox"
                              checked={isSelected}
                              disabled={selectionFull}
                              onChange={() => toggleSelect(rec.id)}
                              aria-label={`Pilih judul ${rec.title} untuk digabungkan`}
                              className="accent-accent"
                            />
                            <span>Pilih</span>
                          </label>
                          <span className="inline-flex items-center rounded-md bg-accent-soft px-2.5 py-1 text-xs font-bold tabular-nums text-accent">
                            #{String(idx + 1).padStart(2, "0")}
                          </span>
                          {rec.isCombined && (
                            <span className="inline-flex items-center gap-1 rounded-md bg-emerald-500/15 px-2.5 py-1 text-xs font-bold text-emerald-700 dark:text-emerald-300">
                              <Sparkles className="h-3 w-3" />
                              Hasil Gabungan
                            </span>
                          )}
                          <span className="rounded-md border border-line bg-canvas px-2.5 py-1 text-xs font-semibold text-muted">
                            {rec.method ||
                              (isAutoMethod(method) ? "Ditentukan AI" : method)}
                          </span>
                          <span className="rounded-md border border-line bg-canvas px-2.5 py-1 text-xs font-semibold tabular-nums text-muted">
                            {rec.sources.length} referensi
                          </span>
                        </div>

                        {!isEditing ? (
                          <div className="flex items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => handleUseTitle(rec)}
                              className="inline-flex min-h-9 items-center justify-center gap-1.5 rounded-md bg-ink px-3.5 text-xs font-bold text-white transition-colors hover:bg-accent"
                            >
                              <Check
                                className="h-3.5 w-3.5"
                                aria-hidden="true"
                              />
                              Gunakan Judul
                            </button>
                            <button
                              type="button"
                              onClick={() => startEdit(rec)}
                              className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-md border border-line bg-canvas text-muted hover:border-accent hover:text-accent"
                              aria-label={`Edit ${rec.title}`}
                            >
                              <Pencil
                                className="h-3.5 w-3.5"
                                aria-hidden="true"
                              />
                            </button>
                            <button
                              type="button"
                              onClick={() => handleDelete(rec.id)}
                              className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-md border border-line bg-canvas text-muted hover:border-red-200 hover:bg-red-50 hover:text-red-700"
                              aria-label={`Hapus ${rec.title}`}
                            >
                              <Trash2
                                className="h-3.5 w-3.5"
                                aria-hidden="true"
                              />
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
                              <button
                                type="button"
                                onClick={commitEdit}
                                className="inline-flex min-h-9 items-center gap-1.5 rounded-md bg-ink px-3 text-xs font-semibold text-white hover:bg-accent"
                              >
                                <Save
                                  className="h-3.5 w-3.5"
                                  aria-hidden="true"
                                />{" "}
                                Simpan
                              </button>
                              <button
                                type="button"
                                onClick={() => setEditingId(null)}
                                className="inline-flex min-h-9 items-center gap-1.5 rounded-md border border-line px-3 text-xs font-semibold text-muted hover:text-ink"
                              >
                                <X className="h-3.5 w-3.5" aria-hidden="true" />{" "}
                                Batal
                              </button>
                            </div>
                          </div>
                        ) : (
                          <>
                            <h3 className="text-lg font-semibold leading-7 tracking-[-0.015em] text-ink">
                              {rec.title}
                            </h3>
                            {rec.description ? (
                              <p className="text-sm leading-6 text-muted">
                                {rec.description}
                              </p>
                            ) : null}
                            {rec.sources.length > 0 ? (
                              <div className="rounded-md border border-line/80 bg-canvas p-3.5">
                                <p className="mb-2 text-[11px] font-semibold uppercase tracking-wide text-muted">
                                  Referensi Pendukung ({rec.sources.length})
                                </p>
                                {rec.sourceNote ? (
                                  <p className="mb-2 text-xs text-amber-700">
                                    {rec.sourceNote}
                                  </p>
                                ) : null}
                                <ul className="space-y-1.5">
                                  {rec.sources.map((source, sIdx) => {
                                    const link = sourceLink(source);
                                    return (
                                      <li
                                        key={`${source.title}-${sIdx}`}
                                        className="text-xs leading-5 text-muted"
                                      >
                                        <span className="inline-flex items-start gap-1.5">
                                          <span
                                            className="text-accent"
                                            aria-hidden="true"
                                          >
                                            •
                                          </span>
                                          <span>
                                            {source.authors
                                              .slice(0, 3)
                                              .join(", ")}
                                            {source.authors.length > 0
                                              ? " "
                                              : ""}
                                            ({source.year}). {source.title}
                                            {source.journal
                                              ? `. ${source.journal}`
                                              : ""}
                                            {link &&
                                            /^https?:\/\//i.test(link) ? (
                                              <>
                                                {" "}
                                                <a
                                                  href={link}
                                                  target="_blank"
                                                  rel="noopener noreferrer"
                                                  className="inline-flex items-center gap-0.5 font-semibold text-accent hover:underline"
                                                >
                                                  {source.doi
                                                    ? "DOI"
                                                    : "Tautan"}
                                                  <ExternalLink
                                                    className="h-3 w-3"
                                                    aria-hidden="true"
                                                  />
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
              <p className="mt-5 text-sm leading-6 text-muted">
                Judul yang dipilih akan dibawa ke formulir proyek baru dan masih
                dapat Anda ubah.
              </p>
            </section>
          ) : (
            <aside className="h-fit rounded-lg border border-line bg-paper p-5">
              <h2 className="text-sm font-bold text-ink">
                Agar Judul Lebih Terarah
              </h2>
              <ul className="mt-3 space-y-2.5 text-sm leading-relaxed text-muted">
                <li>Sebutkan objek atau fenomena yang spesifik.</li>
                <li>Tambahkan lokasi jika penelitian terikat tempat.</li>
                <li>Pilih metode yang sesuai kemampuan pengumpulan data.</li>
              </ul>
            </aside>
          )}
        </div>
      </div>
    </div>
  );
}
