"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowRight, BookMarked, FilePlus2, Lightbulb, Loader2, SlidersHorizontal } from "lucide-react";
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
    href: "/dashboard/proyek-baru",
    title: "Buat Proyek Baru",
    desc: "Atur judul, metode, struktur bab, dan identitas kampus.",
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
    desc: "Unggah atau kelola templat format penulisan kampus.",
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
  const [guidelineCount, setGuidelineCount] = useState(0);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let cancelled = false;
    const load = async () => {
      let redirected = false;
      try {
        const supabase = createClient();
        const [{ data: auth }, pRes, gRes] = await Promise.all([
          supabase.auth.getUser(),
          authFetch("/api/projects"),
          authFetch("/api/guidelines"),
        ]);

        if (pRes.status === 401 || gRes.status === 401) {
          redirected = true;
          clearLocalProjectCache();
          if (!cancelled) router.replace("/login?redirect=%2Fdashboard");
          return;
        }

        if (cancelled) return;

        if (auth.user) {
          const metaName = (auth.user.user_metadata?.full_name || auth.user.user_metadata?.name) as string | undefined;
          const fallback = auth.user.email ? auth.user.email.split("@")[0] : "Peneliti";
          setDisplayName(metaName?.trim() || fallback);
        }

        if (pRes.ok) {
          const pData = await pRes.json();
          setProjects((pData.projects || []) as Project[]);
        }

        if (gRes.ok) {
          const gData = await gRes.json();
          setGuidelineCount(Array.isArray(gData.guidelines) ? gData.guidelines.length : 0);
        }
      } finally {
        if (!cancelled && !redirected) setLoading(false);
      }
    };
    load();
    return () => { cancelled = true; };
  }, [router]);

  if (loading) {
    return (
      <div role="status" aria-live="polite" className="flex min-h-[40vh] items-center justify-center gap-2 text-sm text-muted">
        <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
        Memuat beranda…
      </div>
    );
  }

  const latest = projects[0] ?? null;

  return (
    <div className="w-full space-y-10">
      <header className="border-b border-line pb-8">
        <h1 className="text-[2rem] font-semibold leading-tight tracking-[-0.035em] text-ink sm:text-4xl">
          Halo, {displayName || "Peneliti"}
        </h1>
        <p className="mt-3 max-w-2xl text-base leading-7 text-muted">
          {projects.length > 0
            ? `Anda memiliki ${projects.length} proyek aktif dan ${guidelineCount} pedoman tersimpan di ruang kerja.`
            : "Mulai ruang kerja skripsi Anda dengan membuat proyek baru atau menyusun gagasan judul."}
        </p>
      </header>

      <section aria-label="Ringkasan ruang kerja" className="grid grid-cols-1 gap-4 sm:grid-cols-3">
        <div className="rounded-lg border border-line bg-paper p-5">
          <p className="text-xs font-medium text-muted">Total Proyek</p>
          <p className="mt-2 text-3xl font-semibold tracking-tight tabular-nums text-ink">{projects.length}</p>
        </div>
        <div className="min-w-0 rounded-lg border border-line bg-paper p-5">
          <p className="text-xs font-medium text-muted">Proyek Terakhir Dikerjakan</p>
          <p className="mt-2 truncate text-base font-semibold text-ink">
            {latest ? latest.title : "Belum ada"}
          </p>
          {latest && (
            <p className="mt-1 text-xs text-muted">
              {new Date(latest.updated_at).toLocaleDateString("id-ID", { day: "numeric", month: "short", year: "numeric" })}
            </p>
          )}
        </div>
        <div className="rounded-lg border border-line bg-paper p-5">
          <p className="text-xs font-medium text-muted">Pedoman Tersimpan</p>
          <p className="mt-2 text-3xl font-semibold tracking-tight tabular-nums text-ink">{guidelineCount}</p>
        </div>
      </section>

      <section aria-labelledby="lanjutkan-terakhir">
        <div className="mb-4 flex items-center justify-between gap-4">
          <h2 id="lanjutkan-terakhir" className="text-lg font-semibold tracking-tight text-ink">
            Lanjutkan Terakhir
          </h2>
          {projects.length > 0 && (
            <Link href="/dashboard/proyek" className="text-sm font-semibold text-accent hover:underline hover:underline-offset-4">
              Lihat semua proyek
            </Link>
          )}
        </div>

        {latest ? (
          <div className="flex flex-col justify-between gap-5 rounded-lg border border-line bg-paper p-6 sm:flex-row sm:items-center">
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs font-medium text-muted">
                <span>{latest.method}</span>
                <span aria-hidden="true">/</span>
                <span>{stages[latest.stage] ?? latest.stage}</span>
              </div>
              <h3 className="mt-2 text-xl font-semibold leading-7 tracking-[-0.015em] text-ink">
                {latest.title}
              </h3>
              <p className="mt-1.5 text-sm text-muted">
                Diperbarui {new Date(latest.updated_at).toLocaleDateString("id-ID", { day: "numeric", month: "long", year: "numeric" })}
              </p>
            </div>
            <Link
              href={`/dashboard/studio/${latest.id}`}
              className="inline-flex min-h-11 shrink-0 items-center justify-center gap-2 rounded-md bg-ink px-5 text-sm font-semibold text-white hover:bg-accent"
            >
              Lanjut menulis
              <ArrowRight className="h-4 w-4" aria-hidden="true" />
            </Link>
          </div>
        ) : (
          <div className="flex flex-col justify-between gap-5 rounded-lg border border-dashed border-line bg-paper p-6 sm:flex-row sm:items-center">
            <div>
              <h3 className="text-base font-semibold text-ink">Belum ada proyek yang dikerjakan</h3>
              <p className="mt-1 text-sm text-muted">Siapkan proyek pertama Anda untuk mulai menyusun bab dan referensi.</p>
            </div>
            <Link
              href="/dashboard/proyek-baru"
              className="inline-flex min-h-11 shrink-0 items-center justify-center gap-2 rounded-md bg-ink px-5 text-sm font-semibold text-white hover:bg-accent"
            >
              Mulai proyek pertama
              <ArrowRight className="h-4 w-4" aria-hidden="true" />
            </Link>
          </div>
        )}
      </section>

      <section aria-labelledby="akses-cepat">
        <h2 id="akses-cepat" className="mb-4 text-lg font-semibold tracking-tight text-ink">
          Akses Cepat
        </h2>
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {QUICK_LINKS.map((item) => {
            const Icon = item.icon;
            return (
              <Link
                key={item.href}
                href={item.href}
                className="group flex flex-col justify-between rounded-lg border border-line bg-paper p-5 transition-colors hover:border-accent"
              >
                <div>
                  <Icon className="h-5 w-5 text-accent" strokeWidth={1.7} aria-hidden="true" />
                  <h3 className="mt-4 text-base font-semibold text-ink group-hover:text-accent">{item.title}</h3>
                  <p className="mt-1.5 text-sm leading-6 text-muted">{item.desc}</p>
                </div>
                <span className="mt-4 inline-flex items-center gap-1.5 text-xs font-semibold text-accent">
                  Buka <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                </span>
              </Link>
            );
          })}
        </div>
      </section>
    </div>
  );
}
