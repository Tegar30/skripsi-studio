# Skripsi Studio

Domain penulisan skripsi berbasis AI yang menjaga konsistensi akademik lintas bab dari tahap ideasi hingga penyusunan naskah final.

## Language

**Research Blueprint**:
Dokumen terstruktur dan adaptif per metode penelitian yang menjadi _Source of Truth_ proyek (mencakup inti universal, field khusus metode, dan ringkasan temuan opsional) untuk menjaga konsistensi lintas bab.
_Avoid_: Outline, catatan awal, ringkasan bab

**Paket Ide Brainstorming**:
Kumpulan konteks lengkap yang dihasilkan dari sesi brainstorming (judul, deskripsi, topik, bidang, lokasi, metode, dan referensi awal) untuk diteruskan ke pembuatan proyek baru.
_Avoid_: Draft judul, hasil saran, query params

**Sinkronisasi Blueprint**:
Proses mengekstrak usulan pembaruan **Research Blueprint** dari teks bab yang telah ditulis, yang hanya diterapkan setelah disetujui oleh pengguna.
_Avoid_: Auto-update, overwrite otomatis

**Mesin Penulisan Naskah**:
Module koordinator tunggal yang menyatukan resolusi aturan akademik, **Research Blueprint** (_read-only_), **blok konteks AI** (blueprintBlock, methodLabel, preferenceBlock, rulesBlock, contextBlock, refBlock), resep bagian, eksekusi AI melalui seam runner, dan validasi output untuk penulisan maupun revisi naskah.
_Avoid_: AI service, prompt helper, generate handler

**Blok Konteks AI**:
Hasil perakitan `buildAiContext()` — enam blok teks mandiri (kontrak blueprint, label metode, preferensi tata letak/gaya, aturan aktif, konteks bab sebelumnya, referensi terverifikasi) yang disusun tanpa I/O. Tiap fitur AI mengambil blok yang dibutuhkannya.
_Avoid_: Rak bekal, context pack, AI context assembly

**Chapter Tree**:
Modul pure zero-I/O untuk operasi struktur bab: renumbering hierarki (1.1, 1.1.1, 1.1.1.1), merging konten, ekstraksi konteks bab sebelumnya, sorting depth-first, parsing markdown sections, dan splitting generated subsections. 12 fungsi deterministik testable tanpa DOM/localStorage mocks.
_Avoid_: Chapter utils, tree helper, chapter service

**Project Store**:
Client persistence adapter untuk localStorage + Supabase sync. Wraps browser storage APIs, re-exports pure **Chapter Tree** functions untuk backward compatibility. Handles content key renaming saat renumbering.
_Avoid_: Storage service, project manager

**AI Provider Planner**:
Pure planner module yang menentukan urutan kandidat provider AI (Gemini, OpenAI-compatible) berdasarkan: browsing provider ID, useGoogleSearch flag, dan priority user settings. Zero I/O, fully deterministic, testable via seam. Dipakai oleh AI Client sebelum retry loop transport.
_Avoid_: Provider selector, fallback manager, AI router

**Full Doc Synchronizer**:
Pure module untuk build/update FullScrollSection array dari chapters + content map. Async adapter untuk initial sync dengan I/O. Separates chapter structure traversal dari persistence.
_Avoid_: Doc builder, section manager

**CSV Table Parser**:
Pure RFC 4180-ish CSV parser + HTML table generator. Zero I/O, reusable untuk import/export workflows. Handles quoted cells, multi-delimiter support (`,` `/` `;`).
_Avoid_: Table builder, CSV service

**Context Search**:
Modul koordinator pencarian konteks multi-kategori (`src/lib/search/context-search.ts`) yang menyatukan perencanaan query, cache hit/miss, eksekusi provider dengan deadline bersama, dan deduplikasi `NormalizedSource` di balik seam `planSearch`, `cache`, dan `providers`, serta adapter persistensi `project_references` (`src/lib/search/reference-store.ts`).
_Avoid_: Search service, context helper

**Reference Extractor**:
Modul in-process (`src/lib/reference-extractor.ts`) untuk validasi magic bytes PDF/DOCX, ekstraksi teks, deteksi PDF scan, dan heuristik metadata referensi dari `Buffer` tanpa ketergantungan HTTP/`NextResponse`.
_Avoid_: Upload parser, extract helper

**Brainstorm Engine**:
Modul koordinator (`src/lib/academic/brainstorm-engine.ts`) untuk menghasilkan dan menggabungkan **Paket Ide Brainstorming** dengan sumber ilmiah nyata di balik seam `searchSources` dan `runAi`, terpisah dari adapter HTTP.
_Avoid_: Brainstorm service, title helper
