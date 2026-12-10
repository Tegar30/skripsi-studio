# Rencana: Conditional Search Router tanpa Gemini wajib

Tanggal: 2026-12-11. Status: **menunggu persetujuan**. Belum ada kode diubah.

Keputusan pengguna yang mengikat rencana ini:

- Q1 perbaikan brainstorming = Tahap 1.
- Q2 Gemini grounding default mati (`ENABLE_GEMINI_GROUNDING=false`); Gemini tetap
  boleh menjadi provider penulisan bila user mengisi key sendiri.
- Q3 Tavily → Ollama → fallback tanpa key. **Tanpa** filter `site:` pada Google
  News RSS; fallback memakai kata kunci tambahan ("BPS", "peraturan") atau
  hasil kosong. Tambah `OPENALEX_API_KEY` opsional.
- Q4 parser RSS sendiri; wajib CDATA, HTML entity, tag `<source>`, dan unit test.
- Q5 fallback planner heuristik.
- Q6 cache global; TTL 7 hari, kecuali news dan bmkg 1 hari. Insert cache hanya
  lewat service role.
- Q7 hasil masuk `project_references`, memakai retriever + validator sitasi yang
  ada; harus aman untuk sumber non-akademik tanpa DOI/penulis jurnal.
- Q8 academic 5, lainnya 3; planner maksimal 3 kategori.
- Q9 router dipakai `auto_write`, pencarian referensi manual, dan brainstorming
  (akademik saja untuk dua yang terakhir).
- Q10 dua HTTP request terpisah dari frontend: cari (≤12 dtk) lalu generate.

## 1. Hasil audit

### Struktur yang ada

| Area                  | File                                      | Isi                                                                                                                      |
| --------------------- | ----------------------------------------- | ------------------------------------------------------------------------------------------------------------------------ |
| Pencarian akademik    | `src/lib/academic/source-search.ts`       | OpenAlex + Crossref, timeout 15 dtk, dedupe DOI/judul, `limit` default 8                                                 |
| Klien AI              | `src/lib/ai-client.ts`                    | `@google/genai`, `tools:[{googleSearch:{}}]`, `withGroundingFallback` 110/60/50 dtk                                      |
| Planner provider      | `src/lib/ai-provider-planner.ts`          | urutan: browsing provider → Gemini → lain; env Gemini hanya bila tak ada provider user                                   |
| Generate              | `src/app/api/ai/generate/route.ts`        | `auto_write` mencari akademik inline; grounding Gemini hanya Bab ≤1; `groundingSources` disimpan ke `project_references` |
| Brainstorming         | `src/app/api/brainstorming/route.ts`      | 10 judul; sumber OpenAlex/Crossref dipetakan lewat `sourceIds`                                                           |
| Cari referensi manual | `src/app/api/references/search/route.ts`  | akademik saja, insert ke `project_references`                                                                            |
| Retriever             | `src/lib/academic/reference-retriever.ts` | butuh `extracted_text`, skor kata kunci > 0, filter `minYear` hanya untuk `journal`                                      |
| Validator sitasi      | `src/lib/academic/output-validator.ts`    | `minYear` hanya untuk `sourceType === "journal"`                                                                         |
| Sitasi                | `src/lib/p2p3-pure.ts:104`                | fallback penulis ke kata judul; aman tanpa penulis                                                                       |
| Daftar pustaka        | `src/lib/exportDocx.ts:1557`              | penulis kosong → "Anonim"; DOI opsional, URL dipakai bila ada                                                            |

### Supabase

`supabase/schema.sql` memuat 7 tabel dengan RLS per `user_id`, bucket
`reference-docs`, dan `notify pgrst, 'reload schema'`. **Belum ada tabel cache.**
Tidak ada konflik nama dengan rencana `search_cache`.

`project_references` yang relevan: `file_url text not null`, `url text`,
`source_type text`, `extracted_text text`, `metadata jsonb`, `is_verified bool`.

### Dependensi (`package.json`)

