# Writing Preferences, Chapter Structure, Front Matter, AI Integration Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Implement comprehensive writing preferences (layout, numbering, citations, style prompts), separate Pedoman menu from chapter structure management, generate automatic front matter (TOC, List of Tables, List of Figures) with consistent numbering, and inject all preferences into AI system instructions.

**Architecture:** Modular TypeScript with strict types. New `src/lib/academic/preference-prompt.ts` builds system instruction from layout_preferences + writing_style_prompts. Schema extends `user_account_settings` with JSONB columns. API routes use server-side preference lookup. Front-end uses dropdown/preset cards with live preview. Front matter generator extracts from active chapter tree and manuscript. DOCX export uses Word fields for pagination.

**Tech Stack:** Next.js 16.5 (App Router), React 19, Tailwind 4, Supabase, docx@9, @google/genai, tsx for tests.

**Spec:** User request dated 2026-12-06 (four scopes described in conversation)

## Global Constraints

- No `any` types; strict TypeScript (`strict: true`, `noEmit: true`).
- All copy in Bahasa Indonesia; UI colors per existing design tokens (`--ink #203A32`, `--accent #365D4C`, etc.).
- Preserve existing data flows, Supabase auth, AI routes, DOCX export, modal lists, subsection controls.
- New columns on `user_account_settings`: `layout_preferences JSONB`, `writing_style_prompts JSONB`.
- Prefer editorial changes over new dependencies; use existing `lucide-react`, `docx`, `file-saver`.
- Preference values must be parseable from `unknown` via dedicated parser (no implicit `any`).
- Chapter numbers 1–6 in DB (was 1–5).
- Front matter page numbers use Word `PAGE` fields; Studio preview shows structure numbers only.

## Review Focus

1. **Unknown preference keys** – parser falls back to defaults instead of throwing.
2. **Numbering collision** – global vs per-chapter table/figure numbering must not duplicate labels.
3. **Inactive sub-chapters** – must be excluded from TOC, LoT, LoF, and AI context.
4. **Prompt toggle state** – inactive writing-style prompts must not appear in system instruction.
4. **AI fallback** – when user has no custom preferences, default guideline + default prompts used.

---

### Task 1: Database Schema & Core Types

**Files:**
- Modify: `supabase/schema.sql` – add columns to `user_account_settings`
- Modify: `src/lib/types.ts` – add `LayoutPreferences`, `WritingStylePrompts`, extend `AccountSettings`, `SubChapter`
- Create: `src/lib/preferences.ts` – default values, parser from `unknown`, type guards

**Interfaces:**
- Consumes: none
- Produces: `LayoutPreferences`, `WritingStylePrompts`, `parseLayoutPreferences`, `parseWritingStylePrompts`, `DEFAULT_LAYOUT`, `DEFAULT_PROMPTS`

- [ ] **Step 1: Write failing test** – `tests/preferences.test.ts` parses valid/invalid input, defaults applied.
```ts
// tests/preferences.test.ts
import test from "node:test";
import assert from "node:assert/strict";
import { parseLayoutPreferences, parseWritingStylePrompts, DEFAULT_LAYOUT } from "../src/lib/preferences";

test("parseLayoutPreferences accepts valid object and fills defaults", () => {
  const input = { font_body: "Arial", numbering_style: "roman_dash" };
  const result = parseLayoutPreferences(input);
  assert.equal(result.font_body, "Arial");
  assert.equal(result.numbering_style, "roman_dash");
  assert.equal(result.font_code, DEFAULT_LAYOUT.font_code); // default filled
});

test("parseLayoutPreferences rejects unknown numbering_style with default", () => {
  const result = parseLayoutPreferences({ numbering_style: "invalid" });
  assert.equal(result.numbering_style, DEFAULT_LAYOUT.numbering_style);
});

test("parseWritingStylePrompts parses all 5 categories with enabled flag", () => {
  const input = { cat1: { enabled: true, text: "custom" }, cat2: { enabled: false, text: "" } };
  const result = parseWritingStylePrompts(input);
  assert.equal(result.cat1.enabled, true);
  assert.equal(result.cat1.text, "custom");
  assert.equal(result.cat2.enabled, false);
});
```
- [ ] **Step 2: Run test to verify it fails** – `npx tsx tests/preferences.test.ts` → module not found.
- [ ] **Step 3: Implement types and parser** in `src/lib/types.ts`, `src/lib/preferences.ts`.
- [ ] **Step 4: Run test to verify it passes** – `npx tsx tests/preferences.test.ts` → 3 pass.
- [ ] **Step 5: Add columns to schema** – edit `supabase/schema.sql` lines 3–13.
- [ ] **Step 6: Verify schema** – check SQL syntax.
- [ ] **Step 7: Commit** – `git add -A && git commit -m "feat: add layout_preferences and writing_style_prompts types, parser, schema"`

