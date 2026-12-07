"use client";

import { useState } from "react";
import Link from "next/link";
import { GuidelineUploader } from "@/components/pedoman/GuidelineUploader";
import { TemplateSelector } from "@/components/pedoman/TemplateSelector";
import { CampusCatalogBrowser } from "@/components/pedoman/CampusCatalogBrowser";

export default function PedomanPage() {
  const [refreshKey, setRefreshKey] = useState(0);

  return (
    <div className="w-full space-y-6">
      <header className="max-w-2xl border-b border-line pb-5">
        <h1 className="text-balance text-3xl font-bold leading-tight tracking-[-0.03em] sm:text-4xl">Pedoman &amp; Katalog</h1>
        <p className="mt-1.5 text-base text-muted">
          Unggah file PDF/DOCX untuk mengekstrak pedoman penulisan, atau pilih template yang sudah tersimpan.
        </p>
      </header>

      <div className="grid grid-cols-1 items-start gap-6 lg:grid-cols-2">
        <GuidelineUploader onSaved={() => setRefreshKey((k) => k + 1)} />
        <TemplateSelector refreshKey={refreshKey} />
      </div>

      <div className="space-y-4 border-t border-line pt-6">
        <div>
          <h2 className="text-lg font-bold tracking-tight text-ink">Katalog 254 Pedoman Kampus</h2>
          <p className="mt-1 text-sm text-muted">
            Pilih Pedoman Universal atau cari pedoman resmi kampus untuk langsung diterapkan ke proyek baru.
          </p>
        </div>
        <CampusCatalogBrowser mode="browse" />
      </div>

      <div className="mt-6 flex gap-4">
        <Link href="/dashboard/proyek-baru" className="inline-flex text-sm font-bold text-accent underline decoration-line underline-offset-4 hover:decoration-accent">
          Buka Formulir Proyek Baru
        </Link>
      </div>
    </div>
  );
}