- Ada: `@google/genai`, `@supabase/*`, `pdf-parse`, `docx`, `mammoth`.
- **Tidak ada** `fast-xml-parser`, `zod`, `cheerio`. Parser RSS dibuat sendiri.

### Probe endpoint (11 Des 2026, dari server ini)

| Endpoint                            | Status | Implikasi                                                                                                                                     |
| ----------------------------------- | ------ | --------------------------------------------------------------------------------------------------------------------------------------------- |
| `api.openalex.org`                  | 200    | anggaran gratis dibagi per IP tanpa key                                                                                                       |
| `news.google.com/rss`               | 200    | item berisi `<source url=...>`, `<description>` berisi HTML ter-escape, **tanpa CDATA**, `link` = redirect `news.google.com/rss/articles/...` |
| `webapi.bps.go.id/v1/api/...`       | 401    | butuh key                                                                                                                                     |
| `api.bmkg.go.id`, `data.bmkg.go.id` | 403    | diblokir untuk IP datacenter → best-effort                                                                                                    |
| `peraturan.bpk.go.id`               | 200    | HTML, tidak ada JSON API publik                                                                                                               |
| `api.tavily.com/search`             | 401    | butuh key                                                                                                                                     |
| `ollama.com/api/web_search`         | 401    | butuh key                                                                                                                                     |

## 2. File baru dan file yang dimodifikasi

### Baru

| File                                                                                                                                                                                                                                   | Tanggung jawab                                                                                                                   |
| -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------- |
| `src/lib/search/types.ts`                                                                                                                                                                                                              | `SearchCategory`, `SearchPlan`, `NormalizedSource`, `SearchOutcome`                                                              |
| `src/lib/search/query-planner.ts`                                                                                                                                                                                                      | susun prompt planner, ekstrak JSON ketat, validasi maksimal 3 kategori, fallback heuristik kata kunci                            |
| `src/lib/search/rss.ts`                                                                                                                                                                                                                | parser RSS/Atom minimal: CDATA, entity (`&amp;`, `&quot;`, `&#39;`, numerik), `<source>`, `<pubDate>`, `<link>`, `<description>` |
| `src/lib/search/normalize.ts`                                                                                                                                                                                                          | `normalizeQueryKey`, dedupe per URL, batas per kategori, urutkan relevansi                                                       |
| `src/lib/search/providers/academic.ts`                                                                                                                                                                                                 | pembungkus `searchAcademicSources` dengan batas waktu kategori                                                                   |
| `src/lib/search/providers/bps.ts`                                                                                                                                                                                                      | BPS Web API (`webapi.bps.go.id`), timeout 8 dtk, fallback web search                                                             |
| `src/lib/search/providers/bmkg.ts`                                                                                                                                                                                                     | BMKG open data, timeout 8 dtk, fallback web search, hasil kosong aman                                                            |
| `src/lib/search/providers/news.ts`                                                                                                                                                                                                     | Google News RSS `hl=id&gl=ID&ceid=ID:id`, parse ke JSON, fallback web search                                                     |
| `src/lib/search/providers/regulation.ts`                                                                                                                                                                                               | Tavily `include_domains` `peraturan.bpk.go.id`, `jdihn.go.id`, fallback web search                                               |
| `src/lib/search/providers/web-search.ts`                                                                                                                                                                                               | cascade Tavily → Ollama → kosong; bentuk respons divalidasi defensif                                                             |
| `src/lib/search/cache.ts`                                                                                                                                                                                                              | baca/tulis `search_cache`; tulis hanya bila service role ada                                                                     |
| `src/lib/search/router.ts`                                                                                                                                                                                                             | orkestrasi `Promise.allSettled`, batas total 12 dtk, batas per kategori 8 dtk                                                    |
| `src/lib/search/to-reference.ts`                                                                                                                                                                                                       | map `NormalizedSource` → baris `project_references` (tipe sumber, metadata kategori, URL wajib)                                  |
| `src/lib/academic/brainstorm-sources.ts`                                                                                                                                                                                               | pure: `assignSources`, `ensureReferenced`, `pickTopSources` (Tahap 1)                                                            |
| `src/app/api/search/context/route.ts`                                                                                                                                                                                                  | POST: planner → cache → provider → normalisasi → insert `project_references` → ringkasan                                         |
| `tests/search-rss.test.ts`, `tests/search-planner.test.ts`, `tests/search-normalize.test.ts`, `tests/search-router.test.ts`, `tests/search-cache-key.test.ts`, `tests/search-to-reference.test.ts`, `tests/brainstorm-sources.test.ts` | unit test tiap modul pure                                                                                                        |
| `supabase/migrations/20261211_add_search_cache.sql`                                                                                                                                                                                    | tabel + RLS cache                                                                                                                |

