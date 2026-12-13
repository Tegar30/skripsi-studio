# Studi Perbandingan: Full Paper Machinist (FPM) vs. Arsitektur Skripsi Studio

> **Tanggal:** 2026-12-12  
> **Sumber Primer FPM:** [github.com/AmaralMA42/FPM](https://github.com/AmaralMA42/FPM) (M. A. Amaral, _Full Paper Machinist_)  
> **Referensi Kode Skripsi Studio:** `src/lib/ai-context.ts`, `src/lib/research-blueprint-prompt.ts`, `src/lib/academic/manuscript-engine.ts`, `GLOSSARY.md`

---

## 1. Ringkasan Full Paper Machinist (FPM)

**Full Paper Machinist (FPM)** adalah kerangka metodologis _open-source_ yang dikembangkan oleh M. A. Amaral (`@AmaralMA42`) untuk penulisan ilmiah dan riset berbantuan AI yang tetap dikendalikan peneliti (_researcher-directed_)[^1][^2]. Berbeda dari paket perangkat lunak yang harus diinstal, FPM berbentuk templat dokumen Markdown hidup (_living Markdown files_) yang menjaga koherensi lintas sesi maupun lintas agen AI.

### Arsitektur & 5 Pilar Inti FPM

Alih-alih membiarkan AI membaca ratusan PDF mentah atau menulis per bagian naskah secara terpisah, FPM memusatkan seluruh riset pada **klaim ilmiah** melalui lima komponen terstruktur[^1]:

1. **Claims (Klaim):** Daftar eksplisit tentang apa yang benar-benar dapat disimpulkan secara ketat dari hasil riset.
2. **Evidence (Bukti):** Pemetaan langsung setiap klaim ke bukti pendukungnya (gambar/grafik, dataset, skrip kode analisis, atau referensi kunci).
3. **Limitations (Batasan):** Batas tegas mengenai apa yang _tidak boleh_ diklaim dari hasil riset (mencegah _overclaiming_ di bagian Pembahasan dan Simpulan).
4. **Narrative (Narasi):** Benang merah logis yang merangkai klaim-klaim individual menjadi cerita ilmiah utuh di seluruh naskah (terutama Pendahuluan dan Pembahasan).
5. **Project State (Status Proyek):** Pelacakan status pekerjaan—apa yang sudah selesai, sudah ditinjau, sudah disetujui, dan apa yang masih kurang.

### Alur Kerja FPM

FPM memisahkan inisialisasi dan pemulihan sesi melalui dua berkas pemula (_starter files_) di repositori[^1]:

- **`starter/START.en.md` (Inisialisasi):** Disalin mentah (_Raw_) ke sesi AI baru bersama tujuan riset, data, dan bibliografi untuk merancang struktur kerja dan memetakan klaim awal.
- **`starter/BOOT.en.md` (Pemulihan Sesi):** Dimuat setiap kali membuka sesi baru agar agen AI langsung memulihkan _Project State_, struktur berkas, dan aturan main tanpa kehilangan kesinambungan.

Setelah diinisialisasi, peneliti mendelegasikan tugas spesifik ke peran agen berbeda (sintesis literatur, integrasi gambar, validasi matematis, penulisan LaTeX) dengan berpegang pada dokumen hidup yang sama[^1].

---

## 2. Perbandingan Langsung dengan Arsitektur Skripsi Studio

Skripsi Studio sudah memiliki arsitektur penulisan akademik yang matang dan terstruktur, berpusat pada **Research Blueprint**, **Blok Konteks AI** (`buildAiContext`), dan **Mesin Penulisan Naskah** (`runManuscriptGeneration`).

| Dimensi                                  | Full Paper Machinist (FPM)                                                          | Skripsi Studio Saat Ini                                                                                                                                                                                                                                                           | Analisis Celah & Keunggulan                                                                                                                                                                                                      |
| :--------------------------------------- | :---------------------------------------------------------------------------------- | :-------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | :------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Sumber Kebenaran (_Source of Truth_)** | 5 dokumen Markdown hidup: _Claims, Evidence, Limitations, Narrative, Project State_ | **Research Blueprint** (`research-blueprint-prompt.ts`): topik, latar belakang, rumusan masalah, tujuan, objek/lokasi, metode, sumber data, teknik analisis, kerangka teori, field adaptif metode (variabel/hipotesis, fokus/informan, produk/model R&D), serta `ringkasanTemuan` | Skripsi Studio jauh lebih sesuai untuk struktur skripsi S1 Indonesia (Bab I–V) dan adaptif per metode. Namun, belum memiliki field eksplisit untuk **batasan klaim (_Limitations_)** dan pemetaan **klaim → bukti**.             |
| **Perakitan Konteks AI**                 | Manual copy-paste `START.en.md` / `BOOT.en.md` ke prompt sesi chat                  | **Blok Konteks AI** (`ai-context.ts`): fungsi murni tanpa I/O `buildAiContext()` yang merakit 6 blok mandiri (`blueprintBlock`, `methodLabel`, `preferenceBlock`, `rulesBlock`, `contextBlock`, `refBlock`)                                                                       | Arsitektur Skripsi Studio jauh lebih bersih, deterministik, dan otomatis—pengguna tidak perlu mengelola berkas Markdown mentah secara manual.                                                                                    |
| **Orkestrasi & Validasi Penulisan**      | Multi-agen manual yang diarahkan peneliti lewat prompt                              | **Mesin Penulisan Naskah** (`manuscript-engine.ts`): menyatukan `resolveRules`, `getChapterRules`, `buildAiContext`, `section-prompts`, `section-recipes`, `retrieveReferences`, lalu menjalankan `validateOutput` & `sanitizeParagraphOutput`                                    | Skripsi Studio sudah memiliki _guardrail_ terprogram (mis. aturan per bab di `chapterRule()`, larangan mengarang angka saat `hasData === false`, dan validasi sitasi/tahun referensi).                                           |
| **Kontinuitas Antarbab / Antarsesi**     | `BOOT.en.md` + dokumen _Project State_ + _Narrative_                                | `extractPreviousChapterContext()` (potongan teks bab sebelumnya maks. 3000 karakter) + **Research Blueprint** + **Sinkronisasi Blueprint**                                                                                                                                        | `previousContext` berbasis potongan teks mentah berisiko kehilangan benang merah argumen saat naskah makin panjang, dan belum ada pelacakan status review/persetujuan per bagian secara eksplisit di dalam konteks AI.           |
| **Pencegahan _Overclaiming_**            | Eksplisit lewat dokumen _Limitations_ + pemetaan _Claims ↔ Evidence_                | Implisit lewat aturan Bab IV/V di `chapterRule()` ("jangan mengarang temuan di luar data pengguna atau ringkasan temuan")                                                                                                                                                         | Aturan saat ini mencegah fabrikasi data, tetapi belum secara eksplisit mengunci **apa yang tidak boleh disimpulkan** (mis. korelasi tidak boleh diklaim sebagai kausalitas, atau temuan studi kasus tidak boleh digeneralisasi). |

---

## 3. Rekomendasi untuk `/grill-with-docs`

### Ide Konkret yang Layak Dibawa ke `/grill-with-docs`

1. **Tambahkan `batasanKlaim` (_Limitations / Guardrails_) pada Research Blueprint**
   - **Konsep:** Menambahkan daftar opsional `batasanKlaim` (atau `batasanPenelitian`) ke skema **Research Blueprint** dan `formatBlueprintContract()`.
   - **Dampak:** Di Bab IV (Pembahasan) dan Bab V (Penutup), AI tidak hanya dilarang mengarang angka, tetapi juga dilarang melampaui batas metodologis (mis. menyimpulkan kausalitas dari desain korelasional, atau menggeneralisasi studi kasus tunggal).
2. **Pemetaan Ringkas `Temuan ↔ Bukti` di `ringkasanTemuan`**
   - **Konsep:** Memperkaya `ringkasanTemuan` yang saat ini berupa `string[]` polos agar bisa menautkan temuan/klaim dengan sumber buktinya (mis. referensi tertentu, tabel/hasil olah data, atau kutipan informan).
   - **Dampak:** Saat **Mesin Penulisan Naskah** menulis Bab IV dan V, AI tahu persis bukti mana yang menopang tiap jawaban rumusan masalah, sehingga konsistensi antara data dan pembahasan lebih terjamin.
3. **Benang Merah Narasi (_Narrative Thread_) sebagai Pengganti/Pendamping `previousContext` Mentah**
   - **Konsep:** Saat ini `manuscript-engine.ts` memotong `extractPreviousChapterContext` di batas 3000 karakter. Kita bisa menggali ide ringkasan narasi terstruktur per bab (1–2 kalimat argumen inti per bab yang sudah disetujui lewat **Sinkronisasi Blueprint**) untuk masuk ke `contextBlock`.
   - **Dampak:** Konsistensi argumen lintas Bab I → II → III → IV → V tetap terjaga tanpa menghabiskan kuota token dengan potongan teks mentah.
4. **Status Kematangan Bagian (_Section State_) yang Ringan**
   - **Konsep:** Mengadaptasi ide _Project State_ FPM secara ringan (mis. status `draf` / `revisi` / `disetujui` per subbab) yang hanya memberi tahu pengguna dan **Mesin Penulisan Naskah** bagian mana yang sudah "terkunci" sebagai acuan.
   - **Dampak:** Membantu mahasiswa melacak progres bimbingan dosen dan mencegah AI merevisi atau menimpa argumen dari bagian yang sudah di-ACC.

### Bagian FPM yang Sebaiknya TIDAK Diadopsi

- **Alur Berkas Markdown Mentah (`START.en.md` / `BOOT.en.md`):** Tidak cocok untuk target pengguna Skripsi Studio (mahasiswa Indonesia lintas jurusan) yang membutuhkan antarmuka terpandu, bukan manajemen berkas Markdown dan copy-paste prompt manual. Kebutuhan ini sudah jauh lebih baik ditangani oleh **Blok Konteks AI** (`buildAiContext`).
- **Organisasi Naskah Murni Berbasis Klaim (_Claim-First_ Tanpa Struktur Bab):** Jurnal fisika/komputasi (konteks asal FPM) fleksibel secara struktur, sedangkan skripsi di Indonesia terikat ketat oleh pedoman kampus (Bab I–V beserta subbab baku). Skripsi Studio sudah tepat mempertahankan struktur bab + **Research Blueprint** sebagai tulang punggung.
- **Orkestrasi Multi-Agen Manual oleh Pengguna:** Meminta mahasiswa membagi tugas ke agen berbeda (agen literatur, agen matematika, agen LaTeX) hanya menambah beban kognitif. Di Skripsi Studio, spesialisasi peran sudah dienkapsulasi di balik layar oleh **Mesin Penulisan Naskah**, `section-recipes`, dan `output-validator`.

---

## Referensi

[^1]: Amaral, M. A. (`AmaralMA42`). _Full Paper Machinist (FPM) — Open-source methodological framework for researcher-directed AI-assisted scientific writing_. GitHub Repository: [https://github.com/AmaralMA42/FPM](https://github.com/AmaralMA42/FPM) (termasuk konsep Claims, Evidence, Limitations, Narrative, Project State, serta berkas `starter/START.en.md` dan `starter/BOOT.en.md`).

[^2]: Amaral, M. A. Penggunaan metodologi _Full Paper Machinist (FPM)_ dalam pracetak arXiv bidang sistem kompleks & dinamika jaringan (_Quarantine Games on Networks: Beyond Epidemic Establishment_, arXiv).
