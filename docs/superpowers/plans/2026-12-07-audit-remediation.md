# Rencana Perbaikan & Hardening Bertahap (8 Tahap) — `web-skripsi`

> **For agentic workers:** REQUIRED SUB-SKILL: Use `superpowers:subagent-driven-development` (recommended) or `superpowers:executing-plans` to implement this plan stage-by-stage. Steps use checkbox (`- [ ]`) syntax for tracking. **JANGAN mulai implementasi atau build sebelum pengguna menyetujui tahap yang ingin dikerjakan.**

**Goal:** Menutup seluruh 20 temuan audit `web-skripsi` dalam **8 tahap yang terpisah, berurutan, dan masing-masing punya gerbang verifikasi (exit gate)** sehingga setiap tahap dapat dikerjakan, diuji, dan di-review tanpa merusak bagian lain.

**Architecture:** Setiap tahap dibatasi pada satu domain tanggung jawab (Keamanan Server → API Key → DB & CRUD → AI Client/Parser → Pipeline Prompt AI → Ekspor DOCX → Studio Editor → Halaman Lain, A11y & Cleanup). Tahap awal menutup celah keamanan paling kritis terlebih dahulu sebelum memperbaiki integritas data, logika AI/DOCX, dan UI/UX.

**Tech Stack:** Next.js 16.5.0 (App Router, Turbopack), React 19, TypeScript 5, Tailwind CSS v4, Supabase SSR/Postgres + RLS, `@google/genai`, `docx`, `pdf-parse`, `mammoth`, Node test runner (`node tests/run.mjs`).

