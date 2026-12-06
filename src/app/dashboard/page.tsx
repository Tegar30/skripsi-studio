"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { ArrowRight, FilePlus2, Lightbulb, Pencil, Plus, Trash2 } from "lucide-react";
import { createClient } from "@/lib/supabase";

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

function readLocalList(): Project[] {
  try {
    const saved = localStorage.getItem("skripsi_projects");
    return saved ? (JSON.parse(saved) as Project[]) : [];
  } catch {
    return [];
  }
}

export default function DashboardPage() {
  const [projects, setProjects] = useState<Project[]>([]);

  useEffect(() => {
    let cancelled = false;
    const load = async () => {
      // 1) Sumber utama: Supabase.
      try {
        const supabase = createClient();
        const { data: auth } = await supabase.auth.getUser();
        if (auth.user) {
          const { data, error } = await supabase
            .from("projects")
            .select("id,title,method,stage,updated_at")
            .order("updated_at", { ascending: false });
          if (!error && data && data.length > 0 && !cancelled) {
            setProjects(data as Project[]);
            localStorage.setItem("skripsi_projects", JSON.stringify(data));
            return;
          }
        }
      } catch { /* jatuh ke localStorage */ }

      // 2) Cadangan: localStorage.
      if (!cancelled) setProjects(readLocalList());
    };
    load();
    return () => { cancelled = true; };
  }, []);

  const handleDelete = async (id: string) => {
    if (!confirm("Hapus proyek ini?")) return;
    const updated = projects.filter((p) => p.id !== id);
    setProjects(updated);
    localStorage.setItem("skripsi_projects", JSON.stringify(updated));
    localStorage.removeItem(`project_${id}`);
    try {
      const supabase = createClient();
      const { data: auth } = await supabase.auth.getUser();
      if (auth.user) {
        await supabase.from("projects").delete().eq("id", id);
      }
    } catch {
      // Gagal menghapus di server: daftar lokal tetap diperbarui.
    }
  };

  return (
    <div className="w-full">
      <header className="flex flex-col gap-8 border-b border-line pb-10 sm:flex-row sm:items-end sm:justify-between">
        <div className="max-w-2xl">
          <h1 className="text-[2rem] font-semibold leading-tight tracking-[-0.035em] text-ink sm:text-4xl">
            Proyek skripsi Anda
          </h1>
          <p className="mt-3 max-w-xl text-base leading-7 text-muted">
            Lanjutkan naskah terakhir atau mulai penelitian baru. Semua bab dan catatan tetap dalam satu ruang kerja.
          </p>
        </div>
        <Link
          href="/dashboard/proyek-baru"
          className="inline-flex min-h-11 shrink-0 items-center justify-center gap-2 rounded-md bg-ink px-5 text-sm font-semibold text-white hover:bg-accent"
        >
          <Plus className="h-4 w-4" aria-hidden="true" />
          Buat proyek baru
        </Link>
      </header>

      <section aria-labelledby="daftar-proyek" className="mt-12">
        <div className="mb-5 flex items-end justify-between gap-4">
          <h2 id="daftar-proyek" className="text-lg font-semibold tracking-tight">Daftar proyek</h2>
          <span className="text-sm tabular-nums text-muted">{projects.length} proyek</span>
        </div>

        {projects.length === 0 ? (
          <div className="grid overflow-hidden rounded-lg border border-line bg-paper md:grid-cols-[1.15fr_0.85fr]">
            <div className="p-7 sm:p-10 lg:p-12">
              <FilePlus2 className="h-7 w-7 text-accent" strokeWidth={1.6} aria-hidden="true" />
              <h3 className="mt-7 text-2xl font-semibold tracking-[-0.025em]">Mulai dari judul penelitian</h3>
              <p className="mt-3 max-w-md text-[0.9375rem] leading-7 text-muted">
                Buat proyek untuk menentukan metode, susunan bab, pedoman kampus, dan referensi. Setelah itu, Anda dapat langsung menulis per sub-bab.
              </p>
              <Link
                href="/dashboard/proyek-baru"
                className="mt-7 inline-flex min-h-11 items-center gap-2 rounded-md bg-ink px-5 text-sm font-semibold text-white hover:bg-accent"
              >
                Siapkan proyek pertama
                <ArrowRight className="h-4 w-4" aria-hidden="true" />
              </Link>
            </div>
            <div className="border-t border-line bg-accent-soft p-7 sm:p-10 md:border-l md:border-t-0">
              <Lightbulb className="h-6 w-6 text-accent" strokeWidth={1.7} aria-hidden="true" />
              <h3 className="mt-5 text-lg font-semibold">Belum menemukan judul?</h3>
              <p className="mt-2 text-sm leading-6 text-muted">
                Gunakan brainstorming untuk mengembangkan topik menjadi beberapa pilihan judul yang lebih terarah.
              </p>
              <Link
                href="/dashboard/brainstorming"
                className="mt-5 inline-flex min-h-11 items-center gap-2 rounded-md border border-accent/30 bg-paper px-4 text-sm font-semibold text-accent hover:border-accent"
              >
                Cari gagasan judul
                <ArrowRight className="h-4 w-4" aria-hidden="true" />
              </Link>
            </div>
          </div>
        ) : (
          <ol className="border-t border-line">
            {projects.map((project, index) => (
              <li key={project.id} className="group grid gap-5 border-b border-line py-7 sm:grid-cols-[2.5rem_minmax(0,1fr)_auto] sm:items-center sm:gap-6">
                <span className="hidden pt-1 text-sm tabular-nums text-muted sm:block" aria-hidden="true">
                  {String(index + 1).padStart(2, "0")}
                </span>
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs font-medium text-muted">
                    <span>{project.method}</span>
                    <span aria-hidden="true">/</span>
                    <span>{stages[project.stage] ?? project.stage}</span>
                  </div>
                  <h3 className="mt-2 max-w-3xl text-lg font-semibold leading-7 tracking-[-0.015em] text-ink">
                    <Link href={`/dashboard/studio/${project.id}`} className="hover:text-accent hover:underline hover:decoration-line hover:underline-offset-4">
                      {project.title}
                    </Link>
                  </h3>
                  <p className="mt-2 text-sm text-muted">
                    Diperbarui {new Date(project.updated_at).toLocaleDateString("id-ID", { day: "numeric", month: "long", year: "numeric" })}
                  </p>
                </div>
                <div className="flex items-center gap-2 sm:justify-end">
                  <Link
                    href={`/dashboard/studio/${project.id}`}
                    className="inline-flex min-h-11 flex-1 items-center justify-center gap-2 rounded-md border border-line bg-paper px-4 text-sm font-semibold text-ink hover:border-accent hover:text-accent sm:flex-none"
                  >
                    Lanjut menulis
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

      {projects.length > 0 ? (
        <aside className="mt-12 flex flex-col gap-4 rounded-lg bg-accent-soft p-6 sm:flex-row sm:items-center sm:justify-between sm:p-7">
          <div>
            <h2 className="text-base font-semibold">Perlu mengeksplorasi topik lain?</h2>
            <p className="mt-1 text-sm leading-6 text-muted">Ubah topik dan bidang ilmu menjadi pilihan judul penelitian.</p>
          </div>
          <Link
            href="/dashboard/brainstorming"
            className="inline-flex min-h-11 shrink-0 items-center justify-center gap-2 rounded-md border border-accent/30 bg-paper px-4 text-sm font-semibold text-accent hover:border-accent"
          >
            Brainstorming judul
            <ArrowRight className="h-4 w-4" aria-hidden="true" />
          </Link>
        </aside>
      ) : null}
    </div>
  );
}
