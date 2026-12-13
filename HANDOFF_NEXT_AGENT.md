# Handoff Brief — Skripsi Studio (`Tegar30/skripsi-studio`)

Dokumen ini berisi **instruksi wajib dari user**, **status proyek terakhir**, dan **daftar lengkap temuan audit yang BELUM diperbaiki** agar provider/agen AI berikutnya bisa langsung melanjutkan tanpa mengulang dari nol.

---

## 1. Aturan & Instruksi Wajib dari User (HARUS DIPATUHI)

1. **Bahasa & Gaya Komunikasi**:
   - Selalu gunakan **bahasa Indonesia sehari-hari yang sederhana dan jelas** (hindari jargon teknis yang berat saat menjelaskan ke user).
   - **Selalu diskusi dulu sebelum mengubah kode**: setiap kali user menyampaikan ide/fitur/masalah baru, berikan **saran, pertimbangan singkat, dan pertanyaan** terlebih dahulu. **Jangan langsung mengedit kode** sampai user menyetujui (kecuali perintah eksplisit seperti _"oke kerjakan"_ atau _"commit & push"_).
2. **Prinsip Kerja (Ponytail `full` mode)**:
   - Buat perubahan sekecil dan sebersih mungkin yang tuntas menyelesaikan masalah (_no over-engineering_).
   - Di akhir setiap jawaban, sertakan 1–2 baris catatan jujur tentang apa yang dilewati/belum dicek dan risikonya.
3. **Aturan Domain Skripsi & Anti-Halusinasi**:
   - **Jangan pernah mengarang data/referensi palsu**: jika data lapangan atau sumber belum ada, AI wajib menandai `[BUTUH DATA LAPANGAN: ...]` atau `[BUTUH REFERENSI: ...]` (kecuali peraturan UU/PP/Perda yang memang dibahas di dalam artikel terverifikasi — kutip melalui artikelnya).
   - **Brainstorming Judul**:
     - Sumber referensi dikunci ke artikel jurnal, minimal 3 sumber (maksimal fleksibel), dengan 4 tingkat relevansi di prompt AI, dan tampilkan catatan peringatan jika sumber `<= 2`.
     - Di halaman **Proyek Baru**, pilihan sumber diperluas (Jurnal, Buku, Prosiding, Tesis, Laporan BPS, Web, Peraturan Hukum, Surat Kabar/Majalah, Paten/Software/Working Paper) dan **tidak** membatasi AI mencari sumber lain.
   - **Hierarki Sub-bab (Generik Semua Level `N` → `N+1`)**:
     - Jika sub-bab **sudah punya anak** (dibuat user), AI di induk cukup menulis **paragraf pengantar singkat** (2–4 kalimat).
     - Jika **belum punya anak** dan bahasannya terpecah menjadi beberapa teori/aspek, AI boleh memecahnya dengan heading `### Judul` dan sistem otomatis meng-index-nya ke Daftar Isi.
   - **Sistem Rak Aturan**: Jangan menghapus atau mengubah makna aturan penulisan yang sudah ada di `rule-resolver.ts`, `chapter-rules.ts`, `section-recipes.ts`, `output-validator.ts`, `writing-rules.ts`.
   - **Google Search Grounding**: Hanya aktif saat opsi **Pencarian Internet** di proyek aktif (jangan dipanggil di setiap sub-bab untuk menghemat kuota).
4. **Aturan Teknis Next.js 16.5.0 & Windows**:
   - Pertahankan `export const instant = false;` di file Server Component (`page.tsx` / `layout.tsx`), **jangan** taruh di file `"use client"`.
   - OS adalah **Windows (PowerShell 5.1)**: gunakan `;` bukan `&&` di command, dan prefix git dengan `git -c safe.directory=C:/Users/Administrator/Documents/Proyek/web-skripsi`.

---

## 2. Status Proyek Terakhir

- **Branch**: `main` (commit terakhir: `d108642` — sudah di-push ke GitHub).
- **Tes & Linter**: `npx tsc --noEmit` (0 error), `npm run lint` (0 error, 33 warning), `npm test` (**100/100 lulus**).
- **File lokal belum di-commit**: `audit-report.html` (laporan audit sebelumnya, sengaja tidak di-commit).
- **Catatan `npm run build`**: Di lingkungan sandbox Windows sebelumnya, `npm run build` gagal karena error Turbopack `connect EACCES 127.0.0.1` / `os error 5` (bukan error kode).

---

## 3. Daftar Temuan Audit yang BELUM Di-fix (Beserta Arahan Perbaikan)

### A. Arsitektur & Bug yang Masih Terbuka

1. **`src/app/api/ai/generate/route.ts` belum disambungkan ke `manuscript-engine.ts`**:
   - _Masalah_: Module koordinator `src/lib/academic/manuscript-engine.ts` sudah dibuat & dites (`tests/manuscript-engine.test.ts`), tetapi `generate/route.ts` belum memanggilnya. Akibatnya, suntikan ganda **Research Blueprint** (`ai.blueprintBlock` + `recipeBlock`) masih terjadi di `generate/route.ts:577-580`.
   - _Arahan_: Ganti blok `auto_write` (dan `revise_selection` / `revise_instruction`) di `generate/route.ts` agar memanggil `runManuscriptGeneration(...)`.
