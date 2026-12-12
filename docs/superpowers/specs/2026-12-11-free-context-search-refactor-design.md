# Refactor pencarian konteks gratis — desain

Tanggal: 2026-12-11. Status: disetujui pengguna; siap diperiksa builder dan diuraikan menjadi rencana.

## 1. Intent dan alasan

Sistem pencarian konteks Tahap 1–5 sudah menyediakan dua request Studio, lima kategori sumber, cache global, dan penyimpanan referensi. Implementasi saat ini masih bergantung pada Tavily dan Ollama Web Search untuk pencarian web, sehingga sumber non-akademik tidak berfungsi tanpa API key berkuota.

Refactor ini mengganti dependensi tersebut dengan pencarian web gratis, memperkaya sumber non-akademik dengan isi halaman nyata, dan membuat router lebih cepat serta lebih aman. Model non-Gemini tetap menjadi jalur utama penulisan. Google Search Grounding menjadi fitur opsional per kartu provider Gemini, bukan mekanisme yang mengambil alih prioritas penulisan.

## 2. Goals

- Menghapus total Tavily, Ollama Web Search, dan Jina Reader dari kode, environment, dan test.
- Menyediakan web search tanpa API key melalui DuckDuckGo HTML, dengan SEARXNG sebagai jalur opsional yang didahulukan bila dikonfigurasi.
- Mempertahankan kategori `academic`, `news`, `regulation`, `bps`, dan `bmkg` sebagai provider terpisah.
- Memberi model non-Gemini konten web nyata melalui pre-fetch Search Router dan pembaca halaman ringan.
- Menambahkan `enable_grounding` khusus provider Gemini, default `false`, tanpa memengaruhi prioritas kandidat non-Gemini.
- Menjalankan maksimal tiga provider secara paralel dengan timeout per provider 6 detik dan total planner + router + webfetch maksimal 12 detik.
- Membedakan `ok`, `empty`, `error`, dan `rate_limited` pada provider/kategori; hanya `ok` dan `empty` yang boleh di-cache.
- Menyimpan hasil kosong sah selama 2 jam dan tidak menyimpan kegagalan jaringan, blokir, atau rate limit.
- Menyelaraskan instalasi SQL baru dan migrasi database lama.
- Mencapai `npm test`, typecheck, lint, dan build hijau; lint 0 error dan 0 warning.
- Melakukan lima uji HTTP lokal tanpa API key pencarian dan melaporkan hasil apa adanya.

## 3. Non-goals dan anti-goals

- Tidak mengubah alur dua request Studio: pencarian konteks lalu generasi tetap terpisah.
- Tidak mengubah batas brainstorming maksimal 5 judul atau mengizinkan judul tanpa sumber nyata.
- Tidak menghapus dedupe referensi atau memindahkan penulisan cache dari service role ke klien user.
- Tidak menjadikan Gemini provider utama hanya karena grounding aktif.
- Tidak menambah Playwright, Puppeteer, browser headless, crawler berat, atau API pencarian berbayar baru.
- Tidak mensyaratkan `BPS_API_KEY` atau `OPENALEX_API_KEY`.
- Tidak mengarang hasil uji HTTP, sumber, kode wilayah BMKG, atau isi `extracted_text` ketika jaringan/provider gagal.

## 4. Constraints

- Runtime memakai `fetch` bawaan Node.js dan parser ringan yang sudah tersedia atau parser kecil internal; tidak ada dependensi berat baru.
- Struktur pure module + I/O adapter pada ADR-0002 dipertahankan agar parser, validasi, prioritas, dan keputusan cache dapat diuji tanpa jaringan.
- Batas sumber auto-write untuk `academic` tetap maksimal 5. Pencarian referensi manual melalui `/api/references/search` dapat meminta dan mengembalikan sampai 10 sumber melalui opsi `limit`; kategori lain tetap memakai batas yang ada.
- `BPS_API_KEY` dan `OPENALEX_API_KEY` tetap terdokumentasi sebagai konfigurasi opsional di `.env.example`.
- Kategori BMKG memakai peta statis kode `adm4` yang valid untuk ibu kota provinsi dan kota besar Indonesia sebelum fallback web. Tidak ada penebakan kode oleh LLM dan tidak ada kode placeholder `0000` untuk BMKG.
- Teks hasil webfetch disimpan ke kolom `project_references.extracted_text`, sehingga retriever dan prompt builder memakai isi halaman, bukan hanya judul/snippet.
- UI grounding hanya muncul pada kartu `provider_type === "gemini"`; nilai awal dan nilai untuk tipe lain selalu `false`.

