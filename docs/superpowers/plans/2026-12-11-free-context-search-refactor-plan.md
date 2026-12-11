# Free Context Search Refactor Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Replace quota-limited web search with free providers, safe page excerpts, parallel status-aware routing, negative caching, and opt-in per-provider Gemini grounding while preserving non-Gemini writing priority and existing Studio flows.

**Architecture:** Keep the existing pure-module/I/O-adapter boundaries. Providers return explicit outcomes, the router coordinates parallel work and enrichment within one deadline, and the context route handles cache/reference persistence. Provider CRUD carries a per-row grounding flag into the existing AI planner/executor without allowing that flag to reorder candidates.

**Tech Stack:** Next.js 16 route handlers, React 19, TypeScript, Node.js native `fetch`/`AbortController`/`dns`/`stream`, Supabase SQL/RLS, `node:test` through `tests/run.mjs`; no new runtime dependency.

**Spec:** `docs/superpowers/specs/2026-12-11-free-context-search-refactor-design.md`

## Global Constraints

- Remove Tavily, Ollama Web Search, Jina Reader, `TAVILY_API_KEY`, and `OLLAMA_API_KEY` from application code, active env configuration, and tests; Jina currently has no implementation and none may be introduced.
- Keep `BPS_API_KEY` and `OPENALEX_API_KEY` optional and documented; empty values must not disable free fallbacks.
- Use native Node.js `fetch` and lightweight internal parsing; do not add Playwright, Puppeteer, Cheerio, or another heavy browser/parser dependency.
- Preserve two separate Studio requests, brainstorming at most 5 sourced titles, reference dedupe, and cache writes exclusively through service role.
- Auto-write academic results remain limited to 5; manual `/api/references/search` clamps `limit` to 1..10 and defaults to 10.
- BMKG uses a verified static `adm4` map for all provincial capitals and supported major cities before web fallback; never trust an LLM-invented code.
- `enable_grounding` is Gemini-only, default `false`; it never changes non-Gemini-first ordering.
- `ENABLE_GEMINI_GROUNDING=false` is a global kill switch, not an opt-in switch. An empty/unset value leaves activation to each provider row.
- Successful page excerpts are stored in `project_references.extracted_text`; failed fetches retain the original snippet.
- Provider timeout is at most 6 seconds; shared planner + router + webfetch budget is at most 12 seconds.
- Cache `empty` outcomes for 2 hours; never cache `error` or `rate_limited`.
- Every task follows RED → GREEN → regression check → commit. Do not weaken existing assertions merely to accommodate a refactor.

## Review Focus

- **Redirect/DNS SSRF:** an initially public URL can redirect or resolve to a private address. Task 5 tests literal private IPs, localhost, DNS results, and every redirect hop.
- **Valid empty versus failure:** a zero-result page must be cacheable while bot checks, 403, 429, and network errors must not. Tasks 1, 6, and 7 pin this distinction end to end.
- **Legacy grounding state:** old `browsing_provider_id` and request-level `useGoogleSearch` must not promote Gemini or mislabel non-Gemini output. Tasks 8 and 9 test migration-independent defaults and execution truthfulness.
- **Partial deadline expiry:** one slow provider or page fetch must leave other categories/snippets usable and must not continue detached network work. Task 6 tests abort signals and partial results.
- **Schema drift:** a fresh install and an upgraded database need the same cache/grounding capabilities. Tasks 7 and 8 test idempotent SQL and reject the non-immutable `now()` index predicate.

---

### Task 1: Status contracts and free web search

**Files:**

- Modify: `src/lib/search/types.ts`
- Rewrite: `src/lib/search/web-search.ts`
- Modify: `src/lib/search/query-planner.ts`
- Test: `tests/search-web-search.test.ts`
- Test: `tests/search-planner.test.ts`
- Modify: `.env.example`
- Test: `tests/security.test.ts`

**Interfaces:**

