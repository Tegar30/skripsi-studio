import { Suspense } from "react";

export default function DashboardPage() {
  return (
    <div className="space-y-6">
      <h1 className="text-2xl font-bold">Dasbor Proyek</h1>

      <div className="flex gap-4">
        <button className="flex-1 py-2 bg-blue-600 text-white rounded hover:bg-blue-700">
          Buat Proyek Baru
        </button>
        <button className="py-2 bg-gray-200 text-gray-700 rounded hover:bg-gray-300">
          Brainstorming Judul
        </button>
        <button className="py-2 bg-gray-200 text-gray-700 rounded hover:bg-gray-300">
          Pedoman Penulisan
        </button>
      </div>

      <Suspense fallback={<div className="p-4 bg-white rounded">Memuat proyek...</div>}>
        <p>Daftar proyek akan muncul di sini.</p>
      </Suspense>
    </div>
  );
}