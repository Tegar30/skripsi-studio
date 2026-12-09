# Auto-Write: Struktur Terkunci, Hierarki H3/H4, dan Tabel Landscape

Tanggal: 2026-12-09
Status: draf untuk persetujuan

## Intent (kenapa)

Penulisan otomatis (`Tulis Otomatis` / `Tulis Satu Bab`) saat ini:

1. Membiarkan bagian terkunci tetap bisa memicu pembuatan sub-subab baru, dan aturan kunci vs isi belum eksplisit.
2. Meratakan heading AI (`###`/`####`) menjadi daftar datar, sehingga anak sub-subab selalu jadi level 3 — hierarki H3/H4 hilang.
3. Tidak punya konsep orientasi kertas; tabel lebar selalu dipaksa muat di halaman portrait sehingga kesempit/meluber.

Tujuan: penulisan otomatis menghormati kunci, mempertahankan hierarki heading 3/4, dan tabel lebar otomatis ditaruh di halaman **landscape** tersendiri (section break DOCX) yang diputuskan oleh AI.

## Goals

- **Kunci = beku struktur, bukan isi turunan.**
  - Sub-bab terkunci: **tidak** boleh menambah sub-subab baru; konten miliknya sendiri **tidak** ditimpa AI.
  - Anak/cucu dari sub-bab terkunci yang **tidak** terkunci tetap ditulis isinya.
  - Sub-bab **tidak** terkunci: boleh otomatis menambah sub-subab (level 3/4) beserta isinya dari output AI — **rekursif** sampai level 4.
  - Kunci level bab (`chapter.is_locked`) tetap seperti sekarang: seluruh bab terlindungi.
  - Tombol `Tulis Otomatis` **diaktifkan pada sub-bab terkunci**: menjalankan penulisan hanya untuk turunan yang tidak terkunci (konten node terkunci tak disentuh, tanpa anak baru).
- **Hierarki H3/H4.** Heading AI dipertahankan sebagai sub-bab bersarang: `###` → level 3, `####` → level 4 (anak dari level 3). Induk hanya menulis **satu paragraf pengantar singkat (2–4 kalimat)**; detail ada di turunannya. Berlaku di **kedua** alur: `Tulis Otomatis` dan `Tulis Satu Bab` (lewat helper bersama).
- **Landscape otomatis.** AI menandai tabel lebar; tabel + caption diekspor pada **halaman landscape tersendiri** lewat section break, lalu dokumen kembali portrait.

## Non-goals

- Tidak membuat halaman landscape WYSIWYG yang benar-benar diputar di editor. Editor hanya menampilkan tabel landscape dalam blok lebar yang bisa di-scroll horizontal + badge "Landscape". Export DOCX adalah sumber kebenaran.
- Tidak ada toggle manual per-tabel di UI (cukup keputusan AI + safety net). Bisa ditambah nanti.
- Tidak mengubah semantik kunci level bab.

## Anti-goals (gagal walau teknis jalan)

- Tabel lebar yang lolos AI (tak ditandai) menjadi kesempit di portrait.
- Sub-bab terkunci kehilangan kontennya atau mendapat anak baru.
- Heading `####` jadi level 3 (hierarki rata).
- Konten lama tanpa marker jadi rusak saat parse ulang.

## Constraints

- Backward-compatible: konten tersimpan lama (tanpa `[LANDSCAPE]`) tetap terbaca; `###`/`####` sudah didukung parser.
- Logika murni (split heading + depth, parsing marker landscape, segmentasi export) harus bisa diuji unit tanpa browser.
- 143 test yang ada harus tetap hijau; tambah test baru.

## Pendekatan yang dipertimbangkan

**Hierarki H3/H4**

- **A (dipilih):** `splitGeneratedSubsections` mengembalikan `{ title, body, depth }` (depth relatif dari heading terdangkal), `handleAutoWrite` merangkai `parent_id` + `level` eksplisit. Minim kode, memakai `mergeChapterContent`/`exportDocx` yang sudah merender per `subchapterLevel`.
- B: parser pohon rekursif penuh. Lebih banyak kode, hasil sama → ditolak.

**Landscape**