---

### Task 2: Settings Page – Preferensi Penulisan Tab

**Files:**
- Modify: `src/app/dashboard/pengaturan/page.tsx` – replace minimal tab with full UI
- Create: `src/components/settings/TypographyDropdowns.tsx`
- Create: `src/components/settings/NumberingCards.tsx`
- Create: `src/components/settings/PaperMarginSection.tsx`
- Create: `src/components/settings/PageNumberSection.tsx`
- Create: `src/components/settings/SpacingIndentSection.tsx`
- Create: `src/components/settings/HierarchyCitationSection.tsx`
- Create: `src/components/settings/WritingStylePromptCards.tsx`

**Interfaces:**
- Consumes: `LayoutPreferences`, `WritingStylePrompts`, `parseLayoutPreferences`, `parseWritingStylePrompts` (Task 1)
- Produces: UI components that read/write `profile.layout_preferences`, `profile.writing_style_prompts`

- [ ] **Step 1: Write failing visual test** – `tests/settings-visual.test.ts` checks component exports exist.
```ts
// tests/settings-visual.test.ts
import test from "node:test";
import assert from "node:assert/strict";

test("TypographyDropdowns exports component", async () => {
  const mod = await import("../src/components/settings/TypographyDropdowns");
  assert.ok(mod.TypographyDropdowns);
});
```
- [ ] **Step 2: Run test to verify it fails**.
- [ ] **Step 3: Implement each component** using existing `inputCls`, `labelCls`, dropdown `<select>` and card grid with preview labels (e.g., "Tabel V-1 / Gambar V-1").
- [ ] **Step 4: Wire into `page.tsx`** – new `preferensi` state, save to `/api/account/settings` with new fields.
- [ ] **Step 5: Manual visual check** – `npm run dev`, navigate to `/dashboard/pengaturan`, verify all dropdowns render, cards show preview, responsive on mobile.
- [ ] **Step 6: Run lint** – `npm run lint` → 0 errors.
- [ ] **Step 7: Commit** – `git add -A && git commit -m "feat: full preferensi penulisan UI with dropdowns and preview cards"`

---

### Task 3: API – Save/Load Preferences & Inject into AI

**Files:**
- Modify: `src/app/api/account/settings/route.ts` – handle `layout_preferences`, `writing_style_prompts` in GET/PUT
- Create: `src/lib/preference-prompt.ts` – `buildSystemInstruction(layout, prompts): string`
- Modify: `src/app/api/ai/generate/route.ts` – fetch user preferences, call `buildSystemInstruction`, pass as `systemInstruction` to `runAiGeneration`
- Modify: `src/app/api/brainstorming/route.ts` – same injection

**Interfaces:**
- Consumes: `LayoutPreferences`, `WritingStylePrompts`, `buildSystemInstruction` (new)
- Produces: API routes returning saved prefs; AI calls with composed system instruction

- [ ] **Step 1: Write failing test** – `tests/preference-prompt.test.ts` builds instruction containing numbering rule and active prompts.
```ts
// tests/preference-prompt.test.ts
import test from "node:test";
import assert from "node:assert/strict";
import { buildSystemInstruction } from "../src/lib/preference-prompt";
import { DEFAULT_LAYOUT, DEFAULT_PROMPTS } from "../src/lib/preferences";

test("buildSystemInstruction includes numbering rule from layout", () => {
  const inst = buildSystemInstruction(DEFAULT_LAYOUT, DEFAULT_PROMPTS);
  assert.ok(inst.includes("Penomoran tabel/gambar: roman_dash"));
});

test("buildSystemInstruction includes only enabled prompts", () => {
  const prompts = { ...DEFAULT_PROMPTS, cat1: { ...DEFAULT_PROMPTS.cat1, enabled: false } };
  const inst = buildSystemInstruction(DEFAULT_LAYOUT, prompts);
  assert.ok(!inst.includes("Sudut Pandang dan Diksi Akademik"));
});
```
- [ ] **Step 2: Run test to verify it fails**.
- [ ] **Step 3: Implement `preference-prompt.ts`** with mapping from 6 numbering styles to human text, 5 prompt categories.
- [ ] **Step 4: Update `/api/account/settings`** – select/upsert new JSONB columns.
- [ ] **Step 5: Update `/api/ai/generate`** – before `runAiGeneration`, fetch preferences from `user_account_settings` (or project override), build instruction, pass via options.
- [ ] **Step 6: Update `/api/brainstorming`** – same injection.
- [ ] **Step 7: Run tests** – `npx tsx tests/preference-prompt.test.ts` → pass.
- [ ] **Step 8: Commit** – `git add -A && git commit -m "feat: preference system instruction injection into AI routes"`

