"use client";

import Link from "next/link";
import { WritingPreferencesTab } from "@/components/settings/WritingPreferences";

export default function PedomanPage() {
  return (
    <div className="w-full space-y-4">
      <header className="max-w-2xl border-b border-line pb-3">
        <h1 className="text-balance text-2xl font-bold leading-tight tracking-[-0.03em] sm:text-3xl">
          Pedoman Penulisan
        </h1>
        <p className="mt-1 text-sm text-muted">
          Atur preferensi format dokumen, gaya sitasi, dan aturan penulisan AI
          secara manual.
        </p>
      </header>

      <WritingPreferencesTab />

      <div className="mt-6 flex gap-4">
        <Link
          href="/dashboard/proyek-baru"
          className="inline-flex text-sm font-bold text-accent underline decoration-line underline-offset-4 hover:decoration-accent"
        >
          Buka Formulir Proyek Baru
        </Link>
      </div>
    </div>
  );
}