- Produces:
  - `type SearchStatus = "ok" | "empty" | "error" | "rate_limited"`.
  - `interface SearchOutcome { status: SearchStatus; sources: NormalizedSource[]; error?: string }`.
  - `interface ProviderContext { signal: AbortSignal; deadline: number }` using an absolute `Date.now()` deadline.
  - `NormalizedSource.extractedText?: string` for Task 5/7 persistence.
  - `parseDuckDuckGoHtml(html: string, category: SourceCategory): SearchOutcome`.
  - `decodeDuckDuckGoUrl(href: string): string | null`.
  - `searchWeb(query: string, category: SourceCategory, options?: { signal?: AbortSignal; timeoutMs?: number; maxResults?: number }): Promise<SearchOutcome>`.
- Consumes: existing `SourceCategory` and `NormalizedSource`.

- [ ] **Step 1: Replace old provider tests with failing free-search tests**

  Cover a results fixture, entity decoding, `uddg` destination decoding, malformed entries, valid no-results page, bot-verification page, network rejection, HTTP 403 → `error`, HTTP 429 → `rate_limited`, SEARXNG JSON parsing, SEARXNG failure falling back to DuckDuckGo, and valid SEARXNG `empty` not being treated as a network failure. Assert no outgoing request contains Tavily/Ollama endpoints or keys. Update planner/security tests to reject old prompt/env names and accept optional `SEARXNG_BASE_URL`, `BPS_API_KEY`, and `OPENALEX_API_KEY`.

- [ ] **Step 2: Run the suite and verify RED**

  Run: `npm test`.
  Expected: failures on missing status contracts/parser/SEARXNG behavior and old env assertions; no old test is skipped.

- [ ] **Step 3: Implement status types and free-search adapter**

  Add the contracts above. In `web-search.ts`, use SEARXNG `/search?format=json` first only when configured, then DuckDuckGo HTML on error/rate limit. Use a normal browser `User-Agent`, defensive small HTML parsing, entity decoding, and `uddg` extraction. Map valid zero results to `empty`; 403/bot/network/invalid responses to `error`; 429 to `rate_limited`. Respect caller abort/deadline and `maxResults`. Remove all Tavily/Ollama builders, parsers, and endpoint code. Remove the Tavily label from the planner prompt and old keys from `.env.example`; document `SEARXNG_BASE_URL` as optional.

- [ ] **Step 4: Run tests and inspect removal**

  Run: `npm test` and `rg -n "Tavily|TAVILY|Ollama|OLLAMA|Jina|JINA" src tests .env.example`.
  Expected: tests PASS; search returns no application/test/env references. Historical design documents are not application code and need no destructive rewrite.

- [ ] **Step 5: Commit**

  ```bash
  git add src/lib/search/types.ts src/lib/search/web-search.ts src/lib/search/query-planner.ts tests/search-web-search.test.ts tests/search-planner.test.ts tests/security.test.ts .env.example
  git commit -m "feat(search): ganti web search berkey dengan fallback gratis"
  ```

### Task 2: Academic limits and keyless OpenAlex

**Files:**

- Modify: `src/lib/search/academic.ts`
- Modify: `src/lib/academic/source-search.ts`
- Modify: `src/app/api/references/search/route.ts`
- Test: `tests/search-academic-router.test.ts`
- Test: `tests/source-search.test.ts`

**Interfaces:**

- Produces:
  - `searchAcademic(keywords: string, options?: { minYear?: number; language?: string; limit?: number; signal?: AbortSignal; timeoutMs?: number }): Promise<SearchOutcome>`.
  - `searchAcademicViaRouter(keywords: string, options?: { minYear?: number; language?: string; limit?: number }): Promise<NormalizedSource[]>`; this compatibility wrapper passes `academicLimit` to Task 6.
- Consumes: `SearchOutcome`, `ProviderContext`, and the existing OpenAlex/Crossref source search.

