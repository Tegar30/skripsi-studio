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

**Chapter Structure Module**:
Modul zero-I/O untuk tree renumbering, merging, context extraction, dan parsing markdown chapter sections. Pure functions testable tanpa DOM/localStorage mocks.
_Avoid_: Chapter utils, tree helper

**Project Store**:
Client persistence adapter untuk localStorage + Supabase sync. Wraps browser storage APIs, re-exports pure **Chapter Structure Module** functions untuk backward compatibility.
_Avoid_: Storage service, project manager