## 5. Approaches

### Dipilih: perbarui modul yang ada dan pertahankan seam

Gunakan `web-search.ts` sebagai adapter pencarian web gratis, tambahkan `webfetch.ts` sebagai adapter pembaca halaman, dan pertahankan provider per kategori serta router sebagai koordinator. Parser dan fungsi keputusan kecil dibuat pure agar test tidak membutuhkan layanan eksternal. Ini menghasilkan diff paling kecil, mempertahankan kontrak dua request, dan tidak mengganggu alur referensi yang sudah berfungsi.

### Ditolak: mengganti seluruh router dengan crawler mandiri

Crawler mandiri membutuhkan rendering, antrean, retry, dan parser kompleks. Biaya dan risikonya jauh melebihi kebutuhan, serta melanggar batasan dependensi.

### Ditolak: mengandalkan Gemini grounding untuk semua browsing

Pendekatan ini akan menggeser model non-Gemini dari jalur utama, mengikat browsing pada kuota Gemini, dan melanggar keputusan produk. Pre-fetch router tetap menjadi sumber browsing bersama untuk semua provider.

## 6. Desain pencarian web gratis

### 6.1 Kontrak hasil

`web-search.ts` mengembalikan outcome berstatus:

- `ok`: respons valid dengan satu atau lebih `NormalizedSource`.
- `empty`: respons valid yang secara eksplisit tidak memiliki hasil.
- `error`: kegagalan jaringan/timeout, HTTP selain 429 yang tidak dapat dipakai, HTTP 403, halaman verifikasi bot, atau payload tidak valid.
- `rate_limited`: HTTP 429 atau sinyal rate limit eksplisit.

Hasil kosong sah tidak disamarkan sebagai error. Kegagalan tidak diubah menjadi `empty`, karena keduanya memiliki kebijakan cache berbeda.

### 6.2 SEARXNG lalu DuckDuckGo

Jika `SEARXNG_BASE_URL` terisi, server memanggil `/search?format=json` dengan query dan batas waktu yang sama. Hasil JSON divalidasi defensif dan dinormalisasi. Bila SEARXNG gagal atau rate-limited, panggilan jatuh ke DuckDuckGo HTML. Outcome `empty` yang valid dari SEARXNG tidak dianggap kegagalan jaringan.

Jalur utama tanpa konfigurasi adalah `https://html.duckduckgo.com/html/` melalui `fetch` Node.js dengan `User-Agent` browser normal. Parser mengambil judul, snippet, dan URL tujuan asli. Tautan redirect DuckDuckGo didecode melalui parameter `uddg`; entity HTML didecode; hasil tanpa judul/URL valid dibuang. Parser membedakan halaman hasil kosong, halaman verifikasi bot, dan respons yang tidak dikenal.

Tidak ada referensi Tavily, Ollama Web Search, Jina Reader, `TAVILY_API_KEY`, atau `OLLAMA_API_KEY` yang tersisa di source, `.env.example`, endpoint, dokumentasi env aktif, maupun test.

## 7. Desain lima provider

### Academic

- OpenAlex dan Crossref tetap dipakai.
- OpenAlex bekerja tanpa key dengan `User-Agent` yang jelas; `OPENALEX_API_KEY` hanya menambah konfigurasi opsional.
- `src/lib/search/academic.ts` menerima `limit` opsional.
- Default router/auto-write adalah maksimal 5 sumber. `/api/references/search` meneruskan limit sampai 10, dan normalisasi/dedupe tidak lagi memotong jalur manual pada angka 5.

