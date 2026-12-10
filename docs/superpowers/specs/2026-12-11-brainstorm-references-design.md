# Perbaikan brainstorming & pembagian peran AI — desain

Tanggal: 2026-12-11. Status: disetujui pengguna (dengan dua item diskip).

## Masalah

1. Di Brainstorming, setiap judul tampil tanpa sumber (sumber 0).
2. Jumlah judul hasil generasi 10; diminta 5.
3. Penulisan/generasi memakai Gemini lebih dulu, padahal Gemini dibutuhkan
   hanya untuk search grounding.

## Keputusan

- **5 judul**: `count` 5 untuk aksi generate (bukan 10). Aksi combine tetap
  mengikuti `validation.count` (1/3/5).
- **Referensi wajib nyata**: sumber berasal dari OpenAlex + Crossref. Jika
  tidak ada sumber untuk topik, Brainstorming mengembalikan error jelas dan
  tidak memanggil AI (tidak ada judul tanpa referensi). Bila model tidak
  menyebut `sourceIds` yang cocok, tiap judul diberi sumber teratas dari pool
  relevansi, jadi minimal 1 sumber nyata per judul.
- **Peran AI**: provider non-Gemini diprioritaskan untuk generasi. Gemini
  hanya diprioritaskan bila `useGoogleSearch`. Fallback tetap: jika hanya
  Gemini tersedia, Gemini boleh menulis agar fitur tidak mati.
- **Tanpa biaya baru**: OpenAlex API key opsional dari `OPENALEX_API_KEY`
  (gratis) hanya untuk anggaran request lebih besar. Tidak ada API berbayar.
- **Skip**: indikator provider/model di UI, orkestrasi dua model.

## Non-goal

- Menambah layanan search berbayar.
- Mengubah skema DB.

## Verifikasi

Test unit untuk planner, pemilihan sumber brainstorming (pure), dan batas 5
judul. `npm test`, `npm run typecheck`, `npm run build` wajib hijau.
