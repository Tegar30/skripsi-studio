"use client";

import { useState } from "react";

export default function EditorPage() {
  const [chapter, setChapter] = useState("Bab I: Pendahuluan");
  const [content, setContent] = useState("");
  const [wordCount, setWordCount] = useState(0);

  const handleContentChange = (e: React.ChangeEvent<HTMLTextAreaElement>) => {
    const text = e.target.value;
    setContent(text);
    setWordCount(text.trim() ? text.trim().split(/\s+/).length : 0);
  };

  return (
    <div className="min-h-screen bg-gray-100">
      <header className="bg-white border-b border-gray-200 px-6 py-4 flex items-center justify-between">
        <div className="flex items-center gap-4">
          <a href="/dashboard" className="text-blue-600 hover:text-blue-800 font-medium">
            ← Dasbor
          </a>
          <h1 className="text-lg font-semibold">Editor Skripsi</h1>
        </div>
        <div className="text-sm text-gray-600">{wordCount} kata</div>
      </header>

      <div className="max-w-7xl mx-auto p-6 grid grid-cols-1 lg:grid-cols-4 gap-6">
        {/* Sidebar: Chapters */}
        <aside className="lg:col-span-1 bg-white p-4 rounded-lg shadow space-y-2">
          <h2 className="font-semibold text-gray-800 border-b pb-2">Daftar Bab</h2>
          {[
            "Bab I: Pendahuluan",
            "Bab II: Tinjauan Pustaka",
            "Bab III: Metodologi",
            "Bab IV: Hasil & Pembahasan",
            "Bab V: Penutup",
          ].map((chap) => (
            <button
              key={chap}
              onClick={() => setChapter(chap)}
              className={`w-full text-left px-3 py-2 rounded transition-colors ${
                chapter === chap
                  ? "bg-blue-50 text-blue-700 font-medium"
                  : "hover:bg-gray-50 text-gray-700"
              }`}
            >
              {chap}
            </button>
          ))}
        </aside>

        {/* Main Editor */}
        <main className="lg:col-span-3 bg-white p-6 rounded-lg shadow space-y-4">
          <h2 className="text-xl font-bold text-gray-900">{chapter}</h2>
          <textarea
            value={content}
            onChange={handleContentChange}
            placeholder="Mulai mengetik naskah skripsi Anda..."
            className="w-full min-h-[500px] p-4 border rounded-md focus:ring-2 focus:ring-blue-500 focus:border-blue-500 resize-y font-serif text-base leading-relaxed"
          />
          <div className="flex justify-end gap-4 pt-4 border-t">
            <button
              onClick={() => alert("Draf disimpan!")}
              className="px-6 py-2.5 bg-blue-600 text-white rounded-md font-medium hover:bg-blue-700"
            >
              Simpan Draf
            </button>
          </div>
        </main>
      </div>
    </div>
  );
}