### Dimodifikasi

| File                                            | Perubahan                                                                                                                |
| ----------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------ |
| `src/lib/academic/source-search.ts`             | `OPENALEX_API_KEY` opsional pada URL OpenAlex; builder URL diekstrak agar pure & teruji                                  |
| `src/lib/ai-provider-planner.ts`                | saat bukan grounding: provider non-Gemini lebih dulu, Gemini terakhir; fallback env tetap                                |
| `src/app/api/ai/generate/route.ts`              | blok grounding Gemini dibungkus `ENABLE_GEMINI_GROUNDING === "true"`; tanpa flag → tidak memanggil Gemini untuk browsing |
| `src/app/api/brainstorming/route.ts`            | 5 judul; sumber wajib; pakai `brainstorm-sources`; sumber 0 → error jelas                                                |
| `src/app/api/references/search/route.ts`        | memakai router untuk kategori `academic` (perilaku lama dipertahankan)                                                   |
| `src/app/(studio)/.../hooks/useAiGeneration.ts` | request 1 `/api/search/context` (≤12 dtk) sebelum request 2 `/api/ai/generate`                                           |
| `src/app/(studio)/.../hooks/useReferences.ts`   | tombol cari referensi memakai router `academic`                                                                          |
| `.env.example`, `tests/security.test.ts`        | variabel baru terdokumentasi dan diuji                                                                                   |
| `next.config.ts`                                | hanya bila perlu `outputFileTracingIncludes` baru; tidak diharapkan berubah                                              |

## 3. Skema SQL cache

```sql
-- 20261211_add_search_cache.sql
create table if not exists public.search_cache (
  id uuid primary key default gen_random_uuid(),
  category text not null
    check (category in ('academic', 'bps', 'regulation', 'news', 'bmkg')),
  query_key text not null,
  payload jsonb not null default '[]'::jsonb,
  result_count integer not null default 0,
  fetched_at timestamptz not null default now(),
  expires_at timestamptz not null,
  unique (category, query_key)
);

create index if not exists idx_search_cache_lookup
  on public.search_cache (category, query_key, expires_at desc);

alter table public.search_cache enable row level security;

-- Baca untuk user login; tidak ada policy insert/update/delete sehingga
-- penulisan hanya bisa lewat service role (bypass RLS).
drop policy if exists search_cache_select on public.search_cache;
create policy search_cache_select on public.search_cache
  for select using (auth.uid() is not null);

notify pgrst, 'reload schema';
```

Aturan TTL di `src/lib/search/cache.ts`:

- `academic`, `bps`, `regulation`: 7 hari.
- `news`, `bmkg`: 1 hari.
- Hasil kosong di-cache 6 jam agar endpoint yang diblokir tidak dipanggil berulang.

Tanpa `SUPABASE_SERVICE_ROLE_KEY`: cache dilewati (baca tetap boleh), satu
`console.warn` per proses. Fitur tetap berjalan.

## 4. Environment variable dan perilaku fallback

