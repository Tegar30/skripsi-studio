# Rencana: brainstorming 5 judul + referensi nyata + peran AI

Spec: `docs/superpowers/specs/2026-12-11-brainstorm-references-design.md`

## Task 1 — planner: prioritas non-Gemini, Gemini hanya saat grounding

File: `src/lib/ai-provider-planner.ts`

- Tambah `preferNonGemini?: boolean` (default true) ke parameter.
- Saat `useGoogleSearch`, urutan tetap: browsing provider → gemini → lain.
- Saat bukan grounding, urutan: browsing? tetap dulu (dipilih pengguna),
  lalu non-Gemini, lalu Gemini. Fallback env Gemini tetap terakhir.
- Test: `tests/ai-provider-planner.test.ts` — non-Gemini di depan saat tanpa
  grounding; gemini tetap tersedia sebagai fallback.

## Task 2 — source-search: kunci OpenAlex opsional

File: `src/lib/academic/source-search.ts`

- Tambah `api_key` dari `process.env.OPENALEX_API_KEY` bila ada.
- `.env.example` + test `.env.example` ikut diperbarui.
- Test: `tests/source-search.test.ts` — URL builder menyertakan api_key bila
  env ada, tidak bila kosong (fungsi pure `buildOpenAlexUrl`).

## Task 3 — pemilihan sumber brainstorming (pure, testable)

File baru: `src/lib/academic/brainstorm-sources.ts`

- `pickTopSources(pool, limit)` — dedupe DOI/judul, ambil teratas.
- `assignSources(recs, pool, perTitle=5)` — map `sourceIds` → sumber; bila
  kosong, isi dari `pickTopSources`; kembalikan `sources` per judul.
- `ensureReferenced(recs, pool, maxTitles)` — ambil maksimal N judul yang
  punya ≥1 sumber; buang sisanya; kembalikan `{ kept, dropped }`.
- Test: `tests/brainstorm-sources.test.ts`.

## Task 4 — route brainstorming

File: `src/app/api/brainstorming/route.ts`

- Generasi: minta 5 judul; `mapSourcesForRecs(..., 5, false)`.
- Jika `sources.length === 0` → 502 dengan pesan jelas, tanpa panggil AI.
- Pakai `assignSources` + `ensureReferenced`; jika semua judul dibuang →
  error jelas.
- Sumber per judul maksimal 5.
- Prompt: sebut jumlah 5 dan tegaskan sourceIds wajib.

## Task 5 — Gemini hanya grounding di generate

File: `src/app/api/ai/generate/route.ts`

- Tegaskan `runParagraph` memakai `useGoogleSearch: false` (tanpa grounding)
  sehingga planner memilih non-Gemini dulu.
- Blok browsing `useGoogleSearch: true` tetap satu-satunya jalur Gemini.

## Verifikasi

`npm test`, `npm run typecheck`, `npm run build`. Bukti output ditempel.