- [ ] **Step 1: Write failing limit and keyless tests**

  Assert OpenAlex URL/header behavior without `OPENALEX_API_KEY`, optional key inclusion when present, a clear `User-Agent`, academic default/auto limit 5, and manual limit 10 surviving provider + router normalization. Assert the manual route clamp is 1..10, not 1..20. Preserve existing minYear/language behavior.

- [ ] **Step 2: Run tests and verify RED**

  Run: `npm test`.
  Expected: the 10-source manual case is cut to 5 and/or the new outcome/header assertions fail.

- [ ] **Step 3: Implement academic outcome and bounded limits**

  Pass `limit` through the academic adapter and router options; default to 5 and clamp manual input to 10. Return `ok`/`empty` for valid results and `error` on failed academic transport. Add the explicit OpenAlex `User-Agent`, retain optional API key handling, and accept external abort/deadline so internal 15-second requests cannot exceed Task 6's budget. Keep manual response shape and dedupe unchanged.

- [ ] **Step 4: Run regression tests**

  Run: `npm test`.
  Expected: PASS, including academic auto limit 5, manual limit 10, and existing manual references tests.

- [ ] **Step 5: Commit**

  ```bash
  git add src/lib/search/academic.ts src/lib/academic/source-search.ts src/app/api/references/search/route.ts tests/search-academic-router.test.ts tests/source-search.test.ts
  git commit -m "fix(search): pisahkan limit academic manual dan auto-write"
  ```

### Task 3: Regulation and news free fallbacks

**Files:**

- Modify: `src/lib/search/news.ts`
- Create: `src/lib/search/regulation.ts`
- Test: `tests/search-news.test.ts`
- Create: `tests/search-regulation.test.ts`

**Interfaces:**

- Consumes: `searchWeb()` and `SearchOutcome` from Task 1; `ProviderContext` for cancellation.
- Produces:
  - `searchNews(keywords: string, options?: { limit?: number; signal?: AbortSignal; timeoutMs?: number }): Promise<SearchOutcome>`.
  - `searchRegulation(keywords: string, options?: { limit?: number; signal?: AbortSignal; timeoutMs?: number }): Promise<SearchOutcome>`.

- [ ] **Step 1: Write failing fallback tests**

  News: RSS results avoid web search; RSS failure and valid zero items call web fallback; fallback outcome/status is preserved. Regulation: primary query contains all three required `site:` filters; valid empty triggers exactly one shorter `site:peraturan.bpk.go.id` query; non-empty or error does not trigger the empty-only retry. Include timeout/abort propagation.

- [ ] **Step 2: Run tests and verify RED**

  Run: `npm test`.
  Expected: current news returns arrays/no fallback and regulation module does not exist.

- [ ] **Step 3: Implement both adapters**

  Keep Google News RSS parsing and redirect attribution. On RSS transport failure or zero items, call `searchWeb(keywords, "news", ...)`. Build regulation's primary and single fallback query exactly as specified. Return `SearchOutcome` without converting errors into empty results, and bound all attempts by caller signal/deadline.

- [ ] **Step 4: Run regression tests**

  Run: `npm test`.
  Expected: PASS for old RSS parser cases and new fallback/status cases.

- [ ] **Step 5: Commit**

  ```bash
  git add src/lib/search/news.ts src/lib/search/regulation.ts tests/search-news.test.ts tests/search-regulation.test.ts
  git commit -m "feat(search): tambah fallback gratis news dan regulation"
  ```

### Task 4: BPS and BMKG resilient regional providers

**Files:**

- Modify: `src/lib/search/bps.ts`
- Modify: `src/lib/search/bmkg.ts`
- Test: `tests/search-bps.test.ts`
- Test: `tests/search-bmkg.test.ts`

**Interfaces:**

- Produces:
  - `searchBps(query: string, options?: BpsOptions & { signal?: AbortSignal; timeoutMs?: number }): Promise<SearchOutcome>`.
  - `searchBmkg(query: string, options?: BmkgOptions & { signal?: AbortSignal; timeoutMs?: number }): Promise<SearchOutcome>`.
  - `resolveBmkgRegion(location?: string, regionCode?: string): { name: string; adm4: string } | null`; only map-owned codes are returned.
