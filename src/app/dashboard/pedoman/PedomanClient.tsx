"use client";

import { useState } from "react";
import Link from "next/link";
import { GuidelineUploader } from "@/components/pedoman/GuidelineUploader";
import { TemplateSelector } from "@/components/pedoman/TemplateSelector";
import { CampusCatalogBrowser } from "@/components/pedoman/CampusCatalogBrowser";

export default function PedomanPage() {
  const [refreshKey, setRefreshKey] = useState(0);

  return (
    <div className="w-full space-y-8">
      <header className="max-w-2xl border-b border-line pb-10">
        <h1 className="text-[2rem] font-semibold leading-tight tracking-[-0.035em] sm:text-4xl">Pedoman & katalog</h1>
        <p className="mt-3 text-base leading-7 text-muted">
          Unggah file PDF/DOCX untuk mengekstrak pedoman penulisan, atau pilih template yang sudah tersimpan.
        </p>
      </header>

      <GuidelineUploader onSaved={() => setRefreshKey((k) => k + 1)} />

      <div className="border-t border-line pt-8" />
      <TemplateSelector refreshKey={refreshKey} />

      <div className="border-t border-line pt-8 space-y-4">
        <div>
          <h2 className="text-lg font-semibold tracking-tight text-ink">Katalog 254 Pedoman Kampus</h2>
          <p className="mt-1 text-sm text-muted">
            Pilih Pedoman Universal atau cari pedoman resmi kampus untuk langsung diterapkan ke proyek baru.
          </p>
        </div>
        <CampusCatalogBrowser mode="browse" />
      </div>

      <div className="mt-10 flex gap-4">
        <Link href="/dashboard/proyek-baru" className="inline-flex text-sm font-semibold text-accent underline decoration-line underline-offset-4 hover:decoration-accent">
          Buka formulir proyek baru
        </Link>
      </div>
    </div>
  );
}
