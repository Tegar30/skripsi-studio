"use client";

import { useState } from "react";

export default function NewProjectPage() {
  const [step, setStep] = useState(1);
  const [title, setTitle] = useState("");
  const [method, setMethod] = useState("Kualitatif");
  const [stage, setStage] = useState("pra_proposal");
  const [studentName, setStudentName] = useState("");
  const [studentNim, setStudentNim] = useState("");
  const [universityName, setUniversityName] = useState("");
  const [major, setMajor] = useState("");
  const [faculty, setFaculty] = useState("");

  return (
    <div className="max-w-7xl mx-auto grid grid-cols-1 md:grid-cols-3 gap-8">
      {/* Left Form Area (65%) */}
      <div className="md:col-span-2 bg-white p-6 rounded-lg shadow-md space-y-6">
        <h1 className="text-2xl font-bold">Buat Proyek Skripsi Baru</h1>
        <div className="flex border-b pb-4 gap-4">
          <button
            onClick={() => setStep(1)}
            className={`font-semibold ${step === 1 ? "text-blue-600 border-b-2 border-blue-600 pb-1" : "text-gray-500"}`}
          >
            1. Judul & Metode
          </button>
          <button
            onClick={() => setStep(2)}
            className={`font-semibold ${step === 2 ? "text-blue-600 border-b-2 border-blue-600 pb-1" : "text-gray-500"}`}
          >
            2. Identitas
          </button>
          <button
            onClick={() => setStep(3)}
            className={`font-semibold ${step === 3 ? "text-blue-600 border-b-2 border-blue-600 pb-1" : "text-gray-500"}`}
          >
            3. Referensi
          </button>
          <button
            onClick={() => setStep(4)}
            className={`font-semibold ${step === 4 ? "text-blue-600 border-b-2 border-blue-600 pb-1" : "text-gray-500"}`}
          >
            4. Tinjau & Buat
          </button>
        </div>

        {step === 1 && (
          <div className="space-y-4">
            <h2 className="text-lg font-semibold">Judul dan Jenis Penelitian</h2>
            <textarea
              placeholder="Masukkan Judul Penelitian"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              className="w-full p-2 border rounded"
              rows={3}
            />
            <div>
              <label className="block text-sm font-medium mb-1">Metode Penelitian</label>
              <select
                value={method}
                onChange={(e) => setMethod(e.target.value)}
                className="w-full p-2 border rounded"
              >
                <option value="Kualitatif">Kualitatif</option>
                <option value="Kuantitatif">Kuantitatif</option>
                <option value="Mixed Method">Mixed Method</option>
                <option value="Studi Pustaka">Studi Pustaka</option>
                <option value="R&D">R&D</option>
                <option value="Eksperimen">Eksperimen</option>
              </select>
            </div>
            <div>
              <label className="block text-sm font-medium mb-1">Tahap Pengerjaan</label>
              <select
                value={stage}
                onChange={(e) => setStage(e.target.value)}
                className="w-full p-2 border rounded"
              >
                <option value="pra_proposal">Pra-proposal (Bab I saja)</option>
                <option value="proposal">Proposal (Bab I - III)</option>
                <option value="full">Skripsi Penuh (Bab I - V)</option>
              </select>
            </div>
          </div>
        )}

        {step === 2 && (
          <div className="space-y-4">
            <h2 className="text-lg font-semibold">Identitas Mahasiswa dan Kampus</h2>
            <input
              type="text"
              placeholder="Nama Lengkap"
              value={studentName}
              onChange={(e) => setStudentName(e.target.value)}
              className="w-full p-2 border rounded"
            />
            <input
              type="text"
              placeholder="NIM"
              value={studentNim}
              onChange={(e) => setStudentNim(e.target.value)}
              className="w-full p-2 border rounded"
            />
            <input
              type="text"
              placeholder="Nama Kampus"
              value={universityName}
              onChange={(e) => setUniversityName(e.target.value)}
              className="w-full p-2 border rounded"
            />
            <input
              type="text"
              placeholder="Jurusan / Program Studi"
              value={major}
              onChange={(e) => setMajor(e.target.value)}
              className="w-full p-2 border rounded"
            />
            <input
              type="text"
              placeholder="Fakultas"
              value={faculty}
              onChange={(e) => setFaculty(e.target.value)}
              className="w-full p-2 border rounded"
            />
          </div>
        )}

        {step === 3 && (
          <div className="space-y-4">
            <h2 className="text-lg font-semibold">Referensi dan Sitasi</h2>
            <p className="text-sm text-gray-600">Unggah file referensi atau data awal penelitian (PDF/DOCX).</p>
            <input type="file" accept=".pdf,.docx" className="w-full p-2 border rounded" />
          </div>
        )}

        {step === 4 && (
          <div className="space-y-4">
            <h2 className="text-lg font-semibold">Tinjau dan Simpan Proyek</h2>
            <div className="p-4 bg-gray-50 rounded border space-y-2">
              <p><strong>Judul:</strong> {title || "-"}</p>
              <p><strong>Metode:</strong> {method}</p>
              <p><strong>Tahap:</strong> {stage}</p>
              <p><strong>Nama:</strong> {studentName || "-"} ({studentNim || "-"})</p>
              <p><strong>Kampus:</strong> {universityName || "-"} - {major} ({faculty})</p>
            </div>
            <button
              onClick={() => alert("Proyek berhasil dibuat!")}
              className="w-full py-3 bg-blue-600 text-white font-bold rounded hover:bg-blue-700"
            >
              Simpan dan Buat Proyek
            </button>
          </div>
        )}

        <div className="flex justify-between pt-4">
          {step > 1 && (
            <button
              onClick={() => setStep(step - 1)}
              className="px-4 py-2 bg-gray-200 rounded hover:bg-gray-300"
            >
              Sebelumnya
            </button>
          )}
          {step < 4 && (
            <button
              onClick={() => setStep(step + 1)}
              className="px-4 py-2 bg-blue-600 text-white rounded hover:bg-blue-700 ml-auto"
            >
              Selanjutnya
            </button>
          )}
        </div>
      </div>

      {/* Right Sticky Preview Area (35%) */}
      <div className="md:col-span-1">
        <div className="sticky top-6 bg-white p-6 rounded-lg shadow-md space-y-4 border">
          <h3 className="font-bold border-b pb-2">Pratinjau Sampul A4</h3>
          <div className="aspect-[1/1.414] bg-gray-50 border p-4 flex flex-col justify-between text-center text-xs shadow-inner">
            <div className="space-y-2">
              <p className="font-bold uppercase tracking-wide">{title || "JUDUL PENELITIAN SKRIPSI"}</p>
            </div>
            <div className="space-y-1">
              <p>{studentName || "Nama Mahasiswa"}</p>
              <p>{studentNim || "NIM Mahasiswa"}</p>
            </div>
            <div className="uppercase font-semibold">
              <p>{universityName || "Nama Universitas"}</p>
              <p>{faculty ? `Fakultas ${faculty}` : "Fakultas"}</p>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}