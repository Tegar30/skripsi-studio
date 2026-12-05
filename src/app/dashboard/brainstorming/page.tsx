"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";

export default function BrainstormingPage() {
  const router = useRouter();
  const [topic, setTopic] = useState("");
  const [language, setLanguage] = useState("Indonesia");
  const [field, setField] = useState("");
  const [location, setLocation] = useState("");
  const [workType, setWorkType] = useState("Skripsi");
  const [method, setMethod] = useState("Kuantitatif");
  const [loading, setLoading] = useState(false);
  const [titles, setTitles] = useState<string[]>([]);

  const handleBrainstorm = async () => {
    if (!topic || !field) {
      alert("Topik dan metode wajib diisi");
      return;
    }

    setLoading(true);
    try {
      const res = await fetch("/api/brainstorming", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ topic, language, field, location, workType, method }),
      });

      const data = await res.json();
      if (res.ok) {
        setTitles(data.titles || []);
      } else {
        alert(data.error || "Gagal membuat rekomendasi judul");
      }
    } catch (err) {
      console.error(err);
      alert("Terjadi kesalahan");
    } finally {
      setLoading(false);
    }
  };

  const handleUseTitle = (title: string) => {
    router.push(`/dashboard/proyek-baru?title=${encodeURIComponent(title)}&method=${encodeURIComponent(method)}`);
  };

  return (
    <div className="max-w-4xl mx-auto space-y-8 p-6 bg-white rounded-lg shadow-md">
      <h1 className="text-2xl font-bold">Brainstorming Judul Skripsi</h1>

      {/* Step 1 */}
      <div className="space-y-4">
        <h2 className="text-lg font-semibold">Langkah 1: Topik Penelitian</h2>
        <textarea
          placeholder="Topik umum (misal: Efektivitas pembelajaran jarak jauh...)"
          value={topic}
          onChange={(e) => setTopic(e.target.value)}
          className="w-full p-2 border rounded-md"
          rows={3}
        />
        <div className="flex gap-4">
          <select
            value={language}
            onChange={(e) => setLanguage(e.target.value)}
            className="p-2 border rounded-md"
          >
            <option value="Indonesia">Bahasa Indonesia</option>
            <option value="Inggris">Bahasa Inggris</option>
          </select>
          <input
            type="text"
            placeholder="Bidang ilmu (misal: Informatika, Manajemen...)"
            value={field}
            onChange={(e) => setField(e.target.value)}
            className="flex-1 p-2 border rounded-md"
          />
        </div>
      </div>

      {/* Step 2 */}
      <div className="space-y-4">
        <h2 className="text-lg font-semibold">Langkah 2: Jenis Karya & Metode</h2>
        <div className="flex gap-4">
          <select
            value={workType}
            onChange={(e) => setWorkType(e.target.value)}
            className="p-2 border rounded-md flex-1"
          >
            <option value="Skripsi">Skripsi</option>
            <option value="Tesis">Tesis</option>
            <option value="Disertasi">Disertasi</option>
            <option value="Artikel Sinta">Artikel Sinta</option>
            <option value="Artikel Scopus">Artikel Scopus</option>
            <option value="Review Literatur SLR">Review Literatur (SLR)</option>
          </select>
          <select
            value={method}
            onChange={(e) => setMethod(e.target.value)}
            className="p-2 border rounded-md flex-1"
          >
            <option value="Kualitatif">Kualitatif</option>
            <option value="Kuantitatif">Kuantitatif</option>
            <option value="Mixed Method">Mixed Method</option>
            <option value="Studi Pustaka">Studi Pustaka</option>
            <option value="R&D">R&D</option>
            <option value="Eksperimen">Eksperimen / Rekayasa</option>
          </select>
        </div>
      </div>

      <button
        onClick={handleBrainstorm}
        disabled={loading}
        className="w-full py-3 bg-blue-600 text-white font-bold rounded-md hover:bg-blue-700 disabled:bg-gray-400"
      >
        {loading ? "Membuat Judul..." : "Buat 10 Rekomendasi Judul"}
      </button>

      {/* Results */}
      {titles.length > 0 && (
        <div className="space-y-4 mt-8">
          <h2 className="text-xl font-bold">Rekomendasi Judul</h2>
          <div className="space-y-2">
            {titles.map((t, idx) => (
              <div
                key={idx}
                className="p-4 border rounded-md flex justify-between items-center bg-gray-50 hover:bg-gray-100"
              >
                <span>{t}</span>
                <button
                  onClick={() => handleUseTitle(t)}
                  className="px-4 py-2 bg-green-600 text-white rounded-md text-sm hover:bg-green-700"
                >
                  Gunakan Judul Ini
                </button>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}