| Variabel                    | Wajib                   | Bila kosong                                                                    |
| --------------------------- | ----------------------- | ------------------------------------------------------------------------------ |
| `OPENALEX_API_KEY`          | tidak                   | OpenAlex tetap dipanggil tanpa key (anggaran bersama per IP)                   |
| `BPS_API_KEY`               | tidak                   | kategori `bps` → web search                                                    |
| `TAVILY_API_KEY`            | tidak                   | web search mulai dari Ollama                                                   |
| `OLLAMA_API_KEY`            | tidak                   | web search mengembalikan `[]` (aman)                                           |
| `ENABLE_GEMINI_GROUNDING`   | tidak (default `false`) | tidak ada panggilan Gemini untuk grounding                                     |
| `SUPABASE_SERVICE_ROLE_KEY` | tidak                   | cache tidak ditulis; data referensi tetap tersimpan                            |
| `GEMINI_API_KEY`            | tidak                   | tetap dipakai sebagai fallback provider penulisan bila user tak punya provider |

Semua nama masuk `.env.example` tanpa nilai, dan `tests/security.test.ts` diperluas
(assert `^KEY=` ada, `assert.doesNotMatch(example, /=\S+/)`).

## 5. Risiko teknis dan penanganan

| Risiko                                                                                                  | Penanganan                                                                                                                                                                                                  |
| ------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Vercel Hobby memotong fungsi ~60 dtk                                                                    | Dua request terpisah; router dibatasi 12 dtk, per kategori 8 dtk                                                                                                                                            |
| Situs `go.id` lambat/memblokir                                                                          | `AbortSignal.timeout(8_000)` per kategori, `Promise.allSettled`; kegagalan tidak menggagalkan kategori lain                                                                                                 |
| BMKG 403 dari IP datacenter (terbukti)                                                                  | Best-effort; fallback web search `include_domains: bmkg.go.id`; hasil kosong di-cache 6 jam                                                                                                                 |
| BPS 401 tanpa key                                                                                       | Fallback web search; pesan kategori dilewati                                                                                                                                                                |
| JSON planner tidak valid dari LLM                                                                       | Ekstrak blok `{...}`, validasi ketat; gagal → planner heuristik                                                                                                                                             |
| Token prompt membengkak                                                                                 | Batas academic 5, kategori lain 3; snippet ≤500 karakter; total kategori ≤3                                                                                                                                 |
| Cache poisoning                                                                                         | Tanpa policy tulis; insert hanya service role; kunci query dinormalisasi                                                                                                                                    |
| Google News RSS: lisensi membatasi penggunaan non-pribadi, dan `link` berupa redirect `news.google.com` | Ditandai sebagai risiko produk. Mitigasi: atribusi `sourceName`, `max_results` kecil, URL disimpan apa adanya, metadata `publisher`; opsi mematikan kategori `news` lewat env                               |
| Hasil non-akademik memenuhi `project_references`                                                        | `source_type` dipetakan ke 4 nilai yang dikenal (`regulation` untuk peraturan, `web` untuk bps/news/bmkg); validator `minYear` hanya berlaku `journal`; daftar pustaka memakai "Anonim" bila penulis kosong |
| Retriever membuang sumber tanpa kecocokan kata kunci                                                    | `extracted_text` diisi `judul + snippet`; snippet minimal 200 karakter atau diisi judul                                                                                                                     |
| Ollama web search belum terverifikasi bentuk responsnya (401 tanpa key)                                 | Parser defensif; bentuk tak dikenal = kegagalan, lanjut ke fallback                                                                                                                                         |
| Dua request berurutan menambah latensi                                                                  | Request 1 hanya berjalan saat `internetSearch` aktif; hasil di-cache 7 hari sehingga panggilan berikutnya cepat                                                                                             |

## 6. Urutan implementasi

**Tahap 1 — perbaikan brainstorming (bug sumber 0, 5 judul)**

1. `src/lib/academic/brainstorm-sources.ts` + test (RED→GREEN).
2. `src/lib/ai-provider-planner.ts` prioritas non-Gemini + test.
3. `src/app/api/brainstorming/route.ts`: 5 judul, sumber wajib, error jelas bila pool kosong.
4. `src/lib/academic/source-search.ts`: `OPENALEX_API_KEY` + test builder URL.
5. Verifikasi: `npm test`, `npm run typecheck`, `npm run build`.

**Tahap 2 — fondasi pure**

6. `src/lib/search/types.ts`, `rss.ts`, `normalize.ts`, `query-planner.ts` + test.
7. `src/lib/search/to-reference.ts` + test (termasuk sumber tanpa DOI/penulis).