- Consumes: free `searchWeb()` and optional `BPS_API_KEY`.

- [ ] **Step 1: Write failing regional fallback tests**

  BPS: no key, API failure, rate limit, and valid empty all attempt `site:bps.go.id`; fallback sources have author/source identity `Badan Pusat Statistik (BPS)` and a valid year extracted from title/snippet when present. BMKG: known normalized city names resolve to verified static `adm4`; unknown names and untrusted LLM codes do not call the BMKG API; API failure/empty falls back to `site:bmkg.go.id`. Include representative provincial capitals and major non-capital cities in the map tests.

- [ ] **Step 2: Run tests and verify RED**

  Run: `npm test`.
  Expected: current providers return arrays/empty without fallback and no static region map exists.

- [ ] **Step 3: Implement verified region mapping and fallback outcomes**

  Add the static map using official BMKG region data, covering all provincial capitals and the chosen supported major cities; do not invent missing codes. Normalize location aliases defensively. Preserve `isValidBmkgRegionCode` for format checks but require map membership before automatic endpoint calls. Try keyed BPS first when available, then free web on empty/failure. Try mapped BMKG first, then free web on unknown/empty/failure. Preserve final `error`/`rate_limited` when fallback itself fails.

- [ ] **Step 4: Run regression tests**

  Run: `npm test`.
  Expected: PASS, including old URL/parser tests and new no-key fallback tests.

- [ ] **Step 5: Commit**

  ```bash
  git add src/lib/search/bps.ts src/lib/search/bmkg.ts tests/search-bps.test.ts tests/search-bmkg.test.ts
  git commit -m "feat(search): tambah fallback BPS dan peta wilayah BMKG"
  ```

### Task 5: Safe lightweight page excerpts

**Files:**

- Create: `src/lib/search/webfetch.ts`
- Create: `tests/search-webfetch.test.ts`
- Reuse: `src/lib/server-ssrf.ts`, `src/lib/server-validation.ts`

**Interfaces:**

- Produces:
  - `fetchPageExcerpt(url: string, timeoutMs = 3_000): Promise<string | null>`; `null` means unsafe URL, transport/HTTP failure, timeout, unsupported response, or oversized body.
  - `extractMainText(html: string): string` as a pure parser returning normalized text capped at 2,500 characters.
- Consumes: DNS-aware `assertSafeExternalUrlWithDns()` on every URL/redirect.

- [ ] **Step 1: Write failing security and parser tests**

  Test non-http(s), localhost, IPv4/IPv6 private/loopback/link-local ranges, DNS resolving private, and a public URL redirecting to private. Test at most 3 redirects, timeout abort, `Content-Length` and streamed bodies over 500 KB, non-HTML response, 403, removal of all required tags, entity/whitespace cleanup, and the 2,500-character cap. Use local mocked fetch/DNS seams; do not make tests depend on external sites.

- [ ] **Step 2: Run tests and verify RED**

  Run: `npm test`.
  Expected: module-not-found and all new cases fail without skipping existing tests.

- [ ] **Step 3: Implement bounded manual-fetch reader**

  Validate URL + DNS before each request, use `redirect: "manual"`, allow at most 3 hops, and apply one abort timeout. Require a suitable HTML content type, reject known oversize bodies, read `response.body` in chunks with a 500 KB hard cap, and cancel the reader on excess. Strip `script`, `style`, `noscript`, `nav`, `header`, `footer`, `aside`, and `svg`, then extract/normalize/cap text. Return `null` on every unsafe/failure path; never throw into router result processing.

- [ ] **Step 4: Run security and regression tests**

  Run: `npm test`.
  Expected: PASS, including existing SSRF/security suites and all redirect/size/timeout cases.