### Regulation

- Query utama memakai filter `site:peraturan.bpk.go.id OR site:jdih.bpk.go.id OR site:jdihn.go.id`.
- Bila outcome kosong, jalankan satu fallback yang lebih ringkas: `site:peraturan.bpk.go.id`.
- Error/rate-limit tidak disamarkan sebagai hasil kosong.

### BPS

- Kategori tetap terpisah dalam planner, router, cache, referensi, dan UI.
- Jika `BPS_API_KEY` tersedia, WebAPI BPS dicoba lebih dulu.
- Jika key kosong, WebAPI gagal, rate-limited, atau hasil kosong, gunakan web search gratis dengan `site:bps.go.id`.
- Sumber fallback diberi penulis korporasi `Badan Pusat Statistik (BPS)` dan tahun diambil secara defensif dari judul atau snippet bila tersedia.

### BMKG

- Kategori tetap terpisah.
- Peta statis internal menerjemahkan nama wilayah yang didukung ke kode `adm4` resmi untuk ibu kota provinsi dan kota besar. Peta menjadi satu-satunya sumber kode otomatis; output LLM tidak dipercaya sebagai kode.
- Endpoint BMKG dipanggil hanya bila wilayah dikenali.
- Wilayah tak dikenal, endpoint gagal/rate-limited, atau hasil kosong jatuh ke web search gratis dengan `site:bmkg.go.id`.

### News

- Google News RSS tetap jalur utama.
- RSS gagal atau menghasilkan 0 item memicu fallback web search gratis.
- Parser RSS yang sudah ada, atribusi sumber, dan penanda redirect tetap dipertahankan.

## 8. Pembaca isi halaman ringan

`src/lib/search/webfetch.ts` mengekspor `fetchPageExcerpt(url, timeoutMs)` dengan batas default 3 detik.

Keamanan dan batas I/O:

- Hanya URL `http:` dan `https:` yang diterima.
- Host localhost, nama lokal, IP privat, loopback, link-local, multicast, reserved, dan IPv6 privat/setara ditolak sebelum request. Hostname publik diperiksa dengan resolusi DNS untuk menolak hasil privat; setiap redirect divalidasi ulang.
- Redirect ditangani manual, maksimal 3 lompatan.
- Respons dibaca sebagai stream dan dihentikan setelah maksimal 500 KB, bukan diunduh tanpa batas.
- Timeout memakai abort dan dibatasi oleh sisa anggaran router.
- Error, 403, timeout, tipe konten tak didukung, atau batas ukuran mengembalikan kegagalan aman tanpa menggagalkan sumber lain.

Pembersihan menghapus `script`, `style`, `noscript`, `nav`, `header`, `footer`, `aside`, dan `svg`, lalu mengambil teks utama, menormalkan whitespace, dan memotong maksimal 2.500 karakter.

Router menjalankan webfetch paralel pada maksimal 2 sumber non-akademik teratas (`regulation`, `bps`, `bmkg`, `news`) yang snippet-nya belum memadai. Target hanya diambil bila sisa waktu mencukupi. Snippet awal tetap digunakan bila webfetch gagal. Teks sukses mengganti/melengkapi `NormalizedSource` sebelum `sourceToReference`, sehingga masuk ke `project_references.extracted_text` dan tersedia bagi retriever/prompt builder.

## 9. Router dan anggaran waktu