- **L1 (dipilih):** marker teks `[LANDSCAPE]` (konsisten dengan `[PAGEBREAK]`, `[AL:...]`, `[IMG:...]`) + segmentasi section DOCX.
- L2: ukur lebar render di browser → tak bisa saat export server-side → ditolak.
- L3: selalu perkecil tabel agar muat portrait → bertentangan dengan permintaan → ditolak.

**Kunci**

- **C (dipilih):** satu helper murni (mis. `canSpawnChildren(sub)` / `isStructureLocked`) dipakai `handleAutoWrite` + `handleWriteChapter`, bukan cek inline tersebar.

## Keputusan (yang sudah disepakati)

- Landscape = **halaman tersendiri via section break** (bukan tabel diputar inline).
- **AI yang menentukan** sebuah tabel landscape (lewat marker `[LANDSCAPE]`).
- **Safety net (keputusan builder):** tabel dengan jumlah kolom header > 8 tetap diperlakukan landscape walau AI lupa menandai. Satu kondisi murah; mudah dibuang bila tidak diinginkan.
- Induk = paragraf pengantar singkat; turunan = detail (sudah jadi perilaku sekarang untuk anak yang sudah ada; diperluas ke anak baru H3/H4).
- **Marker `[LANDSCAPE]` diletakkan sebelum baris caption `Tabel X`**, agar caption + tabel + baris "Sumber:" ikut ke halaman landscape. Parser toleran bila marker langsung di atas tabel (cari caption ke belakang).
- **Level mapping apa pun target:** `clamp(targetLevel + depth, 4)`.
- **Flag landscape tahan edit:** perluas node Table Tiptap dengan atribut `data-landscape` + node view/badge, agar marker bertahan setelah edit dan tetap terbaca saat export.
- **`Tulis Satu Bab` ikut menyusun H3/H4** lewat helper bersama (sama seperti `Tulis Otomatis`), bukan sekadar menempel teks heading.
- **Pembuatan anak rekursif** sampai level 4 untuk subtree yang tidak terkunci.
- **Tombol `Tulis Otomatis` aktif pada sub-bab terkunci**: menulis hanya turunan tidak-terkunci; konten node terkunci tak disentuh; tanpa anak baru.

## Rancangan

### 1. Kunci (`useAiGeneration.ts`, `chapter-tree.ts`)

- Tambah helper murni di `chapter-tree.ts`:
  - `hasLockedAncestor(subchapters, subId)` dan/atau `canSpawnChildren(sub)` (true bila sub & tak terkunci).
- `handleAutoWrite`:
  - Bila target **terkunci**: jangan tulis konten target, **jangan** buat anak baru; lanjut loop turunan yang tidak terkunci (tulis isinya). (Tombol diaktifkan — lihat UI.)
  - Bila target **tidak terkunci** dan tanpa turunan: split output → buat anak level 3/4 (lihat bagian 2) + tulis isinya.
  - Bila target **tidak terkunci** dan punya turunan: tulis pengantar singkat ke target, loop turunan; turunan terkunci dilewati isinya, tak menambah anak; turunan tidak-terkunci boleh membuat anaknya sendiri (rekursif, klamp level 4).
  - Cabang pembuatan anak **wajib** dicek kunci target (dan leluhur) sebelum `renumberChapterSubchapters`.
- `handleWriteChapter`: jika bab tidak terkunci, gunakan **helper bersama** yang sama dengan `handleAutoWrite` untuk menyusun H3/H4 (bukan sekadar menempel teks). Sub terkunci dilewati isinya; tak ada struktur di bawah node terkunci.
- **UI (`StudioClient.tsx`):** tombol `Tulis Otomatis` tidak lagi `disabled` saat `sectionLocked`; hook yang memutuskan apa yang ditulis/dilewati sesuai aturan kunci.

### 2. Hierarki H3/H4 (`chapter-tree.ts`, `useAiGeneration.ts`, `mergeChapterContent`)

- `splitGeneratedSubsections(text)` → `{ intro, subsections: Array<{ title, body, depth }> }`.
  - `depth` dihitung relatif terhadap heading terdangkal pada output (mis. output berisi `###` dan `####` → depth 1 & 2). Level baru = `clamp(targetLevel + depth, 4)` sehingga benar untuk target level 2/3/4.
  - Tetap `null` bila sub-bab valid < 2 (perilaku sekarang).
