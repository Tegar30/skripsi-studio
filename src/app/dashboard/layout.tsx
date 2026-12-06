import Link from "next/link";
import { BookOpen, PenLine, Plus } from "lucide-react";
import DashboardNav from "@/components/DashboardNav";
import AccountMenu from "@/components/AccountMenu";
import AuthGuard from "@/components/AuthGuard";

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
      <header className="sticky top-0 z-40 border-b border-line bg-canvas">
        <div className="page flex min-h-16 flex-wrap items-center gap-x-4 gap-y-2 px-5 py-3 sm:gap-x-6 sm:px-8 lg:px-12">
          <Link href="/dashboard" className="flex shrink-0 items-center gap-2.5" aria-label="Skripsi Studio, dasbor">
            <BookOpen className="h-5 w-5 text-accent" strokeWidth={1.8} aria-hidden="true" />
            <span className="text-[17px] font-semibold tracking-[-0.02em]">Skripsi Studio</span>
          </Link>

          <DashboardNav />

          <Link
            href="/dashboard/proyek-baru"
            className="ml-auto inline-flex min-h-10 shrink-0 items-center gap-2 rounded-md bg-ink px-3.5 text-sm font-semibold text-white hover:bg-accent sm:px-4"
          >
            <Plus className="h-4 w-4" aria-hidden="true" />
            <span className="hidden min-[380px]:inline">Proyek baru</span>
            <span className="min-[380px]:hidden">Baru</span>
          </Link>

          <AccountMenu />
        </div>
      </header>

      <main className="mx-auto w-full max-w-[1180px] flex-1 px-5 pb-16 pt-8 sm:px-8 sm:pt-10 lg:px-12">{children}</main>

      <footer className="page flex items-center gap-2 border-t border-line px-5 py-6 text-xs text-muted sm:px-8 lg:px-12">
        <PenLine className="h-3.5 w-3.5" aria-hidden="true" />
        Ruang kerja untuk menyusun naskah akademik.
      </footer>
    </div>
    </AuthGuard>
  );
}