- Maksimal 3 kategori dieksekusi bersamaan dengan `Promise.allSettled`, bukan loop sekuensial.
- Setiap provider mendapat `AbortController` dan timeout maksimal 6 detik. Signal dan sisa deadline diteruskan ke fetch serta fallback internal; provider tidak boleh memakai timeout bawaan yang melebihi sisa anggaran.
- Satu deadline bersama membatasi planner + router + webfetch sampai 12 detik; sisa waktu diteruskan ke planner, provider, fallback, dan webfetch. Timeout planner juga membatalkan pekerjaannya, bukan hanya kalah dalam `Promise.race`.
- Provider menerima seluruh objek kategori hasil planner, termasuk `keywords` dan `regionCode`; perbaikan ini menghilangkan bug saat router hanya meneruskan keywords.
- Provider yang lambat/gagal tidak membatalkan kategori lain. Timeout dibedakan dari exception provider dan tidak lagi dilaporkan sebagai error generik yang sama.
- Setiap kategori mengembalikan status `ok`, `empty`, `error`, atau `rate_limited` beserta sumber yang valid. Hasil parsial dipertahankan. Status dikembalikan sebagai field respons tambahan per kategori tanpa merusak field `added`, `plan`, dan `references` yang dipakai Studio.
- Webfetch hanya memakai sisa deadline setelah pencarian, maksimal dua target dan dua pekerjaan paralel.

## 10. Cache dan referensi

`POST /api/search/context` menyimpan outcome per kategori:

- `ok`: TTL kategori yang sudah ada.
- `empty`: TTL 2 jam.
- `error` dan `rate_limited`: tidak ditulis.

Pembacaan cache tetap melalui klien user sesuai policy SELECT. Penulisan tetap melalui service role; tanpa service role, penulisan dilewati dengan aman. Baris cache dengan array kosong adalah hit `empty`, bukan miss; baris berisi hasil adalah hit `ok`. Tidak ada migrasi bentuk payload baru hanya untuk menyimpan status. Kunci cache runtime memakai helper normalisasi yang sama dengan test. Dedupe URL/referensi tetap berjalan sebelum respons dan penyimpanan.

## 11. Grounding per provider Gemini

### Skema dan CRUD

- `public.user_api_providers` mendapat `enable_grounding boolean not null default false`.
- `supabase/schema.sql` memuat kolom pada definisi tabel dan `alter table ... add column if not exists` untuk database lama.
- Migrasi terpisah ditambahkan di `supabase/migrations/` dengan operasi idempoten.
- Endpoint CRUD membaca, memvalidasi boolean, menyimpan, dan menyerialisasikan nilai tersebut.
- Create/update memaksa `false` untuk semua `provider_type !== "gemini"`, termasuk ketika klien mengirim `true`.

### UI

Kartu Gemini menampilkan satu switch kecil berlabel **Google Search Grounding**, default mati. Satu baris keterangan menyatakan bahwa fitur opsional dan memakai kuota pencarian dari API key Gemini milik pengguna. Kartu non-Gemini tidak menampilkan switch.

### Planner dan eksekusi

- `src/lib/ai-provider-planner.ts` mengurutkan kandidat berdasarkan prioritas user dan aturan non-Gemini utama. `enable_grounding`, `useGoogleSearch`, maupun `browsing_provider_id` tidak pernah menaikkan prioritas Gemini. Switch lama **Khusus Browsing Google** dihapus dari UI dan preferensi lama diabaikan untuk pengurutan; kolom preferensi lama tidak perlu dimigrasi.
- Tool `google_search` hanya dipasang ketika kandidat yang benar-benar dieksekusi adalah Gemini dan `enable_grounding === true` milik kandidat tersebut. ID dan flag grounding diteruskan pada `PlannedCandidate`, sehingga eksekusi tidak membaca flag milik provider lain.
- `ENABLE_GEMINI_GROUNDING=false` adalah kill switch global yang ditegakkan di `runAiGeneration`, bukan hanya di satu route. Nilai lain/tidak terisi tidak mengaktifkan grounding per provider; aktivasi tetap berasal dari kolom provider.
- Provider env fallback tanpa baris provider dianggap `enable_grounding=false`.
- Error kuota grounding atau model yang tidak mendukung tool memicu satu retry pada model Gemini yang sama tanpa tool. Error lain tidak memicu retry tersebut. Fallback ganda di executor dihapus/disederhanakan agar retry hanya terjadi sekali.
- `groundingUsed` harus mencerminkan pemanggilan grounded yang benar-benar berhasil. Non-Gemini dan hasil retry tanpa tool selalu `groundingUsed=false`; sumber/notice “terverifikasi” tidak boleh dibuat dari fallback tersebut.
- Pre-fetch Search Router tetap tersedia bagi non-Gemini dan tidak digantikan oleh grounding. Panggilan preliminary Gemini dan pencarian akademik inline lama di generate route dihapus agar alur Studio tetap dua request dan tidak mengulang pencarian. Request penulisan boleh meminta grounding, tetapi planner tetap mengutamakan non-Gemini.