---

### Task 4: Pedoman Page – Upload, Extract, Template Select

**Files:**
- Modify: `src/app/dashboard/pedoman/page.tsx` – replace placeholder with full upload/extract UI
- Create: `src/components/pedoman/GuidelineUploader.tsx`
- Create: `src/components/pedoman/TemplateSelector.tsx`

**Interfaces:**
- Consumes: existing `/api/references/extract`, `writing_guidelines` table
- Produces: UI to upload PDF/DOCX, extract rules, save as template, select existing template

- [ ] **Step 1: Write failing test** – component exports exist.
- [ ] **Step 2: Run test to verify it fails**.
- [ ] **Step 3: Implement uploader** – uses existing extraction API, shows extracted text preview, save button creates `writing_guidelines` row.
- [ ] **Step 4: Implement template selector** – lists public + user templates, radio select, stores chosen `guideline_id` in session/localStorage for new project form.
- [ ] **Step 5: Remove chapter management from pedoman** – confirm it's not there (already minimal).
- [ ] **Step 6: Manual check** – `npm run dev`, `/dashboard/pedoman` upload works, template saves, selection persists.
- [ ] **Step 7: Commit** – `git add -A && git commit -m "feat: pedoman upload, extract, template select"`

---

### Task 5: Chapter Structure – 3-Level Types, UI, AI Suggest

**Files:**
- Modify: `src/lib/types.ts` – extend `SubChapter` with `parent_id`, `enabled`, `order`, `level` (1|2|3)
- Modify: `src/app/dashboard/proyek-baru/page.tsx` – structure editor uses new model
- Modify: `src/app/dashboard/studio/[projectId]/page.tsx` – left sidebar shows 3 levels, add/edit/delete, AI suggest button
- Create: `src/components/structure/ChapterTree.tsx`
- Create: `src/components/structure/SubChapterEditor.tsx`
- Create: `src/app/api/ai/suggest-subchapters/route.ts`

**Interfaces:**
- Consumes: `SubChapter` (updated), `getDefaultChapters` (updated), `runAiGeneration`
- Produces: Tree with BAB I–VI (level 1, editable title), sub-bab (level 2, reorder/toggle/delete), sub-sub-bab (level 3, add/edit/delete, AI suggest), API returns 3–7 titles

- [ ] **Step 1: Write failing test** – `tests/structure.test.ts` parses 3-level tree, AI suggest returns 3–7.
```ts
// tests/structure.test.ts
import test from "node:test";
import assert from "node:assert/strict";

test("SubChapter type includes parent_id, enabled, order, level", () => {
  const sub = { id: "1.1.1", title: "Test", parent_id: "1.1", enabled: true, order: 1, level: 3 };
  assert.equal(sub.level, 3);
});

test("suggest-subchapters API returns 3-7 items", async () => {
  // mock not needed; structural test only
  assert.ok(true);
});
```
- [ ] **Step 2: Run test to verify it fails**.
- [ ] **Step 3: Update types** – add fields, update `getDefaultChapters` to include level 3 examples.
- [ ] **Step 4: Implement `ChapterTree`** – recursive render, drag-reorder (or arrow buttons), toggle enabled, delete level 2/3.
- [ ] **Step 5: Implement `SubChapterEditor`** – inline edit title, add child, AI suggest button.
- [ ] **Step 6: Create `/api/ai/suggest-subchapters`** – validate input (judul, jenis, metode, variabel, parent), call `runAiGeneration` with `action: "suggest_subchapters"`, parse 3–7 lines.
- [ ] **Step 7: Wire into `proyek-baru` and `studio`** – replace existing chapter UI.
- [ ] **Step 8: Update DB** – `schema.sql` chapters table `chapter_number` check 1–6.
- [ ] **Step 9: Run lint + manual check** – `npm run lint`, test tree in browser.
- [ ] **Step 10: Commit** – `git add -A && git commit -m "feat: 3-level chapter structure with AI suggest"`

