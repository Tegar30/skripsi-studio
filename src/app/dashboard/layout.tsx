import Link from "next/link";
import { BookOpen, PenLine, Plus } from "lucide-react";
import DashboardNav from "@/components/DashboardNav";
import AccountMenu from "@/components/AccountMenu";
import AuthGuard from "@/components/AuthGuard";
import ThemeToggle from "@/components/ThemeToggle";

export const instant = false;

// Rute studio punya layout sendiri di route group (studio), jadi header dan
// footer dasbor di sini tidak menyentuhnya.
export default function DashboardLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <AuthGuard>
      <div className="flex min-h-screen flex-col bg-canvas">
        <a
          href="#main-content"
          className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-50 focus:rounded-md bg-ink px-4 py-2 text-sm font-semibold text-white"
        >
          Lewati ke Konten Utama
        </a>
        <header className="sticky top-0 z-40 border-b border-line bg-canvas">
          <div className="page flex min-h-14 flex-wrap items-center gap-x-4 gap-y-2 px-4 py-2.5 sm:gap-x-6 sm:px-6 lg:px-8">
            <Link
              href="/dashboard"
              className="flex shrink-0 items-center gap-2 sm:gap-2.5"
              aria-label="Skripsi Studio, dasbor"
            >
              <BookOpen
                className="h-5 w-5 text-accent"
                strokeWidth={1.8}
                aria-hidden="true"
              />
              <span className="text-base font-bold tracking-[-0.02em] sm:text-lg">
                Skripsi Studio
              </span>
            </Link>

            <DashboardNav />

            <div className="ml-auto flex shrink-0 items-center gap-2 sm:gap-3">
              <Link
                href="/dashboard/proyek-baru"
                className="inline-flex min-h-11 shrink-0 items-center gap-2 rounded-md bg-ink px-3.5 text-sm font-bold text-white hover:bg-accent sm:min-h-10 sm:px-4"
              >
                <Plus className="h-4 w-4" aria-hidden="true" />
                <span className="hidden min-[420px]:inline">Proyek Baru</span>
                <span className="min-[420px]:hidden">Baru</span>
              </Link>

              <ThemeToggle />

              <AccountMenu />
            </div>
          </div>
        </header>

        <main
          id="main-content"
          className="mx-auto w-full max-w-[1360px] flex-1 px-4 pb-10 pt-5 sm:px-6 sm:pt-6 lg:px-8"
        >
          {children}
        </main>

        <footer className="page flex items-center gap-2 border-t border-line px-4 py-4 text-xs text-muted sm:px-6 lg:px-8">
          <PenLine className="h-3.5 w-3.5" aria-hidden="true" />
          Ruang kerja untuk menyusun naskah akademik.
        </footer>
      </div>
    </AuthGuard>
  );
}