**Tahap 3 — provider dan router**

8. Provider `academic`, `news`, `regulation`, `bps`, `bmkg`, `web-search`.
9. `src/lib/search/router.ts` + test dengan provider palsu (timeout, kegagalan sebagian, batas kategori).
10. `src/lib/search/cache.ts` + migration SQL + test kunci/TTL.

**Tahap 4 — endpoint dan integrasi**

11. `src/app/api/search/context/route.ts` (planner → cache → provider → insert).
12. `useAiGeneration.ts`: request cari lalu generate.
13. `references/search/route.ts` + `useReferences.ts`: pakai router akademik.
14. `generate/route.ts`: gate `ENABLE_GEMINI_GROUNDING`.
15. `.env.example`, `tests/security.test.ts`, dokumentasi singkat.

**Tahap 5 — verifikasi menyeluruh**

16. `npm test`, `npm run typecheck`, `npm run build`.
17. Uji manual endpoint dengan kunci nyata: `academic`, `news`, `regulation`, `bps`, `bmkg`, plus kasus kunci kosong.
18. Uji manual alur Studio: cari → generate, pastikan dua request terlihat di Network dan total < 60 dtk.

## 7. Rencana pengujian

**Unit (node:test, gaya yang sudah ada)**

- `rss.test.ts`: CDATA, entity (`&amp;`, `&quot;`, `&#39;`, `&#x2019;`), `<source url>`, `pubDate` → ISO, `<description>` HTML dibersihkan, feed tanpa item.
- `search-planner.test.ts`: JSON valid → ≤3 kategori; JSON ber-code fence; JSON rusak → heuristik; kategori tak dikenal dibuang; kode wilayah opsional.
- `search-normalize.test.ts`: dedupe URL (trailing slash, http/https), batas 5/3, `normalizeQueryKey` deterministik.
- `search-router.test.ts`: provider lambat dipotong 8 dtk; satu provider gagal tidak menggagalkan yang lain; total ≤12 dtk; maksimal 3 kategori dijalankan.
- `search-cache-key.test.ts`: TTL per kategori; hasil kosong 6 jam.
- `search-to-reference.test.ts`: `file_url` tidak pernah null; `source_type` valid; metadata kategori; sumber tanpa DOI/penulis tetap menghasilkan baris valid.
- `brainstorm-sources.test.ts`: `sourceIds` dipetakan; `sourceIds` kosong → sumber teratas; judul tanpa sumber dibuang; maksimal 5 judul.
- `ai-provider-planner.test.ts`: non-Gemini di depan saat tanpa grounding; Gemini tetap kandidat fallback; grounding tetap memprioritaskan Gemini/browsing.
- `source-search.test.ts`: URL OpenAlex memuat `api_key` hanya bila env ada.

**Build check**

- `npm run typecheck` → 0 error.
- `npm run build` → `Compiled successfully`.
- `npm test` → seluruh suite lulus (baseline 197 + tes baru).

**Uji manual endpoint**

- `POST /api/search/context` dengan topik akademik → kategori `academic` saja, sumber tersimpan.
- Topik berita daerah → `news` (dan `bps` bila relevan).
- Topik peraturan → `regulation` memakai Tavily; tanpa `TAVILY_API_KEY` → Ollama; tanpa keduanya → kosong tanpa error 500.
- `bmkg` tanpa kode wilayah → dilewati tanpa error.
- Ulangi request yang sama → respons cache (waktu jauh lebih kecil, tanpa panggilan keluar).
- Cek `project_references`: `file_url` terisi, `source_type` valid, metadata memuat `category`/`sourceName`.
- Ekspor DOCX: sumber non-akademik muncul di DAFTAR PUSTAKA dengan "Anonim" bila tanpa penulis.

## 8. Yang tidak termasuk

- Orkestrasi dua model (diskip atas keputusan pengguna).
- Indikator provider/model di UI (diskip).
- API berbayar baru.
- Menghapus `@google/genai` atau tipe provider Gemini.