## 12. Sinkronisasi SQL

`supabase/schema.sql` menjadi instalasi lengkap untuk database baru:

- Definisi `search_cache`, unique constraint `(category, query_key)`, index lookup, RLS, dan policy SELECT diselaraskan dengan `20261211_add_search_cache.sql`. Index lookup tidak memakai predikat `where expires_at > now()`, karena predikat index PostgreSQL harus immutable; filter kedaluwarsa tetap dilakukan saat query.
- `enable_grounding` tersedia pada `user_api_providers`, lengkap dengan alter idempoten untuk instalasi lama.
- Migrasi lama tetap dipertahankan agar upgrade database yang sudah berjalan tidak bergantung pada schema utama.

`project_references.extracted_text` sudah menjadi bagian model referensi; tidak ada kolom pengganti baru.

## 13. Test dan verifikasi

### Unit test baru/diperbarui

- Parser DuckDuckGo: judul/snippet/entity, decode `uddg`, hasil kosong sah, HTTP 403, 429, jaringan, dan bot verification.
- SEARXNG: JSON valid, fallback ke DuckDuckGo saat gagal.
- BPS tanpa key/gagal/kosong: fallback web, corporate author, dan ekstraksi tahun.
- BMKG: peta `adm4`, wilayah tak dikenal, endpoint gagal/kosong, fallback web.
- News dan regulation: jalur fallback yang ditentukan.
- Academic: tanpa `OPENALEX_API_KEY`, auto-write limit 5, manual limit 10.
- Webfetch: SSRF localhost/IP privat/redirect privat, maksimal redirect, timeout, batas 500 KB, pembersihan HTML, dan batas 2.500 karakter.
- Router: eksekusi paralel, `Promise.allSettled`, timeout 6 detik, total 12 detik, status per kategori, hasil parsial, dan maksimal dua webfetch.
- Grounding: default false, CRUD force-false non-Gemini, UI hanya Gemini, prioritas non-Gemini tidak berubah, tool hanya pada kandidat Gemini aktif, kill switch, dan retry tanpa grounding pada model yang sama.
- Cache: `empty` TTL 2 jam; `error`/`rate_limited` tidak disimpan; tulis tetap service role.
- Regresi: dua request Studio, brainstorming maksimal 5 judul bersumber nyata, dan dedupe referensi tetap hijau.
- Seluruh test dan fixture yang menyebut Tavily/Ollama/Jina dihapus atau diganti, bukan sekadar dilewati.

### Pemeriksaan wajib

1. `npm test`
2. `npm run typecheck`
3. `npm run lint` — 0 error, 0 warning, termasuk pembersihan 9 warning `unused-vars` saat baseline.
4. `npm run build`

### Uji HTTP lokal

Jalankan server lokal dan `POST /api/search/context` dengan seluruh kunci API pencarian dikosongkan untuk skenario akademik, berita, peraturan, BPS, dan BMKG. Untuk setiap skenario catat:

- status HTTP;
- durasi dalam ms;
- jumlah sumber per kategori dan status kategori;
- sampel singkat `extracted_text` hasil webfetch bila ada.

Kegagalan jaringan atau blokir pihak ketiga dilaporkan apa adanya; tidak disulap menjadi keberhasilan. Kredensial dan isi env rahasia tidak dicetak.

