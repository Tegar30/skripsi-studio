"use client";

import { useEffect, useMemo, useState } from "react";
import ConfirmDialog from "@/components/ui/ConfirmDialog";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowRight, FilePlus2, Lightbulb, Loader2, Pencil, Search, Trash2 } from "lucide-react";
import { authFetch } from "@/lib/supabase";
import { clearLocalProjectCache } from "@/lib/project-store";

interface Project {
  id: string;
  title: string;
  method: string;
  stage: string;
  updated_at: string;
}

const stages: Record<string, string> = {
  pra_proposal: "Pra-proposal",
  proposal: "Proposal",
  full: "Skripsi penuh",
};

export default function ProyekClient() {
  const router = useRouter();
  const [projects, setProjects] = useState<Project[]>([]);
  const [query, setQuery] = useState("");
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let cancelled = false;
    const load = async () => {
      let redirected = false;
      try {
        const res = await authFetch("/api/projects");
        if (res.status === 401) {
          redirected = true;
          clearLocalProjectCache();
          if (!cancelled) router.replace("/login?redirect=%2Fdashboard%2Fproyek");
          return;
        }
        if (res.ok) {
          const data = await res.json();
          if (!cancelled) {
            const list = (data.projects || []) as Project[];
            setProjects(list);
            try {
              localStorage.setItem("skripsi_projects", JSON.stringify(list));
            } catch { /* abaikan jika localStorage penuh */ }
          }
        }
      } finally {
        if (!cancelled && !redirected) setLoading(false);
      }
    };
    load();
    return () => { cancelled = true; };
  }, [router]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return projects;
    return projects.filter((p) => {
      const stageLabel = (stages[p.stage] ?? p.stage).toLowerCase();
      return (
        p.title.toLowerCase().includes(q) ||
        p.method.toLowerCase().includes(q) ||
        stageLabel.includes(q)
      );
    });
  }, [projects, query]);

  const [pendingDeleteId, setPendingDeleteId] = useState<string | null>(null);

  const handleDelete = (id: string) => {
    setPendingDeleteId(id);
  };

  const confirmDelete = async () => {
    const id = pendingDeleteId;
    setPendingDeleteId(null);
    if (!id) return;
    const prev = projects;
    const updated = projects.filter((p) => p.id !== id);
    setProjects(updated);
    try {
      const res = await authFetch(`/api/projects?id=${encodeURIComponent(id)}`, { method: "DELETE" });
      if (res.status === 401) {
        clearLocalProjectCache();
        router.replace("/login?redirect=%2Fdashboard%2Fproyek");
        return;
      }
      if (!res.ok) {
        setProjects(prev);
        return;
      }
      try {
        localStorage.setItem("skripsi_projects", JSON.stringify(updated));
        localStorage.removeItem(`project_${id}`);
      } catch { /* abaikan */ }
    } catch {
      setProjects(prev);
    }
  };

  if (loading) {
    return (
      <div role="status" aria-live="polite" className="flex min-h-[40vh] items-center justify-center gap-2 text-sm text-muted">
        <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
        Memuat proyek…
      </div>
    );
  }

  return (
    <div className="w-full">
      <header className="flex flex-col justify-between gap-4 border-b border-line pb-5 sm:flex-row sm:items-end">
        <div>
          <h1 className="text-balance text-3xl font-bold leading-tight tracking-[-0.03em] text-ink sm:text-4xl">
            Daftar Proyek
          </h1>
          <p className="mt-1.5 max-w-2xl text-base text-muted">
            Kelola seluruh naskah skripsi Anda, lanjutkan penulisan bab, atau ubah konfigurasi penelitian.
          </p>
        </div>

        {projects.length > 0 && (
          <div className="relative w-full sm:w-72 shrink-0">
            <label htmlFor="cari-proyek" className="sr-only">Cari proyek</label>
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted" aria-hidden="true" />
            <input
              id="cari-proyek"
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Cari judul atau metode…"
              className="min-h-11 w-full rounded-md border border-line bg-paper pl-9 pr-3.5 text-sm text-ink placeholder:text-muted/65 focus-visible:border-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/20"
            />
          </div>
        )}
      </header>

      <section aria-labelledby="daftar-proyek" className="mt-5">
        <div className="mb-3 flex items-baseline gap-3">
          <h2 id="daftar-proyek" className="text-lg font-bold tracking-tight text-ink">Semua Proyek</h2>
          <span className="text-sm font-medium tabular-nums text-muted">
            {filtered.length}{query.trim() ? ` dari ${projects.length}` : ""} proyek
          </span>
        </div>

        {projects.length === 0 ? (
          <div className="grid overflow-hidden rounded-lg border border-line bg-paper md:grid-cols-[1.15fr_0.85fr]">
            <div className="p-6 sm:p-8 lg:p-10">
              <FilePlus2 className="h-7 w-7 text-accent" strokeWidth={1.6} aria-hidden="true" />
              <h3 className="mt-5 text-2xl font-bold tracking-[-0.025em]">Belum Ada Proyek</h3>
              <p className="mt-2 max-w-md text-[0.9375rem] leading-6 text-muted">
                Buat proyek untuk menentukan metode, susunan bab, pedoman kampus, dan referensi. Setelah itu, Anda dapat langsung menulis per sub-bab.
              </p>
              <Link
                href="/dashboard/proyek-baru"
                className="mt-6 inline-flex min-h-11 items-center gap-2 rounded-md bg-ink px-5 text-sm font-bold text-white hover:bg-accent"
              >
                Siapkan Proyek Pertama
                <ArrowRight className="h-4 w-4" aria-hidden="true" />
              </Link>
            </div>
            <div className="border-t border-line bg-accent-soft p-6 sm:p-8 md:border-l md:border-t-0">
              <Lightbulb className="h-6 w-6 text-accent" strokeWidth={1.7} aria-hidden="true" />
              <h3 className="mt-4 text-lg font-bold">Belum Menemukan Judul?</h3>
              <p className="mt-2 text-sm leading-6 text-muted">
                Gunakan brainstorming untuk mengembangkan topik menjadi beberapa pilihan judul yang lebih terarah.
              </p>
              <Link
                href="/dashboard/brainstorming"
                className="mt-5 inline-flex min-h-11 items-center gap-2 rounded-md border border-accent/30 bg-paper px-4 text-sm font-bold text-accent hover:border-accent"
              >
                Cari Gagasan Judul
                <ArrowRight className="h-4 w-4" aria-hidden="true" />
              </Link>
            </div>
          </div>
        ) : filtered.length === 0 ? (
          <div className="rounded-lg border border-dashed border-line bg-paper p-8 text-center">
            <p className="text-base font-bold text-ink">Tidak Ada Proyek yang Cocok</p>
            <p className="mt-1 text-sm text-muted">Coba kata kunci lain atau hapus pencarian.</p>
            <button
              type="button"
              onClick={() => setQuery("")}
              className="mt-4 inline-flex min-h-10 items-center rounded-md border border-line bg-canvas px-4 text-xs font-bold text-ink hover:border-accent hover:text-accent"
            >
              Reset Pencarian
            </button>
          </div>
        ) : (
          <ol className="border-t border-line">
            {filtered.map((project) => (
              <li key={project.id} className="group grid gap-4 border-b border-line py-4 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-center sm:gap-6">
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs font-semibold text-muted">
                    <span>{project.method}</span>
                    <span aria-hidden="true">/</span>
                    <span>{stages[project.stage] ?? project.stage}</span>
                  </div>
                  <h3 className="mt-1.5 max-w-3xl text-lg font-bold leading-snug tracking-[-0.015em] text-ink sm:text-xl">
                    <Link href={`/dashboard/studio/${project.id}`} className="hover:text-accent hover:underline hover:decoration-line hover:underline-offset-4">
                      {project.title}
                    </Link>
                  </h3>
                  <p className="mt-1.5 text-sm text-muted">
                    Diperbarui {new Date(project.updated_at).toLocaleDateString("id-ID", { day: "numeric", month: "long", year: "numeric" })}
                  </p>
                </div>
                <div className="flex items-center gap-2 sm:justify-end">
                  <Link
                    href={`/dashboard/studio/${project.id}`}
                    className="inline-flex min-h-11 flex-1 items-center justify-center gap-2 rounded-md border border-line bg-paper px-4 text-sm font-bold text-ink hover:border-accent hover:text-accent sm:flex-none"
                  >
                    Lanjut Menulis
                    <ArrowRight className="h-4 w-4" aria-hidden="true" />
                  </Link>
                  <Link
                    href={`/dashboard/proyek-baru?edit=${project.id}`}
                    className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-md text-muted hover:bg-accent-soft hover:text-accent"
                    aria-label={`Edit proyek ${project.title}`}
                  >
                    <Pencil className="h-4 w-4" aria-hidden="true" />
                  </Link>
                  <button
                    type="button"
                    onClick={() => handleDelete(project.id)}
                    className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-md text-muted hover:bg-red-50 hover:text-red-700 focus-visible:outline-red-700"
                    aria-label={`Hapus proyek ${project.title}`}
                  >
                    <Trash2 className="h-4 w-4" aria-hidden="true" />
                  </button>
                </div>
              </li>
            ))}
          </ol>
        )}
      </section>
      <ConfirmDialog
        open={pendingDeleteId !== null}
        title="Hapus Proyek"
        message="Yakin ingin menghapus proyek ini beserta seluruh babnya? Tindakan ini tidak dapat dibatalkan."
        confirmLabel="Hapus Proyek"
        onConfirm={() => void confirmDelete()}
        onCancel={() => setPendingDeleteId(null)}
      />
    </div>
  );
}