- `handleAutoWrite` / `handleWriteChapter` membangun rantai: anak level-(target+1) menempel ke target; anak lebih dalam menempel ke leluhur terdekat dengan level lebih rendah (stack berdasarkan depth). Set `level` eksplisit + `parent_id` + `order`.
- `renumberChapterSubchapters` menghasilkan id `1.1.1` / `1.1.1.1`.
- `mergeChapterContent` (sudah ada) mengeluarkan `###`/`####` sesuai `subchapterLevel`; `exportDocx` memetakan `###`→HEADING_3, `####`→HEADING_4 (sudah ada).
- Test: output dengan campuran `##`/`###`/`####` menghasilkan pohon level benar; `####` tanpa `###` diperlakukan sebagai anak-equal atau level 3? → **keputusan builder**: `####` pertama tanpa induk level-3 dipetakan ke level 3 (tak ada induk), sisanya level 4.

### 3. Tabel Landscape (`rich-text.ts`, `exportDocx.ts`, prompt AI, editor)

- **Marker:** baris `[LANDSCAPE]` di atas baris caption `Tabel X` (jika ada; toleran bila langsung di atas tabel).
- **Prompt AI** (di `manuscript-engine`/`section-prompts`/`preference-prompt`): instruksi — "Jika sebuah tabel punya banyak kolom atau sangat lebar sehingga tidak nyaman di halaman portrait, tulis baris `[LANDSCAPE]` tepat di atas caption tabel itu (atau di atas tabel bila tanpa caption)."
- **`rich-text.ts`:**
  - `academicTextToHtml`: saat menemui `[LANDSCAPE]` diikuti blok tabel, render `<table data-landscape="true">`.
  - `domToAcademicText`: bila tabel ber-`data-landscape`, keluarkan baris `[LANDSCAPE]` sebelum baris tabel markdown (round-trip).
- **`exportDocx.ts` (segment-aware):**
  - `buildChapterParagraphs` dipecah menjadi segmen: deret paragraf portrait dan segmen landscape (tabel + caption).
  - Tiap segmen landscape menjadi `ISectionOptions` dengan `properties.page.size` ditukar (lebar>tinggi) dan margin kiri/kanan disesuaikan; `type: NEXT_PAGE`. Segmen portrait sebelum/sesudah kembali portrait. Header/footer + nomor halaman berlanjut.
  - Safety net: tabel dengan kolom header > 8 diperlakukan landscape meski tanpa marker.
- **Editor (`WordEditor.tsx` + `word-editor-extensions.tsx`):** perluas node Table Tiptap dengan atribut `data-landscape` + node view/badge; render tabel landscape dalam kontainer `overflow-x-auto` lebar penuh + badge kecil "Landscape". Flag harus bertahan setelah edit agar round-trip ke export benar.
- Test: parse marker → flag; semantik round-trip (html→text) mempertahankan marker; segmentasi menghasilkan section landscape di posisi tabel.

## File yang disentuh

- `src/lib/chapter-tree.ts` — split heading + depth, helper kunci
- `src/lib/rich-text.ts` — parse/render marker `[LANDSCAPE]`
- `src/lib/exportDocx.ts` — section landscape + segmentasi
- `src/lib/academic/manuscript-engine.ts` / `section-prompts.ts` / `preference-prompt.ts` — instruksi marker
- `src/app/(studio)/dashboard/studio/[projectId]/hooks/useAiGeneration.ts` — guard kunci + penyusunan H3/H4 rekursif (helper struktur bersama)
- `src/components/studio/WordEditor.tsx` + `word-editor-extensions.tsx` — atribut/node view tabel landscape
- `src/app/(studio)/dashboard/studio/[projectId]/StudioClient.tsx` — aktifkan tombol pada sub terkunci
- `tests/chapter-tree.test.ts`, `tests/rich-text.test.ts`, `tests/export-docx.test.ts`, + test kunci/struktur baru

## Dibiarkan ke builder

- Gaya badge "Landscape" di editor.
- Kata-kata pasti instruksi prompt AI.
- Detail tukar margin saat orientasi landscape.
- Apakah `####` tanpa induk level-3 dipetakan ke level 3 (lihat catatan bagian 2).
- Helper bersama persisnya (nama/signature) untuk menyusun pohon sub-bab dari output split.