## 14. Keputusan builder-check

- `internetSearchOn` tetap menjadi gerbang request untuk grounding. Batas lama `chapterNumber <= 1` dihapus; tool tetap hanya aktif pada kandidat Gemini terpilih dengan `enable_grounding=true` dan kill switch global tidak false.
- Input `location` dari request menjadi sumber wilayah BMKG utama. `regionCode` dari planner hanya petunjuk nama/kode yang harus cocok dengan peta statis; nilai mentah tidak pernah dipercaya.
- Agregasi provider multi-sumber: sumber lebih dari nol menghasilkan `ok`; nol sumber menjadi `empty` hanya jika semua sumber valid kosong; nol sumber dengan kegagalan menjadi `rate_limited` bila ada rate limit, selain itu `error`. Outage parsial tidak di-cache sebagai `empty`.
- `metadata.sourceType` ikut disimpan bersama top-level `source_type`, karena retriever membaca metadata untuk klasifikasi jurnal dan filter `minYear`.

## 15. Kriteria penerimaan utama

- Tidak ada kemunculan Tavily, Ollama Web Search, Jina Reader, `TAVILY_API_KEY`, atau `OLLAMA_API_KEY` pada cakupan proyek aktif.
- Manual academic search dapat mengembalikan sampai 10 sumber; auto-write tetap maksimal 5.
- `BPS_API_KEY` dan `OPENALEX_API_KEY` tetap opsional.
- BMKG memakai peta statis `adm4` kota besar/ibu kota provinsi sebelum fallback web.
- Switch `enable_grounding` hanya ada pada Gemini, default false, dan tidak menggeser non-Gemini.
- Hasil webfetch sukses tersimpan pada `project_references.extracted_text`.
- Cache hasil kosong berumur 2 jam; kegagalan tidak di-cache; service role tetap menjadi satu-satunya penulis.
- Semua pemeriksaan lulus dan hasil lima uji HTTP dilaporkan dengan metrik yang diminta.

## 16. Hasil verifikasi (12 Desember 2026)

Lingkungan: Node 22.23.5, Next.js 16.5.0, tanpa `.env.local`, tanpa kredensial Supabase/Gemini nyata.

| Pemeriksaan         | Hasil                                                   |
| ------------------- | ------------------------------------------------------- |
| `npm test`          | 351 lulus, 0 gagal                                      |
| `npm run typecheck` | 0 error                                                 |
| `npm run lint`      | 0 error, 0 warning                                      |
| `npm run build`     | Sukses setelah env Supabase dummy diisi untuk prerender |

Catatan build: `next build` tanpa `NEXT_PUBLIC_SUPABASE_URL`/`NEXT_PUBLIC_SUPABASE_ANON_KEY` gagal saat prerender `/auth/reset-password` (`@supabase/ssr` mewajibkan URL + key). Ini kebutuhan env yang sudah ada, bukan regresi kode; build dengan nilai dummy selesai dan menghasilkan seluruh route.

### HTTP `/api/search/context`

Percobaan nyata ke server hasil build (`next start`, env Supabase dummy) tanpa sesi login selalu menghasilkan `401 {"error":"Sesi login tidak ditemukan"}` dalam 14–209 ms. Endpoint ber-autentikasi tidak dapat dijalankan end-to-end karena tidak ada project Supabase/user lokal; `withAuth` tidak dilemahkan.

### HTTP provider lokal (kunci kosong)

Harness HTTP lokal memanggil lima provider nyata dengan `BPS_API_KEY`/`OPENALEX_API_KEY` kosong, timeout provider 6 detik:

| Skenario   | HTTP | Durasi  | Status provider | Sumber | Sampel                                                                                        |
| ---------- | ---- | ------- | --------------- | ------ | --------------------------------------------------------------------------------------------- |
| academic   | 200  | 1803 ms | ok              | 5      | "Penelitian ini mengkaji peran Kecerdasan Buatan (Artificial Intelligence) dalam pendidikan…" |
| news       | 200  | 838 ms  | ok              | 3      | "Inflasi Pangan Indonesia Tembus 5,1 Persen…"                                                 |
| regulation | 200  | 6017 ms | error           | 0      | timeout 6 detik (`The operation was aborted due to timeout`)                                  |
| bps        | 200  | 3142 ms | error           | 0      | `fetch failed` (webapi BPS tidak terjangkau tanpa kunci/jaringan)                             |
| bmkg       | 200  | 323 ms  | ok              | 1      | "2026-12-12 14:00:00: Berawan, suhu 30°C, kelembapan 75%."                                    |

Kesimpulan jujur: academic, news, dan BMKG berhasil dengan sumber nyata; regulation timeout pada 6 detik; BPS gagal jaringan. Cache `empty` 2 jam tidak dapat didemonstrasikan tanpa service role Supabase. Semua durasi provider berada di bawah budget 12 detik; kegagalan pihak ketiga dilaporkan apa adanya.

## 17. Audit pasca-verifikasi (13 Desember 2026)

### Akar masalah dan perbaikan

- `searchBps` sudah melewati `webapi.bps.go.id` saat `BPS_API_KEY` kosong; kegagalan `fetch failed` sebelumnya berasal dari DuckDuckGo di `web-search.ts`, bukan WebAPI BPS. Kini error fallback diberi awalan `Pencarian web BPS gagal:` agar tidak menyesatkan. Unit test membuktikan URL WebAPI tidak dipanggil tanpa kunci.
- `web-search.ts` kini mencoba `https://lite.duckduckgo.com/lite/` setelah DuckDuckGo HTML gagal/timeout/403/429/verifikasi bot. Parser Lite mengambil judul, snippet, dan URL `uddg`; `empty` sah tidak memicu Lite. Abort aktif membatalkan fallback, dan kedua request berbagi signal/sisa budget provider.
- Router melewati URL `https://news.google.com/rss/articles/` saat enrichment; slot webfetch beralih ke URL langsung regulation/BPS/BMKG. `sourceToReference` tetap memakai `extractedText` lalu snippet dan memotong maksimal 2.500 karakter.

### Uji nyata tanpa kunci API

- Webfetch `https://example.com/`: 156 karakter dalam 241 ms.
- Webfetch `https://peraturan.bpk.go.id/`: 2.500 karakter dalam 597 ms; sampel `Beranda Subjek Jenis Tahun Glosarium Tematik Perwakilan Login Selamat Datang di Database Peraturan JDIH BPK...`.
- Router + webfetch + `sourceToReference` dengan URL JDIH, redirect Google News, dan example.com selesai dalam 722 ms. `extracted_text` JDIH = 2.499 karakter; redirect hanya mempertahankan snippet 6 karakter; example.com = 156 karakter.
- Webfetch publik tambahan: `https://www.cnbcindonesia.com/news/` menghasilkan 2.500 karakter dalam 216 ms; `https://www.iana.org/help/example-domains` 774 karakter dalam 211 ms.
- HTTP lokal BPS tanpa kunci: 200, 121 ms, `error`, 0 sumber, `Pencarian web BPS gagal: fetch failed`.
- HTTP lokal regulation dengan cadangan Lite: 200, 100 ms, `error`, 0 sumber, `fetch failed`.
- Akses langsung ke `html.duckduckgo.com` dan `lite.duckduckgo.com` dari lingkungan ini gagal terhubung (curl exit 7). Dengan demikian jalur Lite terverifikasi oleh unit test dengan respons HTML nyata yang dimodelkan, tetapi keberhasilan jaringan Lite tidak diklaim.

### Pemeriksaan akhir

- `npm test`: 357 lulus, 0 gagal.
- `npm run typecheck`: 0 error.
- `npm run lint`: 0 error, 0 warning.
- `npm run build`: sukses dengan env Supabase dummy untuk prerender.