- [ ] **Step 5: Commit**

  ```bash
  git add src/lib/search/webfetch.ts tests/search-webfetch.test.ts
  git commit -m "feat(search): tambah pembaca excerpt halaman yang aman"
  ```

### Task 6: Parallel router, cancellation, and excerpt enrichment

**Files:**

- Modify: `src/lib/search/router.ts`
- Test: `tests/search-router.test.ts`
- Modify: `tests/search-academic-router.test.ts`

**Interfaces:**

- Consumes: provider outcomes from Tasks 1–4 and `fetchPageExcerpt()` from Task 5.
- Produces:
  - `type Provider = (category: SearchPlanCategory, context: ProviderContext) => Promise<SearchOutcome>`.
  - `interface CategoryResult extends SearchOutcome { category: SourceCategory; fromCache?: boolean }`.
  - `interface RouterResult { sources: NormalizedSource[]; categories: CategoryResult[] }`.
  - `RouterOptions` with `providerTimeoutMs = 6_000`, `totalBudgetMs = 12_000`, optional absolute `deadline`, `academicLimit = 5`, and injectable `fetchExcerpt` for tests.

- [ ] **Step 1: Write failing concurrency and enrichment tests**

  Use controllable deferred providers to prove up to 3 categories start before any resolves, full `SearchPlanCategory.regionCode` reaches the provider, a fourth category never starts, each signal aborts at min(6s, remaining), and `Promise.allSettled` preserves successful categories after rejection/timeout. Assert per-category statuses, academic 5/manual 10 limits, URL dedupe, and total deadline. Add exactly 2 concurrent excerpt fetches for top eligible non-academic sources with snippets under 200 characters, no academic fetch, no fetch when budget is exhausted, and snippet retention on `null`/403/timeout.

- [ ] **Step 2: Run tests and verify RED**

  Run: `npm test`.
  Expected: current sequential keyword-only array provider contract fails the new tests.

- [ ] **Step 3: Implement the router coordinator**

  Start at most 3 providers together with per-provider `AbortController`, forward full category + signal/deadline, and settle all results. Map exceptions/timeouts to `error`, preserve explicit `rate_limited`, flatten/dedupe/limit successful sources, and return `categories`. After search settles, enrich at most two eligible sources in parallel with `fetchExcerpt(url, min(3_000, remaining))`; write successful text to `source.extractedText`. Clear every timer and avoid detached provider work where the injected fetch honors abort.

- [ ] **Step 4: Run router and full regression tests**

  Run: `npm test`.
  Expected: PASS; tests demonstrate actual concurrency rather than only checking that `Promise.allSettled` appears in source.

- [ ] **Step 5: Commit**

  ```bash
  git add src/lib/search/router.ts tests/search-router.test.ts tests/search-academic-router.test.ts
  git commit -m "perf(search): paralelkan router dengan deadline dan enrichment"
  ```

### Task 7: Status-aware context cache, persistence, and cache SQL

**Files:**

- Modify: `src/lib/search/cache.ts`
- Modify: `src/lib/search/to-reference.ts`
- Modify: `src/app/api/search/context/route.ts`
- Modify: `supabase/migrations/20261211_add_search_cache.sql`
- Modify: `supabase/schema.sql`
- Test: `tests/search-cache.test.ts`
- Test: `tests/search-cache-adapter.test.ts`
- Test: `tests/search-to-reference.test.ts`
- Create: `tests/search-context-cache.test.ts`
- Test: `tests/security.test.ts`

**Interfaces:**

- Consumes: `RouterResult.categories`, `NormalizedSource.extractedText`, and `CategoryResult.fromCache`.
- Produces:
  - `EMPTY_TTL_MS = 2 * 60 * 60 * 1000`.
  - `shouldCacheStatus(status: SearchStatus): boolean`, true only for `ok` and `empty`.
  - Context response retains `{ added, plan, references }` and adds `categories: CategoryResult[]` for status/source-count reporting.

