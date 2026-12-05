"use client";

import { useState } from "react";
import Link from "next/link";

type InputFieldProps = {
  label: string;
  value: string;
  onChange: (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>) => void;
  id: string;
};

const InputField = ({ label, value, onChange, id }: InputFieldProps) => (
  <div>
    <label htmlFor={id} className="block text-sm font-medium mb-1">
      {label}
    </label>
    <input
      id={id}
      type="text"
      placeholder={`Masukkan ${label}`}
      value={value}
      onChange={(e) => onChange(e)}
      className="w-full px-4 py-3 rounded-xl border border-gray-200 bg-white focus-ring-indigo-500 focus:border-indigo-500 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-indigo-600"
    />
  </div>
);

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
    <div className="max-w-7xl mx-auto grid grid-cols-1 lg:grid-cols-2 gap-6 p-6">
      {/* Left Form Area */}
      <div className="bg-white rounded-xl p-6 shadow-md space-y-8">
        <h1 className="text-2xl font-bold">Buat Proyek Skripsi Baru</h1>

        {/* Step Indicator */}
        <div className="flex border-b pb-3 gap-3">
          {Array.from({ length: 4 }).map((_, i) => (
            <button
              key={i + 1}
              onClick={() => setStep(i + 1)}
              className={`font-semibold pb-1 transition-colors ${step === i + 1 ? "text-indigo-600 border-b-2 border-indigo-600" : "text-gray-500"}`}
            >
              {i + 1}. Langkah
            </button>
          ))}
        </div>

        {/* Step 1 */}
        {step === 1 && (
          <div className="space-y-5">
            <h2 className="text-lg font-semibold">Judul dan Jenis Penelitian</h2>
            <div className="space-y-3">
              <label htmlFor="project-title" className="block text-sm font-medium">Judul Penelitian</label>
              <textarea
                id="project-title"
                placeholder="Masukkan Judul Penelitian"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                className="w-full px-4 py-3 rounded-xl border border-gray-200 bg-white focus:ring-indigo-500 focus:border-indigo-500 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-indigo-600 resize-none"
                rows={3}
              />

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label htmlFor="method" className="block text-sm font-medium">Metode Penelitian</label>
                  <select
                    id="method"
                    value={method}
                    onChange={(e) => setMethod(e.target.value)}
                    className="w-full px-4 py-3 rounded-xl border border-gray-200 bg-white focus:ring-indigo-500 focus:border-indigo-500 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-indigo-600"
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
                  <label htmlFor="stage" className="block text-sm font-medium">Tahap Pengerjaan</label>
                  <select
                    id="stage"
                    value={stage}
                    onChange={(e) => setStage(e.target.value)}
                    className="w-full px-4 py-3 rounded-xl border border-gray-200 bg-white focus:ring-indigo-500 focus:border-indigo-500 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-indigo-600"
                  >
                    <option value="pra_proposal">Pra-proposal (Bab I saja)</option>
                    <option value="proposal">Proposal (Bab I - III)</option>
                    <option value="full">Skripsi Penuh (Bab I - V)</option>
                  </select>
                </div>
              </div>
            </div>
          </div>
        )}

        {/* Step 2 */}
        {step === 2 && (
          <div className="space-y-5">
            <h2 className="text-lg font-semibold">Identitas Mahasiswa dan Kampus</h2>
            <div className="space-y-3">
              <InputField label="Nama Lengkap" value={studentName} onChange={(e) => setStudentName(e.target.value)} id="name" />
              <InputField label="NIM" value={studentNim} onChange={(e) => setStudentNim(e.target.value)} id="nim" />
              <InputField label="Nama Kampus" value={universityName} onChange={(e) => setUniversityName(e.target.value)} id="univ" />
              <InputField label="Jurusan / Program Studi" value={major} onChange={(e) => setMajor(e.target.value)} id="major" />
              <InputField label="Fakultas" value={faculty} onChange={(e) => setFaculty(e.target.value)} id="fac" />
            </div>
          </div>
        )}

        {/* Step 3 */}
        {step === 3 && (
          <div className="space-y-5">
            <h2 className="text-lg font-semibold">Referensi dan Sitasi</h2>
            <div className="space-y-3">
              <p className="text-sm text-gray-600">Unggah file referensi atau data awal penelitian (PDF/DOCX).</p>
              <input type="file" accept=".pdf,.docx" className="w-full px-4 py-3 rounded-xl border border-gray-200 bg-white focus:ring-indigo-500 focus:border-indigo-500 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-indigo-600" />
            </div>
          </div>
        )}

        {/* Step 4 */}
        {step === 4 && (
          <div className="space-y-5">
            <h2 className="text-lg font-semibold">Tinjau dan Simpan Proyek</h2>
            <div className="p-4 bg-gray-50 rounded-xl border border-gray-200 space-y-3">
              <p><strong className="font-medium">Judul:</strong> {title || "-"}</p>
              <p><strong className="font-medium">Metode:</strong> {method}</p>
              <p><strong className="font-medium">Tahap:</strong> {stage}</p>
              <p><strong className="font-medium">Nama:</strong> {studentName || "-"} ({studentNim || "-"})</p>
              <p><strong className="font-medium">Kampus:</strong> {universityName || "-"} - {major || ""} ({faculty || ""})</p>
            </div>
            <button
              onClick={() => alert("Proyek berhasil dibuat!")}
              className="w-full px-6 py-3 rounded-xl border border-indigo-600 bg-indigo-600 text-white font-medium text-sm hover:bg-indigo-500 transition-colors"
            >
              Simpan dan Buat Proyek
            </button>
          </div>
        )}

        {/* Navigation */}
        <div className="flex justify-between pt-6 border-t mt-8">
          {step > 1 && (
            <button onClick={() => setStep(step - 1)} className="px-6 py-3 rounded-xl bg-gray-100 hover:bg-gray-100 transition-colors">
              Sebelumnya
            </button>
          )}
          {step < 4 && (
            <button onClick={() => setStep(step + 1)} className="px-6 py-3 rounded-xl bg-indigo-600 text-white font-medium text-sm hover:bg-indigo-500 ml-auto transition-colors">
              Selanjutnya
            </button>
          )}
        </div>
      </div>

      {/* Right Preview Area */}
      <div>
        <div className="sticky top-4 bg-white rounded-xl p-6 shadow-md border border-gray-200">
          <h3 className="font-bold border-b pb-2 mb-4">Pratinjau Sampul A4</h3>
          <div className="aspect-[1/1.414] bg-gray-50 rounded-xl p-4 flex flex-col justify-between text-center text-xs shadow-inner">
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