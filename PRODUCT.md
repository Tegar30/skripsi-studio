# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Users

Mahasiswa S1 yang menyusun skripsi dan membutuhkan ruang kerja terarah untuk menulis dalam waktu lama, di desktop maupun ponsel.

## Product Purpose

Skripsi Studio membantu mahasiswa menyusun skripsi dari pemilihan judul, pedoman kampus, dan struktur bab hingga penulisan serta ekspor DOCX. Keberhasilan berarti pengguna dapat melanjutkan penulisan tanpa kehilangan konteks atau data.

## Positioning

Satu ruang kerja akademik yang menghubungkan pedoman kampus, susunan sub-bab, sumber awal, dan penulisan per sub-bab. Tidak memosisikan diri sebagai pengganti penilaian pembimbing atau jaminan kelulusan.

## Operating Context

Pengguna memulai dari daftar proyek atau brainstorming judul, mengisi identitas dan pengaturan penelitian, lalu menulis per sub-bab. Navigasi bab, status simpan, hasil AI, serta daftar referensi harus tetap tersedia tanpa menutup area tulis utama secara permanen.

## Capabilities and Constraints

- Next.js App Router, React, Tailwind CSS.
- Autentikasi dan penyimpanan proyek melalui Supabase dengan penyimpanan lokal sebagai bagian alur aplikasi.
- Rute API untuk brainstorming, generasi AI Gemini, dan ekstraksi referensi.
- Ekspor dokumen DOCX.
- Pop-up untuk daftar panjang, pengaturan, sub-bab, dan pratinjau sampul harus tetap berfungsi.
- Semua teks antarmuka menggunakan Bahasa Indonesia yang ringkas dan natural.
- Redesign tidak mengubah alur data, endpoint, atau fungsi penyimpanan.

## Brand Commitments

Nama produk: Skripsi Studio. Antarmuka harus modern, minimalis, tenang dan netral, nyaman untuk membaca serta menulis lama, dan tidak menyerupai template AI generik.

## Evidence on Hand

Implementasi produk dan istilah akademik tersedia di `src/app`, `src/components`, dan `src/lib`. Tidak ada testimoni, angka pengguna, atau klaim komersial yang dapat digunakan sebagai bukti.

## Product Principles

- Bidang tulis dan konteks bab lebih utama daripada dekorasi.
- Tindakan yang jelas; progresivitas untuk pengaturan rinci.
- Data dan hasil kerja pengguna tidak boleh dikorbankan demiubahan tampilan.
- Konsistensi dan keterbacaan di semua ukuran layar.