- [ ] **Step 1: Write failing cache and persistence tests**

  Assert `makeCacheRow()` uses 2 hours for empty, existing category TTLs for non-empty, and `shouldCacheStatus()` rejects error/rate limit. Route-level tests cover cached empty array as a hit, shared `normalizeQueryKey`, no provider call on empty hit, `empty` write, no error/rate-limit write, mixed cached/fresh categories, service-role-only writes, and additive category statuses. Assert `sourceToReference()` prefers bounded `extractedText` over snippet and falls back to snippet.

- [ ] **Step 2: Run tests and verify RED**

  Run: `npm test`.
  Expected: current empty arrays are misses, empty rows are not written, TTL remains 6 hours, and excerpt persistence fails.

- [ ] **Step 3: Implement route orchestration and schema sync**

  Start one planner/router deadline, pass cancellation into the planner, and use `normalizeQueryKey` consistently. Treat `cached !== null` as a hit including `[]`; run only misses and merge cached/fresh outcomes. Write `ok`/`empty` through the existing service-role adapter, skip errors/rate limits, dedupe references, and preserve current response fields while adding category statuses. Map full provider plans including region data. Update `sourceToReference` to persist `extractedText || snippet`.

  Merge the complete `search_cache` table/constraint/index/RLS/SELECT policy into `supabase/schema.sql`. In both schema and migration, remove the invalid partial-index predicate `where expires_at > now()`; expiry remains a read-time filter. Keep writes without public INSERT/UPDATE/DELETE policies.

- [ ] **Step 4: Run cache, reference, and full regression tests**

  Run: `npm test`.
  Expected: PASS, including two-request Studio/brainstorming suites and cache adapter service-role assertions.

- [ ] **Step 5: Commit**

  ```bash
  git add src/lib/search/cache.ts src/lib/search/to-reference.ts src/app/api/search/context/route.ts supabase/schema.sql supabase/migrations/20261211_add_search_cache.sql tests/search-cache.test.ts tests/search-cache-adapter.test.ts tests/search-to-reference.test.ts tests/search-context-cache.test.ts tests/security.test.ts
  git commit -m "fix(search): cache hasil kosong dan sinkronkan schema"
  ```

### Task 8: Gemini-only grounding persistence and settings switch

**Files:**

- Modify: `src/lib/account.ts`
- Modify: `src/lib/provider-payload.ts`
- Modify: `src/app/api/account/providers/route.ts`
- Modify: `src/app/dashboard/pengaturan/PengaturanClient.tsx`
- Modify: `supabase/schema.sql`
- Create: `supabase/migrations/20261211_add_enable_grounding.sql`
- Test: `tests/api-providers.test.ts`
- Test: `tests/settings-visual.test.ts`
- Test: `tests/security.test.ts`

**Interfaces:**

- Produces:
  - `ApiProvider.enable_grounding: boolean`, `PublicApiProvider.enable_grounding: boolean`, and provider-row/create/update equivalents.
  - DB column `public.user_api_providers.enable_grounding boolean not null default false`.
- Consumes: existing generic provider PATCH/optimistic UI update; no new endpoint.

- [ ] **Step 1: Write failing payload/UI/schema tests**

  Cover missing create value → false, Gemini true round-trip, invalid non-boolean rejection, non-Gemini true forced false, PATCH changing a grounded Gemini to non-Gemini forcing false, and every CRUD select/serialization carrying the column. UI assertions: one small **Google Search Grounding** switch only on Gemini, default false, short quota explanation, and no legacy **Khusus Browsing Google** switch. SQL assertions cover create definition, idempotent alter, and separate migration.

- [ ] **Step 2: Run tests and verify RED**

  Run: `npm test`.
  Expected: current provider types/payload/UI/SQL lack the new field and behavior.