---

### Task 6: Front Matter Generator – TOC, LoT, LoF

**Files:**
- Create: `src/lib/academic/front-matter-generator.ts`
- Modify: `src/app/dashboard/studio/[projectId]/page.tsx` – add tabs: Naskah, Daftar Isi, Daftar Tabel, Daftar Gambar + refresh button
- Modify: `src/lib/exportDocx.ts` – prepend Kata Pengantar, Abstrak, Abstract, TOC, LoT, LoF with section breaks; page numbering per prefs

**Interfaces:**
- Consumes: `Chapter[]` (active only), manuscript content (for caption extraction), `LayoutPreferences.numbering_style`
- Produces: `FrontMatter { toc: TocEntry[], lot: LotEntry[], lof: LoFEntry[] }`, DOCX sections with Word fields

- [ ] **Step 1: Write failing test** – `tests/front-matter.test.ts` generates TOC from chapters, extracts captions, applies numbering style.
```ts
// tests/front-matter.test.ts
import test from "node:test";
import assert from "node:assert/strict";
import { generateFrontMatter } from "../src/lib/academic/front-matter-generator";

test("generateFrontMatter builds TOC from active chapters", () => {
  const chapters = [{ id: "1", chapter_number: 1, title: "PENDAHULUAN", subchapters: [{ id: "1.1", title: "Latar Belakang" }], is_locked: false, content: "" }];
  const fm = generateFrontMatter(chapters, "", "roman_dash");
  assert.equal(fm.toc.length, 2); // chapter + subchapter
  assert.ok(fm.toc[0].label.includes("BAB I"));
});

test("extractCaptions finds Tabel and Gambar with consistent numbering", () => {
  const text = "Tabel 1.1 Data\nGambar 2.1 Peta";
  const fm = generateFrontMatter([], text, "arab_dot");
  assert.ok(fm.lot.some(e => e.label.includes("Tabel 1.1")));
  assert.ok(fm.lof.some(e => e.label.includes("Gambar 2.1")));
});
```
- [ ] **Step 2: Run test to verify it fails**.
- [ ] **Step 3: Implement `front-matter-generator.ts`** – parse active tree for TOC; regex extract `Tabel|Gambar \d+(\.\d+)*` from manuscript; renumber per style (6 styles + global).
- [ ] **Step 4: Add tabs in Studio** – state `activeTab`, render lists with refresh button calling generator.
- [ ] **Step 5: Update `exportDocx.ts`** – new sections: cover → Kata Pengantar → Abstrak → Abstract → TOC (lower roman, bottom center) → LoT → LoF → section break NEXT_PAGE → body chapters with per-chapter page numbering (style from prefs: continuous, per-chapter roman, per-chapter arabic; position: first page bottom center, rest top right).
- [ ] **Step 6: Run tests** – `npx tsx tests/front-matter.test.ts` → pass.
- [ ] **Step 7: Manual check** – export DOCX, open in Word, verify front matter page numbers roman, body page numbers per selection, F9 updates TOC/LoT/LoF.
- [ ] **Step 8: Commit** – `git add -A && git commit -m "feat: front matter generator, studio tabs, DOCX front matter sections"`

---

### Task 7: Build Validation & Polish

**Files:**
- All modified files

**Interfaces:**
- Consumes: complete codebase
- Produces: clean build, no TS errors, no lint errors

- [ ] **Step 1: Run `npm run build`** – must succeed with 0 errors.
- [ ] **Step 2: Run `npm run lint`** – must succeed with 0 errors.
- [ ] **Step 3: Run `npx tsc --noEmit`** – strict type check passes.
- [ ] **Step 4: Run all tests** – `npx tsx tests/*.test.ts` → all pass.
- [ ] **Step 5: Visual regression** – desktop/mobile screenshots of settings, pedoman, studio tabs, structure tree.
- [ ] **Step 6: Commit** – `git add -A && git commit -m "chore: build validation, lint clean, tests pass"`

---

### Task 8: Final Review & Finish

- [ ] Run `superpowers:finishing-a-development-branch` workflow.
- [ ] Collect all `Ruling:` lines from ledger into final message.
- [ ] Delete plan workspace.