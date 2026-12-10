# Tindak lanjut QA3 — urutan prioritas & pembagian manual

Tanggal: 2026-12-10. Sumber: laporan uji QA3 (AI, tabel, ekspor DOCX, Studio).

## A. Pekerjaan repo (bisa langsung dikerjakan)

Urutan = prioritas. Tiap item: test dulu, diff minimum, commit terpisah.

1. **B3 — Heading ekspor hitam.** `src/lib/exportDocx.ts` heading baris 418–464, 823, 1526 mewarisi warna default docx `2E74B5`. Set `color: "000000"` pada run heading. Test: `tests/export-docx.test.ts` assert run heading berwarna 000000. Verifikasi render ulang DOCX contoh.
2. **B2 — DAFTAR TABEL tanpa caption bernomor.** `extractSyncedCaptions()` (`src/lib/exportDocx.ts:561-588`) hanya membaca `CAPTION_LINE` (`src/lib/rich-text.ts:20`), fallback 1210–1234 mengklaim "belum ada tabel". Hitung blok `<table>` nyata; tabel tanpa caption → entri otomatis atau fallback jujur. Test: konten dengan tabel tanpa caption menghasilkan entri, bukan fallback kosong.
3. **B1 — AI grounding gagal total / timeout.** `src/app/api/ai/generate/route.ts:268-285` browsing sudah best-effort (catch skip); kegagalan 429 tetap muncul dari jalur generate. Tambah fallback otomatis tanpa `google_search` saat 429 + pesan status ke user; selaraskan batas waktu. Test planner/route untuk jalur fallback.
4. **B5 — Preview landscape.** `src/components/studio/WordEditor.tsx:260,2044`: lebar sheet mengikuti orientasi sub-bab aktif.
5. **B4 — Placeholder `[BUTUH REFERENSI]`** (`src/lib/pre-export-audit.ts:66-67`): naikkan ke kritis atau opsi bersihkan saat ekspor. Keputusan produk — tanyakan sebelum ubah severity.
6. **B6 — "Cari Referensi Otomatis"** belum ter-wire: sambungkan ke retrieval existing atau turunkan copy.
7. **Tambah `API_KEY_ENCRYPTION_SECRET` ke `.env.example`.** Wajib produksi (`src/lib/crypto-key.ts:33-39`) tapi tidak terdokumentasi di `.env.example`.
8. **Auth & keamanan akun:** forgot password (`resetPasswordForEmail` + halaman reset), tautkan guest ke email, hapus akun. Kode baru di repo; butuh langkah manual B.3.
9. **P2/P3 fitur:** ekspor PDF + pratinjau, riwayat versi + restore, sitasi terstruktur, find&replace next/prev, PWA offline, rate limiting route AI. Dikerjakan setelah 1–8.

## B. Tindakan manual (Supabase / Vercel / Google)

Tidak semua wajib sekarang. Wajib hanya untuk deploy produksi dan fitur terkait.

### B.1 Vercel — environment variables produksi (wajib sebelum deploy)

- Tujuan: build produksi berjalan; enkripsi API key gagal tertutup tanpa secret.
- Buka: Vercel → project → Settings → Environment Variables.
- Isi: `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`, `GEMINI_API_KEY`, `API_KEY_ENCRYPTION_SECRET` (64 hex, generate `openssl rand -hex 32`), opsional `GEMINI_MODEL`.
- Kembali ke saya: konfirmasi nama variabel terpasang (JANGAN kirim nilai secret), URL deployment untuk uji.

### B.2 Supabase — skema, RLS, bucket storage (wajib bila belum pernah dijalankan)

- Tujuan: tabel + RLS + upload referensi berfungsi.
- Buka: Supabase → SQL Editor; Storage.
- Jalankan berurutan: `supabase/schema.sql`, `supabase/migrations/20261208_enable_profiles_rls.sql`, `supabase/migrations/20261208_add_research_blueprint.sql`. Buat bucket `reference-docs` (dipakai di `ProyekBaruClient.tsx:127` dan `useReferences.ts:126`) + policy agar user hanya mengakses foldernya.
- Kembali ke saya: hasil eksekusi SQL (sukses/error), nama bucket + policy yang dibuat.

### B.3 Supabase — Auth redirect & provider (wajib untuk login Google/email/guest produksi)

- Tujuan: OAuth Google, konfirmasi email, dan reset password kembali ke URL benar; guest anon aktif.
- Buka: Authentication → URL Configuration; Providers.
- Set Site URL = domain produksi; tambah redirect `https://<domain>/auth/callback` (dipakai `src/lib/supabase.ts:70-72,106-112` dan `src/app/auth/callback/route.ts`). Aktifkan Google provider + Anonymous sign-ins (`signInAsGuest`, `supabase.ts:116-119`).
- Kembali ke saya: daftar redirect URL terpasang, status provider Google/Anonymous, error bila login gagal.

### B.4 Google AI Studio — kuota Gemini (hanya bila ingin grounding andal)

- Tujuan: 429 `RESOURCE_EXHAUSTED` pada `google_search` bukan bug kode; model ada (list 50 model).
- Buka: Google AI Studio → API key → usage/quota/billing.
- Cek kuota model default `gemini-4-hydrogen`, `gemini-3.8-flash`, `gemini-3.5-flash-lite` dan fitur grounding; naikkan bila perlu.
- Kembali ke saya: status kuota/billing; jangan kirim API key.

## Rekomendasi langkah pertama

Item A.1 + A.2 (heading hitam + DAFTAR TABEL). Murni repo, deterministik, sudah ada test `tests/export-docx.test.ts`, dampak langsung ke "siap kumpul", nol dependensi eksternal. Dilanjut A.3 (fallback AI).