- [ ] **Step 3: Implement persistence, CRUD, and switch**

  Add the typed field/default and strict boolean validation. Include it in GET/POST/PATCH selects and serialized responses. On writes derive the effective provider type and force false for non-Gemini. Render the accessible switch only for Gemini using existing `updateProvider`; keep it off by default and add the specified one-line optional/quota explanation. Remove the old browsing-provider UI action. Add the column to schema + idempotent alter and create the standalone migration. Leave `.env.example` grounding value empty with a comment explaining that only explicit `false` is the global kill switch.

- [ ] **Step 4: Run provider/settings/security regressions**

  Run: `npm test`.
  Expected: PASS, including encrypted/masked key behavior and no plaintext secret exposure.

- [ ] **Step 5: Commit**

  ```bash
  git add src/lib/account.ts src/lib/provider-payload.ts src/app/api/account/providers/route.ts src/app/dashboard/pengaturan/PengaturanClient.tsx supabase/schema.sql supabase/migrations/20261211_add_enable_grounding.sql tests/api-providers.test.ts tests/settings-visual.test.ts tests/security.test.ts .env.example
  git commit -m "feat(settings): tambah grounding opsional per provider Gemini"
  ```

### Task 9: Non-Gemini priority and truthful grounding execution

**Files:**

- Modify: `src/lib/ai-provider-planner.ts`
- Modify: `src/lib/ai-client.ts`
- Modify: `src/app/api/ai/generate/route.ts`
- Test: `tests/ai-provider-planner.test.ts`
- Test: `tests/security.test.ts`
- Test: `tests/manuscript-engine.test.ts` only if its route/engine contract needs regression adjustment

**Interfaces:**

- Consumes: persisted `enable_grounding` from Task 8.
- Produces:
  - `ProviderCandidate.enable_grounding: boolean` and `PlannedCandidate.{providerId, enableGrounding}`.
  - Effective execution grounding = request allows it **and** selected candidate is Gemini **and** candidate flag is true **and** `ENABLE_GEMINI_GROUNDING !== "false"`.

- [ ] **Step 1: Write failing priority/execution/fallback tests**

  Assert non-Gemini priority is unchanged with `useGoogleSearch=true`, grounded Gemini present, or legacy `browsing_provider_id` set. Assert grounding flag follows the selected row/model and env fallback is false. Verify non-Gemini never receives/claims grounding, global false suppresses tools centrally, and only selected Gemini + true sends `tools: [{ googleSearch: {} }]`. Quota/429/unsupported-tool retries exactly once on the same model without tools; unrelated errors rotate normally; inner+outer logic cannot double retry. Successful ungrounded retry and non-Gemini responses always report `groundingUsed:false`.

- [ ] **Step 2: Run tests and verify RED**

  Run: `npm test`.
  Expected: existing Gemini-first grounded ordering and inaccurate grounding status fail the new assertions.

- [ ] **Step 3: Implement planner propagation and central execution gate**

  Sort non-Gemini first by existing priority regardless of grounding/browsing legacy flags; preserve stable fallback and dedupe. Carry row ID/flag into each planned candidate and default missing DB values to false. In `runAiGeneration`, compute effective grounding per actual candidate and enforce the global kill switch. Keep OpenAI-compatible calls ungrounded. Consolidate Gemini quota/unsupported-tool fallback into one same-model retry and preserve truthful status/notices.

  Remove preliminary Gemini search and duplicate inline academic search from generate route. Studio request 1 remains `/api/search/context`; request 2 writes using stored references. A writing request may ask for candidate grounding, but it cannot reorder the planner. Ensure global false covers every generate-route path.

- [ ] **Step 4: Run AI and Studio regression tests**

  Run: `npm test`.
  Expected: PASS, including non-Gemini priority, same-model fallback, two-request Studio, brainstorming, and reference dedupe tests.

- [ ] **Step 5: Commit**

  ```bash
  git add src/lib/ai-provider-planner.ts src/lib/ai-client.ts src/app/api/ai/generate/route.ts tests/ai-provider-planner.test.ts tests/security.test.ts tests/manuscript-engine.test.ts
  git commit -m "fix(ai): grounding Gemini tanpa menggeser provider utama"
  ```

