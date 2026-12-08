"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  ArrowRight,
  BookMarked,
  FilePlus2,
  Lightbulb,
  Loader2,
  SlidersHorizontal,
} from "lucide-react";
import { authFetch, createClient } from "@/lib/supabase";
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

const QUICK_LINKS = [
  {
    href: "/dashboard/proyek",
    title: "Daftar Proyek",
    desc: "Lihat, cari, atau kelola seluruh naskah skripsi Anda.",
    icon: FilePlus2,
  },
  {
    href: "/dashboard/brainstorming",
    title: "Brainstorming Judul",
    desc: "Kembangkan topik menjadi beberapa opsi judul penelitian.",
    icon: Lightbulb,
  },
  {
    href: "/dashboard/pedoman",
    title: "Pedoman Kampus",
    desc: "Atur font, margin, spasi, penomoran, dan format ekspor dokumen.",
    icon: BookMarked,
  },
  {
    href: "/dashboard/pengaturan",
    title: "Preferensi Penulisan",
    desc: "Sesuaikan tipografi, penomoran, margin, dan gaya AI.",
    icon: SlidersHorizontal,
  },
];

export default function BerandaClient() {
  const router = useRouter();
  const [displayName, setDisplayName] = useState<string>("");
  const [projects, setProjects] = useState<Project[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let cancelled = false;
    const load = async () => {
      let redirected = false;
      try {
        const supabase = createClient();
        const [{ data: auth }, pRes] = await Promise.all([
          supabase.auth.getUser(),
          authFetch("/api/projects"),
        ]);

        if (pRes.status === 401) {
          redirected = true;
          clearLocalProjectCache();
          if (!cancelled) router.replace("/login?redirect=%2Fdashboard");
          return;
        }

        if (cancelled) return;

        if (auth.user) {
          const metaName = (auth.user.user_metadata?.full_name ||
            auth.user.user_metadata?.name) as string | undefined;
          const fallback = auth.user.email
            ? auth.user.email.split("@")[0]
            : "Peneliti";
          setDisplayName(metaName?.trim() || fallback);
        }

        if (pRes.ok) {
          const pData = await pRes.json();
          setProjects((pData.projects || []) as Project[]);
        }
      } finally {
        if (!cancelled && !redirected) setLoading(false);
      }
    };
    load();
    return () => {
      cancelled = true;
    };
  }, [router]);

  if (loading) {
    return (
      <div
        role="status"
        aria-live="polite"
        className="flex min-h-[40vh] items-center justify-center gap-2 text-sm text-muted"
      >
        <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
        Memuat beranda…
      </div>
    );
  }

  const latest = projects[0] ?? null;

  return (
    <div className="w-full space-y-6">
      <header className="flex flex-col justify-between gap-4 border-b border-line pb-5 sm:flex-row sm:items-end">
        <div>
          <h1 className="text-balance text-3xl font-bold leading-tight tracking-[-0.03em] text-ink sm:text-4xl">
            Halo, {displayName || "Peneliti"}
          </h1>
          <p className="mt-1.5 max-w-2xl text-base text-muted">
            {projects.length > 0
              ? `Anda memiliki ${projects.length} proyek aktif di ruang kerja.`
              : "Mulai ruang kerja skripsi Anda dengan membuat proyek baru atau menyusun gagasan judul."}
          </p>
        </div>

        <div
          aria-label="Ringkasan ruang kerja"
          className="flex shrink-0 items-center gap-3"
        >
          <div className="rounded-lg border border-line bg-paper px-4 py-2.5">
            <p className="text-xs font-semibold text-muted">Total Proyek</p>
            <p className="mt-0.5 text-xl font-bold tabular-nums text-ink">
              {projects.length}
            </p>
          </div>
        </div>
      </header>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        <section aria-labelledby="lanjutkan-terakhir" className="lg:col-span-7">
          <div className="mb-3 flex items-center justify-between gap-4">
            <h2
              id="lanjutkan-terakhir"
              className="text-lg font-bold tracking-tight text-ink"
            >
              Lanjutkan Terakhir
            </h2>
            {projects.length > 0 && (
              <Link
                href="/dashboard/proyek"
                className="text-sm font-semibold text-accent hover:underline hover:underline-offset-4"
              >
                Lihat Semua Proyek
              </Link>
            )}
          </div>

          {latest ? (
            <div className="flex flex-col justify-between gap-5 rounded-lg border border-line bg-paper p-5">
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs font-semibold text-muted">
                  <span>{latest.method}</span>
                  <span aria-hidden="true">/</span>
                  <span>{stages[latest.stage] ?? latest.stage}</span>
                </div>
                <h3 className="mt-2 text-xl font-bold leading-snug tracking-[-0.015em] text-ink sm:text-2xl">
                  {latest.title}
                </h3>
                <p className="mt-2 text-sm text-muted">
                  Diperbarui{" "}
                  {new Date(latest.updated_at).toLocaleDateString("id-ID", {
                    day: "numeric",
                    month: "long",
                    year: "numeric",
                  })}
                </p>
              </div>
              <div>
                <Link
                  href={`/dashboard/studio/${latest.id}`}
                  className="inline-flex min-h-11 items-center justify-center gap-2 rounded-md bg-ink px-5 text-sm font-bold text-white hover:bg-accent"
                >
                  Lanjut Menulis
                  <ArrowRight className="h-4 w-4" aria-hidden="true" />
                </Link>
              </div>
            </div>
          ) : (
            <div className="flex flex-col justify-between gap-5 rounded-lg border border-dashed border-line bg-paper p-5">
              <div>
                <h3 className="text-lg font-bold text-ink">
                  Belum Ada Proyek yang Dikerjakan
                </h3>
                <p className="mt-1.5 text-sm text-muted">
                  Siapkan proyek pertama Anda untuk mulai menyusun bab dan
                  referensi.
                </p>
              </div>
              <div>
                <Link
                  href="/dashboard/proyek-baru"
                  className="inline-flex min-h-11 items-center justify-center gap-2 rounded-md bg-ink px-5 text-sm font-bold text-white hover:bg-accent"
                >
                  Mulai Proyek Pertama
                  <ArrowRight className="h-4 w-4" aria-hidden="true" />
                </Link>
              </div>
            </div>
          )}
        </section>

        <section aria-labelledby="akses-cepat" className="lg:col-span-5">
          <h2
            id="akses-cepat"
            className="mb-3 text-lg font-bold tracking-tight text-ink"
          >
            Akses Cepat
          </h2>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            {QUICK_LINKS.map((item) => {
              const Icon = item.icon;
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  className="group flex flex-col justify-between rounded-lg border border-line bg-paper p-4 transition-colors hover:border-accent"
                >
                  <div>
                    <Icon
                      className="h-5 w-5 text-accent"
                      strokeWidth={1.8}
                      aria-hidden="true"
                    />
                    <h3 className="mt-3 text-base font-bold text-ink group-hover:text-accent">
                      {item.title}
                    </h3>
                    <p className="mt-1 text-sm leading-snug text-muted">
                      {item.desc}
                    </p>
                  </div>
                  <span className="mt-3 inline-flex items-center gap-1.5 text-xs font-bold text-accent">
                    Buka{" "}
                    <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                  </span>
                </Link>
              );
            })}
          </div>
        </section>
      </div>
    </div>
  );
}