**Spec:** [audit_report.md](file:///C:/Users/Administrator/.gemini/antigravity/brain/37fa902a-9bbb-4af3-a4e0-bad61d415bdc/audit_report.md)

---

## Peta Jalan 8 Tahap (Overview)

```mermaid
flowchart LR
    T1["Tahap 1: Keamanan Server & Auth"] --> T2["Tahap 2: Enkripsi API Key & Pengaturan"]
    T2 --> T3["Tahap 3: RLS, Indeks DB & CRUD Proyek"]
    T3 --> T4["Tahap 4: AI Client, DOI & Parser"]
    T4 --> T5["Tahap 5: Unifikasi Prompt AI & Validator"]
    T5 --> T6["Tahap 6: Ekspor DOCX & Rich-Text"]
    T6 --> T7["Tahap 7: Keamanan & Stabilitas Studio"]
    T7 --> T8["Tahap 8: Halaman Lain, A11y & Cleanup"]
```

| Tahap | Fokus Utama | Temuan Audit | Prasyarat / Ketergantungan | Gerbang Selesai (Exit Gate) |
|---|---|---|---|---|
| **Tahap 1** | Keamanan Server, Auth Callback, & Upload PDF/DOCX | #1, #3, #5 | Tidak ada | `tests/security.test.ts` PASS + `tsc` exit 0 |
| **Tahap 2** | Enkripsi/Masking API Key & Halaman Pengaturan | #2, #3, #10c, #14a, #19 | Tahap 1 + env `API_KEY_ENCRYPTION_SECRET` | `GET /api/account/providers` tidak lagi kirim `api_key` mentah + `tsc` & `npm test` PASS |
| **Tahap 3** | RLS Supabase, Indeks DB, & Integritas CRUD Proyek/Bab | #4, #7, #14b, #15 | Tahap 1 + jalankan SQL di Supabase | `tests/project-store.test.ts` PASS + `/api/chapter-context` tidak 404 + `tsc` PASS |
| **Tahap 4** | Hardening `ai-client.ts`, DOI OpenAlex, & Parser Kecil | #10, #13, #16b-c | Tahap 1 & 2 | `tests/source-search.test.ts` + `chapter-number` + `writing-rules` PASS |
| **Tahap 5** | Unifikasi Engine Prompt AI (`resolveRules`) & Validator | #9, #13 | Tahap 4 | `tests/academic.test.ts` PASS + 0 duplikasi konteks/kontradiksi prompt |
| **Tahap 6** | Fidelitas Ekspor DOCX & Round-Trip Rich-Text | #11, #18 | Tahap 3 | `tests/export-docx.test.ts` + `tests/rich-text.test.ts` PASS |
| **Tahap 7** | Keamanan Klien, Stabilitas, & Race Condition Studio | #6, #8, #12b, #16a, #17, #19 | Tahap 6 | Paste XSS terblokir, `beforeunload` aktif, `xlsx@0.18.5` terganti, `tsc` & `npm test` PASS |
| **Tahap 8** | Alur Proyek Baru/Pedoman, Aksesibilitas Inti, & Cleanup | #12a, #12c, #17, #19, #20 | Tahap 7 | Kode mati terhapus, `npx tsc --noEmit; npm test; npm run lint` PASS |

---

## Global Constraints

- **Next.js 16.5.0 `instant` config:** Pertahankan `export const instant = false;` di seluruh Server Component `page.tsx`/`layout.tsx`; jangan tambahkan ke file `"use client"`.
- **Auth & Guard:** Pertahankan `AuthGuard` dan alur sesi Supabase SSR.
- **Bahasa & Copy:** Semua pesan error, label UI, dan notifikasi dalam Bahasa Indonesia yang jelas dan mencantumkan solusi.
- **Perintah PowerShell Windows:** Pisahkan perintah dengan `;` (bukan `&&`).
- **Gaya `/ponytail full`:** Perubahan minimal dan tepat sasaran; jangan tambah framework/abstraksi yang tidak diminta.

## Review Focus

Lima kelas input/kegagalan berisiko tinggi yang wajib dikunci oleh tes pada tahap pemiliknya:
1. **SSRF & Open Redirect bypass:** `base_url` `http://169.254.169.254/latest/meta-data`, `https://localhost:3000`, `https://[::1]`, dan redirect `/\evil.example` → wajib ditolak sebelum `fetch()`/`redirect()` (**Tahap 1**).
2. **Kompatibilitas API key lama vs baru:** Baris lama plaintext di `user_api_providers` tetap terbaca oleh `decryptApiKey()`, sedangkan penulisan baru terenkripsi `enc:v1:...` dan tidak pernah dikembalikan mentah di respons HTTP (**Tahap 2**).
3. **Normalisasi DOI & en-dash angka:** `https://doi.org/10.1234/abc` tidak menjadi `https://doi.org/https://doi.org/...` dan `2020–2024` menjadi `2020-2024` (bukan `2020, 2024`) (**Tahap 4**).
4. **DOCX null-safety & tata letak:** Proyek dengan field `null`/`undefined` + `paper_size: "F4 / Folio"` + `body_page_start: "chapter_arabic_arabic"` tidak crash dan menghasilkan dimensi F4 + angka Arab (**Tahap 6**).
5. **Paste XSS & pindah subbab saat AI berjalan:** Paste `<img src=x onerror=alert(1)>` tersanitasi menjadi teks polos, dan hasil AI dari subbab `1.1` tidak menimpa editor jika pengguna sudah berpindah ke `2.1` (**Tahap 7**).

---

## Tahap 1 — Fondasi Keamanan Server, Auth Callback, & Upload PDF/DOCX

**Tujuan:** Membangun utilitas validasi keamanan inti dan menutup 3 celah keamanan kritis yang bisa dieksploitasi tanpa login atau lewat tautan login (#1, #3, #5).

**Files:**
- Create: `src/lib/crypto-key.ts`, `tests/security.test.ts`
- Modify: `src/lib/server-validation.ts`, `src/app/auth/callback/route.ts`, `src/lib/supabase.ts`, `src/app/api/references/extract/route.ts`, `tests/run.mjs`

**Interfaces:**
- Produces:
  - `encryptApiKey(plain: string, secretHex?: string): string` & `decryptApiKey(stored: string, secretHex?: string): string` (`src/lib/crypto-key.ts`)
  - `assertSafeExternalUrl(raw: string): string`, `safeRedirectPath(raw: string | null | undefined, fallback?: string): string`, `parseJsonObject(request: Request): Promise<Record<string, unknown> | null>` (`src/lib/server-validation.ts`)

- [ ] **1.1 Tulis failing test di `tests/security.test.ts`** (round-trip AES-256-GCM + fallback legacy plaintext; penolakan URL SSRF `http:`, `localhost`, `127.0.0.1`, `169.254.169.254`, `10.0.0.1`, `[::1]`; penolakan redirect `//evil.com`, `/\evil.com`, `https://evil.com`) dan daftarkan di `tests/run.mjs`.
- [ ] **1.2 Jalankan tes awal untuk memastikan gagal:** `node tests/run.mjs`
- [ ] **1.3 Implementasi `src/lib/crypto-key.ts` & perluas `src/lib/server-validation.ts`** dengan 3 fungsi validator + enkripsi AES-256-GCM (`enc:v1:<iv>:<tag>:<cipher>`).
- [ ] **1.4 Perbaiki Open Redirect di `src/app/auth/callback/route.ts` & `src/lib/supabase.ts`:** selalu gunakan `request.nextUrl.origin` (bukan header `Origin`), pakai `safeRedirectPath()`, dan hapus dead upsert tabel `public.profiles` di `supabase.ts:84-97`.
- [ ] **1.5 Amankan `POST /api/references/extract`:** wajibkan `getRouteAuth(request)` (`401` jika belum login), tolak `file.size > 10 * 1024 * 1024` (`413`), cek magic bytes (`%PDF-` / `PK\x03\x04`), dan bungkus `parser.getText()` dengan `try { ... } finally { await parser.destroy(); }`.
- [ ] **1.6 Exit Gate Tahap 1:** Jalankan `npx tsc --noEmit; npm test` → harus exit 0 dan seluruh tes PASS, lalu commit `security: harden auth callback, extract upload, and core validators`.

---

## Tahap 2 — Enkripsi API Key & Hardening Halaman Pengaturan

**Tujuan:** Memastikan API key pengguna tidak pernah disimpan plaintext maupun dikirim balik ke browser, menutup SSRF di endpoint provider, dan menghentikan spam request per ketikan di Pengaturan (#2, #3, #10c, #14a, #19).

**Prasyarat:** Tambahkan `API_KEY_ENCRYPTION_SECRET` (64 karakter hex acak) ke `.env.local` & env deployment.

**Files:**
- Modify: `src/app/api/account/providers/route.ts`, `src/app/api/ai/test-provider/route.ts`, `src/lib/ai-client.ts` (dekripsi key), `src/app/dashboard/pengaturan/PengaturanClient.tsx`, `src/components/settings/WritingPreferences.tsx`

**Interfaces:**
- Consumes: `encryptApiKey`, `decryptApiKey`, `assertSafeExternalUrl`, `parseJsonObject`, `toPublicProvider`, `normalizeGeminiModel`
- Produces: `GET`/`POST /api/account/providers` hanya mengembalikan `PublicApiProvider & { has_api_key: boolean }`; `POST /api/ai/test-provider` menerima `providerId?: string`.

- [ ] **2.1 Perbarui `src/app/api/account/providers/route.ts`:** gunakan `parseJsonObject()`, validasi `base_url` lewat `assertSafeExternalUrl()`, enkripsi `api_key` lewat `encryptApiKey()`, kembalikan `toPublicProvider()` + `has_api_key` (tanpa `api_key` mentah), dan balas `404` bila `PATCH`/`DELETE` tidak mengenai baris mana pun.
- [ ] **2.2 Perbarui `src/app/api/ai/test-provider/route.ts` & dekripsi di `src/lib/ai-client.ts`:** dukung `providerId` untuk membaca & mendekripsi key di server, validasi `baseUrl` lewat `assertSafeExternalUrl()`, pakai `normalizeGeminiModel()`, pasang `AbortSignal.timeout(15_000)`, dan batasi pesan error internal agar tidak memantulkan respons mentah.
- [ ] **2.3 Perbarui `PengaturanClient.tsx` & `WritingPreferences.tsx`:** hapus `PATCH` per ketikan (ganti `onBlur` / tombol **Simpan**), kirim `providerId` saat "Tes Koneksi", ganti default `"APA 7"` → `"APA 7th"`, dan satukan state `profile` antara parent dan `WritingPreferencesTab`.
- [ ] **2.4 Exit Gate Tahap 2:** Jalankan `npx tsc --noEmit; npm test` → exit 0, lalu commit `security: encrypt API keys, mask provider responses, and fix settings saves`.

---

## Tahap 3 — RLS Supabase, Indeks DB, & Integritas CRUD Proyek/Bab

**Tujuan:** Menutup celah eskalasi template publik di RLS, mencegah hilangnya data bab saat simpan proyek, memperbaiki `/api/chapter-context` yang selalu 404, menghapus schema drift, dan menambah indeks performa (#4, #7, #14b, #15).

**Files:**
- Modify: `supabase/schema.sql`, `src/app/api/projects/route.ts`, `src/app/api/chapter-context/route.ts`, `src/lib/project-store.ts`, `src/app/api/references/route.ts`, `src/app/api/guidelines/route.ts`, `src/app/api/account/settings/route.ts`
- Create: `tests/project-store.test.ts` (+ daftarkan di `tests/run.mjs`)

- [ ] **3.1 Tulis failing test di `tests/project-store.test.ts`** untuk `mergeChapterContent`, `extractSubchapterContent`, `renumberChapterSubchapters`, dan `extractPreviousChapterContext` (termasuk bab 8–10 & batas panjang).
- [ ] **3.2 Perbarui `supabase/schema.sql`:**
  - Tambahkan `with check (auth.uid() = user_id and is_public_template = false)` pada `guidelines_update`.
  - Ubah trigger `set_chapter_lock_by_stage` menjadi `new.chapter_number >= 4`.
  - Tambahkan 3 indeks btree (`projects(user_id, updated_at desc)`, `project_references(project_id, created_at desc)`, `writing_guidelines(user_id)`).
  - Sinkronkan kolom `project_references` (`url`, `source_type`) agar cocok dengan API.
- [ ] **3.3 Perbaiki `src/app/api/projects/route.ts` & `src/lib/project-store.ts`:** default `{}` untuk `layout_preferences`/`writing_style_prompts`, cek `{ error }` di setiap tulis/hapus bab, ubah `.slice(0, 7)` → `.slice(0, 10)`, validasi `logo_url` (`/logo-kampus/...` atau `https://...`), `stage`, & `guideline_id`, balas `404` pada `PUT`/`DELETE` 0 row, `.limit(100)` di `GET`, batch upsert di `saveSupabaseProject()`, update `updated_at`, dan hapus pemanggilan `auth.getUser()` ganda.
- [ ] **3.4 Perbaiki `src/app/api/chapter-context/route.ts`:** query langsung menggunakan `supabase` & `user` dari `getRouteAuth(request)` + validasi `isUuid(projectId)` & `clampInt(chapterNumber, 1, 10)`.
- [ ] **3.5 Bersihkan schema drift & race condition di `references/route.ts`, `guidelines/route.ts`, & `account/settings/route.ts`:** hapus cabang fallback error ganda, tulis `extracted_text` saat `POST /api/guidelines`, tambah `.limit(100)`, dan update hanya field yang hadir di `PUT /api/account/settings` (batas JSONB ≤ 32 KB).
- [ ] **3.6 Exit Gate Tahap 3:** Jalankan `npx tsc --noEmit; npm test` → exit 0, commit `fix: harden RLS, fix project/chapter persistence, and align DB schema`, lalu **jalankan SQL migrasi di Supabase SQL Editor**.

---

## Tahap 4 — Hardening `ai-client.ts`, Normalisasi DOI, & Parser Kecil

**Tujuan:** Memisahkan `systemInstruction` Gemini dari prompt user, memperbaiki URL DOI ganda & deduplikasi OpenAlex/Crossref, menjaga en-dash angka, dan memperbaiki bug parser Romawi serta Brainstorming (#10, #13, #16b-c).

**Files:**
- Modify: `src/lib/ai-client.ts`, `src/lib/academic/source-search.ts`, `src/lib/academic/chapter-number.ts`, `src/lib/writing-rules.ts`, `src/app/api/brainstorming/route.ts`
- Create: `tests/source-search.test.ts` (+ daftarkan di `tests/run.mjs`)
- Modify: `tests/chapter-number.test.ts`, `tests/writing-rules.test.ts`

**Interfaces:**
- Produces: `normalizeDoi(raw: string): string` (`src/lib/academic/source-search.ts`)

- [ ] **4.1 Tulis failing tests:**
  - `tests/source-search.test.ts`: `normalizeDoi("https://doi.org/10.1234/ABC") === "10.1234/abc"` & dedup OpenAlex+Crossref menghasilkan 1 entri ber-URL `https://doi.org/10.1234/abc`.
  - `tests/chapter-number.test.ts`: `parseChapterNumber("Bab 2: Model X") === 2` & `parseChapterNumber("Bab 3: Lampiran C") === 3`.
  - `tests/writing-rules.test.ts`: `sanitizeParagraphOutput("tahun 2020–2024 dan 10–20%")` → `"tahun 2020-2024 dan 10-20%"`.
- [ ] **4.2 Perbaiki `src/lib/ai-client.ts`:** kirim `systemInstruction` via `config: { systemInstruction, tools }`, batasi fallback tanpa `googleSearch` hanya pada error tool-unsupported (bukan `429`/`500`), validasi `base_url` dengan `assertSafeExternalUrl()`, tambah `AbortSignal.timeout(30_000)`, dan hapus dead exports (`AI_MODEL`, `fallbackClient`, `isAiConfigured`, `getAiClient`).
- [ ] **4.3 Perbaiki `source-search.ts`, `chapter-number.ts`, `writing-rules.ts`, & `brainstorming/route.ts`:** implementasi `normalizeDoi()` + `AbortSignal.timeout(15_000)` + hapus dead `shouldUseOpenAlexOnly()`; jangkarkan regex Romawi ke `bab\s+([IVX]+)\b`; lindungi en-dash antar angka + hapus dead `applyParagraphRules()`; cocokkan `/^\[?S(\d+)\]?$/i` di `brainstorming/route.ts` & balas `502` bila JSON rusak.
- [ ] **4.4 Exit Gate Tahap 4:** Jalankan `npx tsc --noEmit; npm test` → exit 0, commit `fix: separate Gemini systemInstruction, normalize DOIs, and repair parsers`.

---

## Tahap 5 — Unifikasi Pipeline Berpikir AI & Validasi Output

**Tujuan:** Menghilangkan kontradiksi antar 5 lapis prompt, mengaktifkan `resolveRules()`, menghentikan pemotongan konteks 8.000 karakter & duplikasi blok, serta memperbaiki validasi sitasi & relevansi referensi (#9, #13).

**Files:**
- Modify: `src/app/api/ai/generate/route.ts`, `src/lib/academic/prompt-builder.ts`, `src/lib/academic/section-recipes.ts`, `src/lib/academic/section-prompts.ts`, `src/lib/academic/output-validator.ts`, `src/lib/academic/reference-retriever.ts`, `src/app/api/ai/suggest-subchapters/route.ts`
- Modify: `tests/academic.test.ts`

- [ ] **5.1 Tulis failing tests di `tests/academic.test.ts`:**
  - `validateOutput()` tidak memicu warning `minYear` untuk buku klasik (`sourceType: "buku"`).
  - `validateOutput()` mendeteksi kedua pola placeholder & memvalidasi sitasi.
  - `retrieveReferences()` memprioritaskan chunk `score > 0` di atas `score === 0` meski berstatus `verified`.
- [ ] **5.2 Aktifkan `resolveRules()` & hilangkan duplikasi/truncation di `generate/route.ts` & `prompt-builder.ts`:** panggil `resolveRules()` dengan `project`, `guideline`, `methodProfile.id`, `hasData`, `hasReferences`; hapus `externalContext` duplikat dan tempelan kedua `${contextBlock}` (`route.ts:380`); batasi `previousContext` maks 3.000 karakter di sumbernya dan hapus `.slice(0, 8000)` destruktif pada prompt terstruktur.
- [ ] **5.3 Seragamkan aturan antar modul:** satu placeholder `[PERLU DATA LAPANGAN: ...]`, normalisasi `method` via `getMethodProfile()` di `section-recipes.ts` & `suggest-subchapters/route.ts`, hapus default Chapter 6 → `"gambaran_umum"`, selaraskan aturan daftar/tabel, dan selesaikan kontradiksi `[REF-N]` vs APA (konversi `[REF-N]` ke format `(Penulis, Tahun)` saat post-process dari `selectedRefs` agar tidak bocor mentah ke naskah).
- [ ] **5.4 Perketat validator & retrieval:** jalankan `validateOutput()` pada `revise_selection`/`revise_instruction`, kecualikan buku/regulasi pada `minYear`, urutkan `reference-retriever.ts` berdasarkan `score > 0` terlebih dahulu, dan perbaiki dedup case-insensitive di `suggest-subchapters/route.ts`.
- [ ] **5.5 Exit Gate Tahap 5:** Jalankan `npx tsc --noEmit; npm test` → exit 0, commit `fix: unify AI prompt rules, wire resolveRules, and fix output validation`.

---

## Tahap 6 — Fidelitas Ekspor DOCX & Round-Trip Rich-Text

**Tujuan:** Memastikan ekspor Microsoft Word tidak pernah crash pada proyek baru/kosong, mematuhi 100% pengaturan tata letak kampus, menyertakan Daftar Pustaka, dan menjaga konsistensi HTML ↔ teks akademik (#11, #18).

**Files:**
- Modify: `src/lib/exportDocx.ts`, `src/lib/rich-text.ts`
- Create: `tests/export-docx.test.ts` (+ daftarkan di `tests/run.mjs`)
- Modify: `tests/rich-text.test.ts`

- [ ] **6.1 Tulis failing tests di `tests/export-docx.test.ts` & `tests/rich-text.test.ts`:**
  - Proyek dengan field `null`/`undefined` tidak crash saat build paragraf/section DOCX.
  - `paper_size: "F4 / Folio"` memakai dimensi `12189 x 18709` twips; `body_page_start: "chapter_arabic_arabic"` memakai `DECIMAL`; `LIST_LINE` mencocokkan `A.`, `B.`, `C.`, `a.`, `b.`.
  - `CAPTION_LINE` tidak memusatkan kalimat `"Tabel tersebut menunjukkan..."`; tabel dengan `|` ter-escape rapi.
- [ ] **6.2 Perbaiki `src/lib/exportDocx.ts`:** coalesce semua field & `chapter.content` dengan `?? ""`, petakan semua `LayoutPreferences` (A4/F4/Letter, `DECIMAL` body, hidden front-matter, `page_number_position`, `chapter_number_format`, `size_cover_title`/`size_subchapter`/`size_caption`), perbaiki `LIST_LINE`, pakai `parseInlineRuns` pada heading/caption, set `tableHeader: true` + bold pada header tabel, validasi PNG/JPEG di `fetchLogoBuffer`, gunakan `toRomanNumeral` dari `project-store.ts`, dan tambahkan seksi **DAFTAR PUSTAKA** otomatis.
- [ ] **6.3 Perbaiki `src/lib/rich-text.ts`:** ekspor & samakan `CAPTION_LINE`, ratakan nested `<div>` secara rekursif di `domToAcademicText()`, dan escape `|`/`\n` di sel tabel.
- [ ] **6.4 Exit Gate Tahap 6:** Jalankan `npx tsc --noEmit; npm test` → exit 0, commit `fix: repair DOCX export fidelity, null safety, and rich-text round-trip`.

---

## Tahap 7 — Keamanan Klien, Stabilitas, & Race Condition Studio Editor

**Tujuan:** Mengamankan Studio dari paste XSS & link `javascript:`, menghilangkan kehilangan data saat refresh/ekspor/pindah subbab, menegakkan kunci bab di toolbar, mengganti `xlsx@0.18.5`, dan merapikan UI Studio (#6, #8, #12b, #16a, #17, #19).

**Files:**
- Modify: `src/app/(studio)/dashboard/studio/[projectId]/StudioClient.tsx`, `src/app/globals.css`, `package.json`

- [ ] **7.1 Keamanan klien & ganti `xlsx@0.18.5`:** pasang `onPaste` plain-text sanitizer di `contentEditable`, validasi `href` referensi via `safeHttpUrl()`, dan ganti `xlsx@0.18.5` dengan parser aman (`exceljs` atau CSV-safe fallback) pada `handleExcelImport`.
- [ ] **7.2 Proteksi data & race condition:** pasang `beforeunload` saat `!saved`, `switchSeqRef` di `handleChapterClick`, kunci `targetSubId` sebelum `await callAi()` di `handleAutoWrite`/`handleRevise`, guard `saving` pada `handleSave`, sertakan `readEditorText()` pada `handleExport()`, dan tampilkan `data.warnings` di `handleWriteChapter()`.
- [ ] **7.3 Kunci bab, history, & konsistensi:** terapkan `if (sectionLocked) return` + `disabled={sectionLocked}` di seluruh toolbar & impor Excel, sinkronkan `editorHistoryRef.current.lastHtml` setelah mutasi programatis, perbaiki fallback `activeChapterId` dari bab pertama, samakan batas 7 bab (`id: String(nextNumber)`), dan debounce simpan `Tahun min` (400 ms).
- [ ] **7.4 Polish UI/A11y Studio:** portal-kan dropdown list-marker, tambah CSS `[data-placeholder]:empty::before` di `globals.css`, samakan tombol Bold (`h-7 w-7`), tambah `inert`/visibilitas pada drawer mobile tertutup, tambah `aria-label` tombol mobile `Simpan`/`Ekspor DOCX`, `aria-live="polite"`, `overscroll-contain`, dan ganti `"..."` → `"…"`.
- [ ] **7.5 Exit Gate Tahap 7:** Jalankan `npx tsc --noEmit; npm test` → exit 0, commit `fix: harden Studio editor against XSS, race conditions, and data loss`.

---

## Tahap 8 — Halaman Lain, Aksesibilitas Komponen Inti, & Pembersihan Kode Mati

**Tujuan:** Memperbaiki fitur putus di Proyek Baru & Pedoman, menyelesaikan seluruh temuan aksesibilitas keyboard/screen reader pada komponen inti, dan menghapus kode mati & duplikasi (#12a, #12c, #17, #19, #20).

**Files:**
- Modify: `src/app/dashboard/proyek-baru/ProyekBaruClient.tsx`, `src/components/pedoman/TemplateSelector.tsx`, `src/components/pedoman/GuidelineUploader.tsx`, `src/components/pedoman/CampusCatalogBrowser.tsx`, `src/app/dashboard/pedoman/PedomanClient.tsx`, `src/app/dashboard/brainstorming/BrainstormingClient.tsx`, `src/app/login/LoginClient.tsx`
- Modify: `src/components/structure/ChapterTree.tsx`, `src/components/ui/Modal.tsx`, `src/components/AccountMenu.tsx`, `src/components/settings/SpacingSection.tsx`, `src/components/settings/PaperMarginSection.tsx`, `src/components/settings/PageNumberSection.tsx`, `src/components/settings/HierarchyCitationSection.tsx`, `src/components/settings/WritingPreferences.tsx`
- Delete: `src/components/structure/SubChapterEditor.tsx`, `src/lib/academic/structure.ts`, `tests/structure.test.ts` (update `tests/run.mjs`)

- [ ] **8.1 Perbaiki Proyek Baru, Pedoman, Brainstorming, & Login:**
  - `ProyekBaruClient.tsx`: simpan `extractedText` file data awal ke `initialDataText`, clamp `activeChapter` saat ganti `stage`, tahun akademik dinamis, konfirmasi/undo reset, ganti `transition-all`, tambah `aria-live`/`overscroll-contain`/`type="button"`.
  - `TemplateSelector.tsx`: hubungkan `selectedId` dengan tombol `"Gunakan di Proyek Baru"` + label radio + `aria-live`/`overscroll-contain`.
  - `GuidelineUploader.tsx`, `PedomanClient.tsx`, `CampusCatalogBrowser.tsx`: label input/textarea, `"Tutup"` → `"Bersihkan"`, hapus angka hardcode `"254"`, `overscroll-contain`.
  - `BrainstormingClient.tsx` & `LoginClient.tsx`: `safeHttpUrl()`, hubungkan `<Select>` dengan label, konfirmasi hapus riwayat, ubah `"Masuk sebagai Tamu / Admin"` → `"Masuk sebagai Tamu"`.
- [ ] **8.2 Perbaiki aksesibilitas komponen inti:**
  - `ChapterTree.tsx`: ubah `<span onClick>` ke `<button type="button">`, keluarkan `<input>` rename dari dalam `<button>`, ganti `focus:outline-none` → `focus-visible:ring-2`, simpan snapshot konten lokal agar Undo memulihkan isi subbab.
  - `Modal.tsx`: tambah focus trap (Tab/Shift+Tab) + restore focus saat ditutup + `type="button"`.
  - `AccountMenu.tsx` & `components/settings/*`: tambah `aria-label` pada tombol trigger, oper `label` ke semua `<Select>` & `NumberInput`, hapus export mati `uiCls`.
- [ ] **8.3 Hapus kode mati & duplikasi:** hapus `SubChapterEditor.tsx`, `src/lib/academic/structure.ts` (+ `tests/structure.test.ts`), dan pakai ulang `escapeHtml` dari `src/lib/rich-text.ts` di `StudioClient.tsx`.
- [ ] **8.4 Exit Gate Tahap 8 (Verifikasi Final):**
  - Jalankan `npx tsc --noEmit; npm test; npm run lint` → exit 0, seluruh unit test PASS.
  - Jalankan `npm run build` di terminal lokal (di luar sandbox Windows) untuk memverifikasi produksi penuh.
  - Commit `refactor: fix page flows, core a11y, and remove dead code`.