### Task 10: Cleanup, static checks, build, and live HTTP verification

**Files:**

- Modify: only files identified by final lint/type/build failures or stale removed-provider references.
- Modify: `docs/superpowers/specs/2026-12-11-free-context-search-refactor-design.md` status/verification notes if needed.
- Modify: `docs/superpowers/plans/2026-12-11-free-context-search-refactor-plan.md` checkboxes/results as execution proceeds.

**Interfaces:**

- Consumes: all previous tasks.
- Produces: reproducible verification output and a five-scenario HTTP result table; no production auth bypass or test-only search behavior.

- [ ] **Step 1: Add final cleanup/regression assertions before fixing lint**

  Add or update tests for any remaining removed env/provider references and the nine baseline `unused-vars` warnings. Run `npm run lint` first to capture the actual warning locations. Write focused regression tests only where a warned variable represents a real bug; otherwise delete dead code/imports rather than adding suppression comments.

- [ ] **Step 2: Run removal scan and all static checks**

  Run:

  ```bash
  rg -n "Tavily|TAVILY|Ollama|OLLAMA|Jina|JINA" src tests .env.example supabase
  npm run typecheck
  npm run lint
  ```

  Expected: no removed-provider references in scanned active scope; typecheck 0 errors; lint 0 errors and 0 warnings.

- [ ] **Step 3: Run full tests and production build**

  Run: `npm test` then `npm run build`.
  Expected: all tests pass with 0 failures; Next.js production build completes successfully. Read `node_modules/next/dist/docs/` relevant route/config guidance before changing any Next.js API if build reveals a version-specific issue.

- [ ] **Step 4: Execute five local HTTP scenarios with empty search keys**

  Start the built/dev server with `TAVILY_API_KEY`, `OLLAMA_API_KEY`, `BPS_API_KEY`, and `OPENALEX_API_KEY` empty (the removed two must also be absent from code), using available local auth/Supabase configuration without printing secrets or weakening `withAuth`. POST to `/api/search/context` for academic, news, regulation, BPS, and BMKG topics. Record HTTP status, wall-clock duration ms, per-category status/source count, and a short real `extracted_text` excerpt where webfetch succeeds. Repeat one empty scenario to demonstrate 2-hour cache behavior when service role is configured.

- [ ] **Step 5: Verify results honestly and commit**

  Confirm requests stay within the server planner + router + webfetch 12-second budget even if total HTTP/database time differs. Report third-party 403/timeouts/empty results exactly as observed; lack of external access is not a code-test pass. Save the result table in the design document or final handoff, review `git diff --check` and `git status`, then commit only verification/documentation/cleanup changes.

  ```bash
  git diff --check
  git status --short
  git add -A
  git commit -m "chore(search): bersihkan lint dan dokumentasikan verifikasi"
  ```

## Final Acceptance Checklist

- [ ] Manual academic search returns up to 10 sources; auto-write remains capped at 5.
- [ ] `BPS_API_KEY` and `OPENALEX_API_KEY` remain optional.
- [ ] BMKG uses the verified static `adm4` map before free web fallback.
- [ ] Gemini switch defaults false, non-Gemini stays primary, and env false is a real global kill switch.
- [ ] Webfetch text reaches `project_references.extracted_text`; failures preserve snippets.
- [ ] Router runs in parallel with real cancellation, distinct statuses, and bounded enrichment.
- [ ] Empty cache TTL is 2 hours; error/rate-limit outcomes are not cached; service role remains the writer.
- [ ] Schema + migrations are complete/idempotent and cache index SQL is valid PostgreSQL.
- [ ] No Tavily/Ollama/Jina code, env, or tests remain.
- [ ] `npm test`, typecheck, lint (0 warnings), and build pass.
- [ ] Five local HTTP results include status, duration, source counts, and real excerpt samples or explicit failure/empty observations.