2. **Ketidaksinkronan tabel `browsing_provider_id` & `campus_city`**:
   - _Masalah_: `PengaturanClient.tsx` menyimpan `browsing_provider_id` dan `campus_city` ke `user_account_settings.layout_preferences` via `/api/account/settings`, sedangkan `getBrowsingProviderId` di `src/lib/ai-client.ts:209` membacanya dari tabel `user_profiles`.
   - _Arahan_: Samakan sumber tabelnya (cek `/api/account/settings/route.ts` pakai tabel apa, lalu samakan di `getBrowsingProviderId`).
3. **Timeout client (120s) vs server (180s/kandidat) & penulisan DB yatim**:
   - _Masalah_: Jika client membatalkan (`Batalkan Proses AI`) atau timeout 120s, `src/app/api/ai/generate/route.ts` tetap lanjut berjalan dan menyimpan hasil search ke `project_references` tanpa mengecek `request.signal.aborted`.
   - _Arahan_: Teruskan `request.signal` ke `runAiGeneration` atau cek `if (request.signal.aborted) return` sebelum menulis ke `project_references`.
4. **Update/urutkan provider di `PengaturanClient.tsx` tanpa rollback**:
   - _Masalah_: `moveProvider` (baris ~314) dan `updateProvider` (baris ~257) mengubah state lokal duluan tanpa rollback jika API gagal.
   - _Arahan_: Simpan snapshot state sebelumnya dan kembalikan jika `!res.ok` atau `catch`.
5. **Duplikasi korpus referensi (Kandidat 2 Arsitektur)**:
   - _Masalah_: Deduplikasi DOI/judul & fallback insert `project_references` terduplikasi di `generate/route.ts`, `references/search/route.ts`, dan `references/route.ts`.
   - _Arahan_: Satukan ke satu module di `src/lib/academic/reference-retriever.ts` / `source-search.ts`.
6. **Sinkronisasi kunci sub-bab di `useAiGeneration.ts` & `StudioClient.tsx` (Kandidat 3 Arsitektur)**:
   - _Masalah_: Saat `useAiGeneration.ts` memecah sub-bab otomatis (`renumberChapterSubchapters`), tidak memanggil `renameChapterContentKeys`. Selain itu, `handleWriteChapter` membaca `activeSubchapter?.id` dari closure awal.

### B. Dead Code yang Belum Dibersihkan

1. **`StudioClient.tsx` (~130+ baris sisa pra-TipTap)**:
   - Masih ada state & handler lama yang tidak terpakai: `rangeRef`, `toolbarFont`/`setToolbarFont`, `toolbarSize`/`setToolbarSize`, `canEditorUndo`/`canEditorRedo`, `handleEditorInputHistory`, `handleEditorUndo`, `handleEditorRedo`, `exec`, `applyFontSize`, `insertMarker`, `LIST_MARKERS`, `FONT_BODY_OPTIONS`, `FONT_SIZE_OPTIONS`, `referenceSearching`, `setAiNotice`, `setAiSnapshot`.
   - Juga ada fitur `excel-import` tanpa tombol pemicu di UI (`parseCsvRows`, `escapeHtml`, `rowsToTableHtml`, `handleExcelImport`, `<input id="excel-import">`).
2. **`ProyekBaruClient.tsx` & `route.ts` unused symbols**:
   - `ProyekBaruClient.tsx`: `SubChapter`, `toRomanNumeral`, `buildChapterTemplates`, `manualLogo`, `setLogoResults`, `setLogoLoading`.
   - `api/ai/generate/route.ts`: `getBrowsingProviderId`, `formatBlueprintContract`, `refSettingsBlock`.
   - `api/brainstorming/route.ts`: `loadPreferenceInstruction`.

### C. Aksesibilitas (a11y) & UX yang Belum Diperbaiki

1. **Label `<Select>` di `BrainstormingClient.tsx` & input `Cari & Ganti` di `WordEditor.tsx`**:
   - `<label htmlFor="bahasa" | "jenis-karya" | "metode">` belum terhubung ke `<Select>` karena prop `id` belum diteruskan.
   - Input `Arahan gabungan` (`BrainstormingClient.tsx`) dan dua input `Cari & Ganti` (`WordEditor.tsx`) belum punya `<label>`/`aria-label`.
2. **Aksesibilitas Toolbar & Daftar Sub-bab di `WordEditor.tsx`**:
   - `<section onClick>` di `WordEditor.tsx:1955` belum bisa diakses keyboard.
   - Tombol format toolbar (`Bold`, `Italic`, dll.) belum punya `aria-pressed`, dan tombol `-`/`+` ukuran gambar belum punya `aria-label`.
3. **Layout & UX UI yang sempat ditemukan di Browser QA**:
   - Layout desktop `1440x900` di `/dashboard/pedoman`, `/dashboard/brainstorming`, `/dashboard/proyek-baru` menyempit di kiri (~892px), membuat kolom kanan Brainstorming (`Pilihan Judul`) turun ke bawah form.
   - Indikator status terisi/kosong per sub-bab di panel kiri `Daftar isi` Studio belum ada.
   - Input `Tahun min` di Studio memanggil `saveProject` di setiap ketikan angka (`onChange`) — sebaiknya `onBlur` atau debounce.

---

## 4. Arahan Verifikasi untuk Agen Penerus

Setiap selesai mengubah kode, wajib jalankan:

```powershell
npx tsc --noEmit; if ($LASTEXITCODE -eq 0) { npm run lint }; if ($LASTEXITCODE -eq 0) { npm test }
```

Pastikan 0 error pada `tsc` & `lint`, serta seluruh 100+ tes di `npm test` lulus sebelum commit & push.
