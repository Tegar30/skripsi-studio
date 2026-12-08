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
Module koordinator tunggal yang menyatukan resolusi aturan akademik, **Research Blueprint** (_read-only_), resep bagian, eksekusi AI melalui seam runner, dan validasi output untuk penulisan maupun revisi naskah.
_Avoid_: AI service, prompt helper, generate handler
