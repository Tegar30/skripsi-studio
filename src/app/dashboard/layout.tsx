import Link from "next/link";
import { GraduationCap } from "lucide-react";

export const metadata = {
  title: "Skripsi Studio",
  description: "Aplikasi pengelolaan dan penulisan skripsi",
};

export default function DashboardLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <div className="min-h-screen bg-gray-50 flex flex-col">
      <nav className="sticky top-0 z-40 h-14 bg-white/80 backdrop-blur-sm border-b border-gray-200 shadow-sm">
        <div className="mx-auto max-w-6xl h-full px-4 sm:px-6 lg:px-8 flex items-center justify-between gap-4">
          <Link href="/dashboard" className="flex items-center gap-2.5 min-w-0">
            <div className="h-8 w-8 rounded-full bg-indigo-600 flex items-center justify-center shrink-0">
              <GraduationCap className="w-5 h-5 text-white" />
            </div>
            <span className="font-semibold tracking-tight text-gray-900 truncate sm:min-w-[8ch]">Skripsi Studio</span>
          </Link>

          <div className="hidden sm:flex items-center gap-1 sm:gap-2 px-2 border-r border-gray-200">
            <Link
              href="/dashboard/pedoman"
              className="text-sm font-medium text-gray-600 hover:text-gray-900 transition-colors"
            >
              Pedoman
            </Link>
            <Link
              href="/dashboard/brainstorming"
              className="text-sm font-medium text-gray-600 hover:text-gray-900 transition-colors"
            >
              Brainstorming
            </Link>
          </div>

          <div className="hidden sm:flex items-center gap-2 ml-2">
            <Link
              href="/dashboard/proyek-baru"
              className="px-3 py-1.5 rounded-lg border border-indigo-500 bg-indigo-50 text-sm font-medium text-indigo-600 hover:bg-indigo-100 transition-colors"
            >
              Buat proyek
            </Link>
          </div>
        </div>
      </nav>

      <main className="flex-1 min-h-0 flex flex-col gap-6 px-4 sm:px-6 lg:px-8 py-8">
        {children}
      </main>
    </div>
  );
}