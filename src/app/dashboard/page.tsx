"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { Plus, Sparkles, FileText, ArrowRight, Trash2 } from "lucide-react";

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

export default function DashboardPage() {
  const [projects, setProjects] = useState<Project[]>([]);

  // ponytail: localStorage demo store; swap for Supabase query once auth data exists.
  useEffect(() => {
    try {
      const saved = localStorage.getItem("skripsi_projects");
      setProjects(saved ? JSON.parse(saved) : []);
    } catch {
      setProjects([]);
    }
  }, []);

  const handleDelete = (id: string) => {
    if (!confirm("Hapus proyek ini?")) return;
    const updated = projects.filter((p) => p.id !== id);
    setProjects(updated);
    localStorage.setItem("skripsi_projects", JSON.stringify(updated));
  };

  return (
    <div className="mx-auto w-full max-w-7xl px-4 py-8 sm:px-6 lg:px-8 lg:py-10 space-y-8">
      <header className="flex flex-col sm:flex-row gap-6 sm:items-end sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-gray-900 sm:text-3xl">Dasbor Proyek</h1>
          <p className="max-w-prose text-sm leading-6 text-gray-600">
            Kelola proyek skripsi, susun bab, dan jaga tulisannya sesuai pedoman kampus.
          </p>
        </div>

        <div className="flex flex-col gap-2 sm:flex-row">
          <Link
            href="/dashboard/proyek-baru"
            className="inline-flex min-h-11 items-center justify-center gap-2 rounded-lg border border-indigo-500 bg-indigo-50 px-4 py-2.5 text-sm font-medium text-indigo-600 shadow-sm transition-colors hover:bg-indigo-100 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-indigo-600"
          >
            <Plus className="h-4 w-4" aria-hidden="true" />
            Buat proyek baru
          </Link>
          <Link
            href="/dashboard/brainstorming"
            className="inline-flex min-h-11 items-center justify-center gap-2 rounded-lg border border-gray-300 bg-white px-4 py-2.5 text-sm font-medium text-gray-700 shadow-sm transition-colors hover:bg-gray-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-indigo-600"
          >
            <Sparkles className="h-4 w-4 text-amber-500" aria-hidden="true" />
            Brainstorming judul
          </Link>
        </div>
      </header>

      <section aria-labelledby="daftar-proyek" className="rounded-xl border border-gray-200 bg-white shadow-sm">
        <div className="flex items-center justify-between gap-4 border-b border-gray-200 px-5 py-4 sm:px-6 sm:py-5">
          <h2 id="daftar-proyek" className="text-base font-semibold text-gray-900 sm:text-lg">
            Daftar proyek skripsi
          </h2>
          <span className="rounded-full bg-gray-100 px-2.5 py-1 text-xs font-medium text-gray-600">
            {projects.length} proyek
          </span>
        </div>

        {projects.length === 0 ? (
          <div className="px-6 py-16 text-center">
            <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-gray-100 text-gray-400">
              <FileText className="h-6 w-6" aria-hidden="true" />
            </div>
            <p className="mt-4 font-semibold text-gray-900">Belum ada proyek</p>
            <p className="mx-auto mt-2 max-w-sm text-sm leading-6 text-gray-600">
              Mulai proyek pertama Anda, lalu lanjutkan penulisan per bab di editor.
            </p>
            <Link
              href="/dashboard/proyek-baru"
              className="mt-6 inline-flex min-h-11 items-center gap-2 rounded-lg border border-indigo-500 bg-indigo-50 px-4 py-2.5 text-sm font-medium text-indigo-600 transition-colors hover:bg-indigo-100"
            >
              <Plus className="h-4 w-4" aria-hidden="true" /> Buat proyek baru
            </Link>
          </div>
        ) : (
          <ul className="divide-y divide-gray-200">
            {projects.map((project) => (
              <li key={project.id} className="flex flex-col gap-4 px-5 py-5 transition-colors hover:bg-gray-50 sm:flex-row sm:items-center sm:justify-between sm:px-6">
                <div className="min-w-0 space-y-2">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="rounded-full bg-indigo-50 px-2.5 py-0.5 text-xs font-semibold uppercase tracking-wide text-indigo-600">
                      {project.method}
                    </span>
                    <span className="rounded-full bg-gray-100 px-2.5 py-0.5 text-xs font-semibold text-gray-600">
                      {stages[project.stage] ?? project.stage}
                    </span>
                  </div>
                  <h3 className="text-base font-semibold leading-6 text-gray-900">{project.title}</h3>
                  <p className="text-xs text-gray-500">
                    Diperbarui {new Date(project.updated_at).toLocaleDateString("id-ID", { day: "numeric", month: "long", year: "numeric" })}
                  </p>
                </div>
                <div className="flex items-center gap-2 sm:shrink-0">
                  <Link
                    href={`/dashboard/studio/${project.id}`}
                    className="inline-flex min-h-11 items-center gap-1.5 rounded-lg border border-indigo-500 bg-indigo-50 px-4 py-2.5 text-sm font-medium text-indigo-600 transition-colors hover:bg-indigo-100"
                  >
                    Buka editor
                    <ArrowRight className="h-4 w-4" aria-hidden="true" />
                  </Link>
                  <button
                    type="button"
                    onClick={() => handleDelete(project.id)}
                    className="inline-flex h-11 w-11 items-center justify-center rounded-lg text-gray-400 transition-colors hover:bg-red-50 hover:text-red-600 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-red-600"
                    aria-label={`Hapus proyek ${project.title}`}
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                </div>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}