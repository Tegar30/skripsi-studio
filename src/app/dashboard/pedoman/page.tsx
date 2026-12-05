import { Suspense } from "react";

export default function PedomanPage() {
  return (
    <div className="py-12 bg-gray-50">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        <h1 className="text-3xl font-bold tracking-tight text-gray-900 mb-6">Pedoman Penulisan & Katalog</h1>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4 mb-8">
          <div className="group rounded-xl bg-white p-6 shadow-sm hover:bg-gray-50 transition-colors">
            <h3 className="font-semibold text-indigo-600 group-hover:text-indigo-500">Katalog Kampus</h3>
            <p className="mt-2 text-sm text-gray-600">Daftar pedoman standar yang tersedia.</p>
          </div>
          <div className="group rounded-xl bg-white p-6 shadow-sm hover:bg-gray-50 transition-colors">
            <h3 className="font-semibold text-indigo-600 group-hover:text-indigo-500">Buat Template</h3>
            <p className="mt-2 text-sm text-gray-600">Buat pedoman penulisan kustom.</p>
          </div>
          <div className="group rounded-xl bg-white p-6 shadow-sm hover:bg-gray-50 transition-colors">
            <h3 className="font-semibold text-indigo-600 group-hover:text-indigo-500">Pengaturan</h3>
            <p className="mt-2 text-sm text-gray-600">Atur tipografi, tata letak, dan penomoran.</p>
          </div>
        </div>

        <div className="rounded-xl bg-white p-8 shadow-sm">
          <p className="text-gray-600">Sedang memuat katalog...</p>
        </div>
      </div>
    </div>
  );
}