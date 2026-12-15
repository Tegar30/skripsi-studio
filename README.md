# Skripsi Studio

![Next.js](https://img.shields.io/badge/Next.js-16-black?logo=next.js)
![React](https://img.shields.io/badge/React-19-149eca?logo=react)
![TypeScript](https://img.shields.io/badge/TypeScript-5-3178c6?logo=typescript)
![Tailwind CSS](https://img.shields.io/badge/Tailwind_CSS-4-06b6d4?logo=tailwindcss)
![Supabase](https://img.shields.io/badge/Supabase-Auth_%26_DB-3ecf8e?logo=supabase)

**Skripsi Studio** adalah ruang kerja penulisan skripsi berbasis web yang dirancang khusus untuk mahasiswa S1. Aplikasi ini menghubungkan proses penyusunan skripsi dari tahap paling awal—brainstorming judul, penyesuaian pedoman kampus, dan penyusunan struktur bab—hingga penulisan per sub-bab, pengelolaan referensi, dan ekspor dokumen ke format `.docx`.

> [!NOTE]
> Skripsi Studio dirancang sebagai alat bantu penulisan dan pengorganisasian naskah akademik, bukan pengganti bimbingan dosen pembimbing maupun jaminan kelulusan.

---

## Fitur Utama

- **Brainstorming Judul & Perumusan Awal**: Eksplorasi ide judul, rumusan masalah, dan arah penelitian melalui `/dashboard/brainstorming` (`/api/brainstorming`).
- **Manajemen Proyek & Identitas Penelitian**: Kelola daftar proyek skripsi, identitas mahasiswa/kampus, dan pengaturan penelitian di `/dashboard/proyek` serta `/dashboard/proyek-baru`.
- **Katalog Pedoman Kampus & Struktur Bab**: Pilih atau sesuaikan pedoman penulisan kampus serta susun struktur bab dan sub-bab di `/dashboard/pedoman` (`/api/guidelines/catalog`).
- **Studio Penulisan per Sub-Bab**: Editor rich-text berbasis **Tiptap 3** (mendukung tabel, daftar berurutan/tak berurutan, _subscript_/_superscript_, perataan teks, dan format akademik) dengan konteks bab yang selalu tersedia.
- **Asisten AI Terintegrasi**: Dukungan **Google Gemini** (`@google/genai`) dan konfigurasi multi-provider terenkripsi per akun untuk menyusun _blueprint_ bab, saran sub-bab, serta draf konten (`/api/ai/blueprint`, `/api/ai/suggest-subchapters`, `/api/ai/generate`).
- **Pencarian & Ekstraksi Referensi**: Cari literatur ilmiah melalui **OpenAlex**, pencarian konteks web/statistik (**SearXNG** / **DuckDuckGo** / **BPS**), serta ekstrak teks dari berkas **PDF** dan **DOCX** (`/api/references/search`, `/api/references/extract`).
- **Ekspor Dokumen `.docx`**: Unduh naskah skripsi yang tersusun rapi dalam format Microsoft Word (`.docx`) menggunakan pustaka `docx`.
- **Autentikasi & Sinkronisasi Cloud**: Login, callback OAuth, dan reset kata sandi melalui **Supabase** dengan penyimpanan proyek di database serta dukungan penyimpanan lokal.

---

## Alur Mekanisme Kerja

```mermaid
flowchart TD
    A["Masuk / Daftar (Supabase Auth)"] --> B["Dashboard Skripsi Studio"]
    B --> C["Brainstorming Judul (/api/brainstorming)"]
    B --> D["Pilih Pedoman Kampus (/api/guidelines/catalog)"]
    C --> E["Buat Proyek & Identitas Penelitian"]
    D --> E
    E --> F["Susun Struktur Bab & Sub-Bab (Blueprint AI & Saran Sub-Bab)"]
    F --> G["Kumpulkan Referensi (OpenAlex / Web / BPS & Ekstrak PDF/DOCX)"]
    G --> H["Studio Penulisan Tiptap + Asisten AI (/api/ai/generate)"]
    H --> I["Simpan Otomatis (Supabase DB + Lokal)"]
    I --> J["Ekspor Naskah Skripsi (.docx)"]
```

---

## Tech Stack

| Kategori               | Teknologi                                                                   |
| ---------------------- | --------------------------------------------------------------------------- |
| **Framework**          | Next.js 16 (App Router), React 19, TypeScript 5                             |
| **Styling & Ikon**     | Tailwind CSS 4, Lucide React                                                |
| **Editor Rich-Text**   | Tiptap 3 (`@tiptap/react`, `starter-kit`, `table`, `text-align`, dll.)      |
| **Backend & Database** | Next.js Route Handlers, Supabase (`@supabase/supabase-js`, `@supabase/ssr`) |
| **AI**                 | Google GenAI SDK (`@google/genai`)                                          |
| **Dokumen & Parsing**  | `docx`, `mammoth`, `pdf-parse`                                              |
| **Kualitas Kode**      | ESLint 10, Prettier 3, Husky, lint-staged                                   |

---

## Struktur Proyek

```text
web-skripsi/
├── src/
│   ├── app/              # Halaman App Router (/login, /dashboard, /auth) & API routes (/api/*)
│   ├── components/       # Komponen UI dan editor
│   ├── data/             # Data statis / katalog pedoman
│   └── lib/              # Utilitas, klien Supabase, integrasi AI, dan helper ekspor
├── supabase/
│   ├── schema.sql        # Skema database utama Supabase
│   └── migrations/       # Migrasi database bertahap
├── tests/                # Pengujian aplikasi (dijalankan via node tests/run.mjs)
├── docs/                 # Dokumentasi internal & catatan arsitektur
├── PRODUCT.md            # Spesifikasi produk dan prinsip desain Skripsi Studio
├── GLOSSARY.md           # Daftar istilah domain proyek
└── .env.example          # Template variabel lingkungan
```

---

## Memulai (Getting Started)

### Prasyarat

- **Node.js** versi 20 atau lebih baru
- **npm** (atau package manager yang kompatibel)
- Project **Supabase** (untuk autentikasi dan database)
- **Google Gemini API Key**

### Langkah Instalasi

1. **Clone repositori**

   ```bash
   git clone https://github.com/Tegar30/skripsi-studio.git
   cd skripsi-studio
   ```

2. **Pasang dependensi**

   ```bash
   npm install
   ```

3. **Konfigurasi variabel lingkungan**

   Salin `.env.example` menjadi `.env.local`, lalu isi nilai yang diperlukan:

   ```bash
   cp .env.example .env.local
   ```

   _(Di Windows PowerShell: `Copy-Item .env.example .env.local`)_

4. **Siapkan database Supabase**

   Jalankan SQL dari [supabase/schema.sql](supabase/schema.sql) dan berkas migrasi di dalam [supabase/migrations/](supabase/migrations/) melalui SQL Editor di dashboard Supabase Anda.

5. **Jalankan server pengembangan**

   ```bash
   npm run dev
   ```

   Buka [http://localhost:3000](http://localhost:3000) di browser untuk mulai menggunakan Skripsi Studio.

---

## Variabel Lingkungan

### Wajib

| Variabel                        | Keterangan                                                                                                   |
| ------------------------------- | ------------------------------------------------------------------------------------------------------------ |
| `GEMINI_API_KEY`                | Kunci API Google Gemini default (server-side).                                                               |
| `NEXT_PUBLIC_SUPABASE_URL`      | URL project Supabase Anda.                                                                                   |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | Anon/public key project Supabase Anda.                                                                       |
| `API_KEY_ENCRYPTION_SECRET`     | **Wajib di produksi**: 64 karakter hex untuk enkripsi API key pengguna (buat dengan `openssl rand -hex 32`). |

### Opsional

| Variabel                    | Keterangan                                                                                                                                                      |
| --------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `GEMINI_MODEL`              | Override model Gemini default.                                                                                                                                  |
| `OPENALEX_API_KEY`          | Kunci API OpenAlex gratis (tanpa ini tetap berjalan dengan kuota gratis bersama per IP).                                                                        |
| `SUPABASE_SERVICE_ROLE_KEY` | Kunci service role server-side untuk menghapus identitas auth saat hapus akun dan menulis tabel `search_cache` (bypass RLS).                                    |
| `SEARXNG_BASE_URL`          | URL instance SearXNG untuk pencarian web gratis tanpa API key (jika kosong/gagal, fallback ke DuckDuckGo HTML).                                                 |
| `BPS_API_KEY`               | Kunci API data statistik BPS (`webapi.bps.go.id`).                                                                                                              |
| `ENABLE_GEMINI_GROUNDING`   | _Kill switch_ global Google Search Grounding pada Gemini (isi `"false"` untuk mematikan secara global; biarkan kosong untuk mengikuti pengaturan per provider). |

---

## Skrip Tersedia

| Perintah            | Fungsi                                             |
| ------------------- | -------------------------------------------------- |
| `npm run dev`       | Menjalankan server pengembangan Next.js            |
| `npm run build`     | Membangun aplikasi untuk produksi                  |
| `npm run start`     | Menjalankan hasil build produksi                   |
| `npm run lint`      | Menjalankan pemeriksaan ESLint                     |
| `npm run typecheck` | Memeriksa tipe TypeScript (`tsc --noEmit`)         |
| `npm test`          | Menjalankan suite pengujian (`node tests/run.mjs`) |

---

## Dokumentasi Terkait

- [PRODUCT.md](PRODUCT.md) — Tujuan produk, pengguna sasaran, dan prinsip desain
- [GLOSSARY.md](GLOSSARY.md) — Glosarium istilah domain
- [docs/](docs/) — Dokumentasi teknis dan panduan pengembangan
