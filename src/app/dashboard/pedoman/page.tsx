import { Suspense } from "react";

export default function PedomanPage() {
  return (
    <div className="space-y-6">
      <h1 className="text-2xl font-bold">Pedoman Penulisan & Katalog</h1>

      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <div className="p-4 bg-white rounded shadow">
          <h3 className="font-semibold">Katalog Kampus</h3>
          <p>Daftar pedoman standar yang tersedia.</p>
        </div>
        <div className="p-4 bg-white rounded shadow">
          <h3 className="font-semibold">Buat Template</h3>
          <p>Buat pedoman penulisan kustom.</p>
        </div>
        <div className="p-4 bg-white rounded shadow">
          <h3 className="font-semibold">Pengaturan</h3>
          <p>Atur tipografi, tata letak, dan penomoran.</p>
        </div>
      </div>

      <Suspense fallback={<div className="p-4 bg-white rounded">Memuat katalog...</div>}>
        <p>Daftar pedoman akan muncul di sini.</p>
      </Suspense>
    </div>
  );
}