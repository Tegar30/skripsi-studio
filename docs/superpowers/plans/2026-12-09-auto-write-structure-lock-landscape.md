# Auto-Write Structure, Lock Semantics, and Landscape Tables — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Auto-write preserves H3/H4 hierarchy, never changes structure or content under a locked sub-bab, and exports wide tables on their own landscape DOCX pages.

**Architecture:** Pure logic first: heading split with relative `depth`, a generated-subtree builder plus lock helpers in `chapter-tree.ts`, and a line-based landscape segmenter in a new `landscape-segments.ts`. Then wire them: `rich-text` carries a `[LANDSCAPE]` marker as `data-landscape` on the table, TipTap preserves the attribute, `exportDocx` turns segments into portrait/landscape sections, and `useAiGeneration` writes a tree two-phase (collect text, then materialize+renumber once).

**Tech Stack:** TypeScript, Next.js, TipTap/ProseMirror, `docx`, `node:test` + `node:assert/strict` (run via `node tests/run.mjs`).

**Spec:** `docs/superpowers/specs/2026-12-09-auto-write-structure-lock-landscape-design.md`

## Global Constraints

- Backward compatible: old stored content (no `[LANDSCAPE]`, flat `###` children) must read unchanged.
- New pure logic must be unit-testable without a browser or network.
- No new dependencies.
- All existing tests stay green: `npm test`.
- `npm run typecheck` clean, `npm run lint` 0 warnings.
- Sub-chapter levels are clamped to 4; ids remain `1.1` / `1.1.1` / `1.1.1.1`.
- Locked node = structure and its own content frozen; unlocked descendants are still written.

## Review Focus

1. A locked sub-bab must never gain children or have its own content overwritten, while its unlocked descendants are still written.
2. AI output mixing `###` and `####` must produce real nested sub-chapters (level 3 under 2, level 4 under 3) and never exceed level 4.
3. A wide table the AI forgot to mark must still export landscape (header columns > 8), and a normal table must stay portrait.
4. `[LANDSCAPE]` must survive an editor edit round-trip (`academicTextToHtml` → TipTap → `domToAcademicText`) so export stays landscape.
5. Content with no marker and no table must export byte-for-byte the same paragraph sequence, with page numbering not restarted by a section split.

---

### Task 1: Relative heading depth in `splitGeneratedSubsections`

**Files:**

- Modify: `src/lib/chapter-tree.ts:400-433`
- Test: `tests/chapter-tree.test.ts`

**Interfaces:**

- Consumes: nothing new.
- Produces: `splitGeneratedSubsections(text)` return keeps `intro` and `subsections`, each entry now `{ title: string; body: string; depth: number }`. `depth` is `headingLevel - minHeadingLevel + 1` computed over subsections with non-empty bodies (`##` and `###` → 1 and 2; two `###` → both 1).

- [ ] **Step 1: Write the failing tests** in `tests/chapter-tree.test.ts`

```ts
test("splitGeneratedSubsections: depth relatif terhadap heading terdangkal", () => {
  const result = splitGeneratedSubsections(
    "intro\n\n### A\nisi a\n\n#### A1\nisi a1\n\n### B\nisi b\n"
  );
  assert.ok(result);
  assert.deepEqual(
    result.subsections.map((s) => [s.title, s.depth]),
    [
      ["A", 1],
      ["A1", 2],
      ["B", 1],
    ]
  );
});

test("splitGeneratedSubsections: semua heading sama dalam -> depth 1", () => {
  const result = splitGeneratedSubsections("### A\nisi a\n\n### B\nisi b\n");
  assert.ok(result);
  assert.deepEqual(
    result.subsections.map((s) => s.depth),
    [1, 1]
  );
});
```

- [ ] **Step 2: Run to verify failure**

Run: `npm test 2>&1 | grep -A3 "depth relatif"`
Expected: FAIL (actual `undefined` vs `1`).

- [ ] **Step 3: Implement depth**

In `splitGeneratedSubsections`, capture the heading level (`match[0].split(" ")[0].length` or `match[0].match(/^#+/)?.[0].length`) on each pushed subsection. After filtering to `valid`, compute `minLevel = Math.min(...levels)` and set `depth: level - minLevel + 1`.

- [ ] **Step 4: Run tests**

Run: `npm test`
Expected: PASS, previous 143+ tests still green.

- [ ] **Step 5: Commit**

```bash
git add src/lib/chapter-tree.ts tests/chapter-tree.test.ts
git commit -m "feat(chapter-tree): track relative heading depth when splitting AI output"
```

---

### Task 2: Lock helpers, direct-children helper, generated subtree builder

**Files:**

- Modify: `src/lib/chapter-tree.ts` (append after `splitGeneratedSubsections`)
- Modify: `src/lib/project-store.ts:242-254` (re-export new names)
- Test: `tests/chapter-tree.test.ts`

**Interfaces:**

- Consumes: `SubChapter`, `subchapterLevel` (Task 1 not required).
- Produces:
  - `isSubchapterLocked(sub?: SubChapter | null): boolean` — true iff `sub?.locked === true`.
  - `canSpawnChildren(sub: SubChapter): boolean` — `!isSubchapterLocked(sub) && subchapterLevel(sub) < 4`.
  - `directChildSubchapters(subchapters: SubChapter[], parentId: string): SubChapter[]` — enabled children with `parent_id === parentId`, sorted by `order`.
  - `buildGeneratedSubchapters(params: { parentId: string; parentLevel: number; subsections: Array<{ title: string; body: string; depth: number }>; orderStart: number; seed: string }): { subchapters: SubChapter[]; bodies: Record<string, string> }` — temp ids `${parentId}.__auto_${seed}_${index}`, `level = Math.min(parentLevel + depth, 4)`, parent = nearest shallower kept depth (else `parentId`), `order` = 1-based index among siblings (first sibling of `parentId` starts at `orderStart + 1`), `enabled: true`, `locked: false`; `bodies` maps temp id → body.

- [ ] **Step 1: Write the failing tests**

```ts
import {
  buildGeneratedSubchapters,
  canSpawnChildren,
  directChildSubchapters,
  isSubchapterLocked,
} from "@/lib/chapter-tree";

test("lock helpers: locked dan batas level", () => {
  assert.equal(
    isSubchapterLocked({ id: "1.1", title: "A", locked: true }),
    true
  );
  assert.equal(isSubchapterLocked(null), false);
  assert.equal(canSpawnChildren({ id: "1.1", title: "A", level: 2 }), true);
  assert.equal(
    canSpawnChildren({ id: "1.1", title: "A", level: 2, locked: true }),
    false
  );
  assert.equal(canSpawnChildren({ id: "1.1.1", title: "A", level: 4 }), false);
});

test("directChildSubchapters: hanya anak langsung yang enabled, urut order", () => {
  const kids = directChildSubchapters(
    [
      { id: "1.1.2", title: "B", parent_id: "1.1", order: 2 },
      { id: "1.1.1", title: "A", parent_id: "1.1", order: 1 },
      { id: "1.1.1.1", title: "A1", parent_id: "1.1.1", order: 1 },
      { id: "1.1.3", title: "C", parent_id: "1.1", order: 3, enabled: false },
    ],
    "1.1"
  );
  assert.deepEqual(
    kids.map((s) => s.id),
    ["1.1.1", "1.1.2"]
  );
});

test("buildGeneratedSubchapters: rantai parent sesuai depth", () => {
  const { subchapters, bodies } = buildGeneratedSubchapters({
    parentId: "1.1",
    parentLevel: 2,
    orderStart: 0,
    seed: "s",
    subsections: [
      { title: "A", body: "isi a", depth: 1 },
      { title: "A1", body: "isi a1", depth: 2 },
      { title: "B", body: "isi b", depth: 1 },
    ],
  });
  assert.deepEqual(
    subchapters.map((s) => s.level),
    [3, 4, 3]
  );
  assert.equal(subchapters[1].parent_id, subchapters[0].id);
  assert.equal(subchapters[2].parent_id, "1.1");
  assert.equal(bodies[subchapters[1].id], "isi a1");
  assert.equal(subchapters[0].order, 1);
});

test("buildGeneratedSubchapters: level diklamp ke 4", () => {
  const { subchapters } = buildGeneratedSubchapters({
    parentId: "1.1.1",
    parentLevel: 3,
    orderStart: 0,
    seed: "s",
    subsections: [
      { title: "X", body: "x", depth: 1 },
      { title: "Y", body: "y", depth: 2 },
    ],
  });
  assert.deepEqual(
    subchapters.map((s) => s.level),
    [4, 4]
  );
});
```

- [ ] **Step 2: Run to verify failure**

Run: `npm test 2>&1 | grep -E "buildGeneratedSubchapters|isSubchapterLocked"`
Expected: FAIL with "not exported" / undefined function.

- [ ] **Step 3: Implement helpers**

`directChildSubchapters` mirrors the filter+sort already used inside `collectDescendantSubchapters`. For the builder keep a stack of `{ depth, id }`; pop while `top.depth >= sub.depth`; parent is `top?.id ?? parentId`. Count siblings with a `Map<string, number>`.

- [ ] **Step 4: Run tests**

Run: `npm test`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add src/lib/chapter-tree.ts src/lib/project-store.ts tests/chapter-tree.test.ts
git commit -m "feat(chapter-tree): add lock helpers and generated subtree builder"
```

---

### Task 3: Landscape segmentation (pure)

**Files:**

- Create: `src/lib/landscape-segments.ts`
- Test: `tests/landscape-segments.test.ts`

**Interfaces:**

- Consumes: `CAPTION_LINE` from `@/lib/rich-text` (already exported).
- Produces:
  - `LANDSCAPE_MARKER = "[LANDSCAPE]"`.
  - `type ContentSegment = { landscape: boolean; content: string }`.
  - `segmentChapterContent(content: string): ContentSegment[]` — marker line removed; starts the landscape segment at the marker, extends **upward** to include an immediately preceding non-empty `Tabel`/`Gambar` caption line, and extends **downward** through the first complete Markdown table block plus an immediately following `Sumber:`/`Source:` line. A table block of more than 8 header columns starts a landscape segment even without a marker. Consecutive portrait lines merge; empty segments are dropped; `[]` for empty content.

- [ ] **Step 1: Write failing tests**

```ts
import test from "node:test";
import assert from "node:assert/strict";
import { segmentChapterContent } from "@/lib/landscape-segments";

const wide = (cols: number) =>
  [
    `| ${Array.from({ length: cols }, (_, i) => `K${i + 1}`).join(" | ")} |`,
    `| ${Array.from({ length: cols }, () => "---").join(" | ")} |`,
    `| ${Array.from({ length: cols }, () => "v").join(" | ")} |`,
  ].join("\n");

test("segment: tanpa marker/tabel -> satu segmen portrait utuh", () => {
  const content = "## A\nparagraf\n\nparagraf dua";
  assert.deepEqual(segmentChapterContent(content), [
    { landscape: false, content },
  ]);
});

test("segment: marker di atas caption memindahkan caption+tabel+sumber", () => {
  const content = [
    "Paragraf portrait.",
    "[LANDSCAPE]",
    "Tabel 4.1 Perbandingan",
    wide(3),
    "Sumber: Olahan Peneliti",
    "Paragraf penutup.",
  ].join("\n");
  const segments = segmentChapterContent(content);
  assert.deepEqual(
    segments.map((s) => s.landscape),
    [false, true, false]
  );
  assert.match(segments[1].content, /Tabel 4\.1/);
  assert.match(segments[1].content, /Sumber: Olahan Peneliti/);
  assert.ok(!segments[1].content.includes("[LANDSCAPE]"));
  assert.equal(segments[0].content, "Paragraf portrait.");
});

test("segment: marker tepat di atas tabel menarik caption sebelumnya", () => {
  const content = ["Tabel 4.2 X", "[LANDSCAPE]", wide(3)].join("\n");
  const segments = segmentChapterContent(content);
  assert.equal(segments.length, 1);
  assert.equal(segments[0].landscape, true);
  assert.match(segments[0].content, /^Tabel 4\.2 X/);
});

test("segment: safety net kolom > 8 jadi landscape tanpa marker", () => {
  const segments = segmentChapterContent(`Intro.\n${wide(9)}`);
  assert.deepEqual(
    segments.map((s) => s.landscape),
    [false, true]
  );
});

test("segment: 8 kolom tetap portrait", () => {
  const segments = segmentChapterContent(wide(8));
  assert.deepEqual(
    segments.map((s) => s.landscape),
    [false]
  );
});
```

- [ ] **Step 2: Run to verify failure**

Run: `npm test 2>&1 | grep "segment:"`
Expected: FAIL, module not found.

- [ ] **Step 3: Implement**

Single pass over trimmed lines with a `landscapeStart` index buffer. Table block detection: consecutive `/^\|.*\|$/`. Header column count: split the first row on `|` minus edge empties. When closing a landscape segment, also consume a following `Sumber:`/`Source:` line. Guard against a marker with no table following: fall back to the next non-empty line only.

- [ ] **Step 4: Run tests**

Run: `npm test`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add src/lib/landscape-segments.ts tests/landscape-segments.test.ts
git commit -m "feat(landscape): add pure chapter content segmentation"
```

---

### Task 4: `[LANDSCAPE]` marker in the text ↔ HTML bridge

**Files:**

- Modify: `src/lib/rich-text.ts` (marker handling in `academicTextToHtml`, `blockToText`, table serialization)
- Test: `tests/rich-text.test.ts`

**Interfaces:**

- Consumes: `CAPTION_LINE`, `TABLE_ROW` (already local).
- Produces:
  - `withLandscapeMarker(tableText: string, landscape: boolean): string` — prefixes `[LANDSCAPE]\n` when landscape.
  - `academicTextToHtml` sets `data-landscape="true"` on the next rendered table when a `[LANDSCAPE]` line appears before it (blank lines and a caption paragraph may sit between).
  - `blockToText` for `table` returns `withLandscapeMarker(...)` when `el.getAttribute("data-landscape") === "true"`.

- [ ] **Step 1: Write failing tests**

```ts
test("academicTextToHtml: [LANDSCAPE] menandai tabel berikutnya", () => {
  const html = academicTextToHtml(
    ["[LANDSCAPE]", "Tabel 4.1 X", "| A | B |", "|---|---|", "| 1 | 2 |"].join(
      "\n"
    )
  );
  assert.match(html, /<table[^>]*data-landscape="true"/);
  assert.ok(!html.includes("[LANDSCAPE]"));
  assert.match(html, /Tabel 4\.1 X/);
});

test("academicTextToHtml: tabel tanpa marker tidak berubah", () => {
  const html = academicTextToHtml("| A | B |\n|---|---|\n| 1 | 2 |");
  assert.ok(!html.includes("data-landscape"));
});

test("withLandscapeMarker: bolak-balik marker", () => {
  assert.equal(withLandscapeMarker("| A |", true), "[LANDSCAPE]\n| A |");
  assert.equal(withLandscapeMarker("| A |", false), "| A |");
});
```

- [ ] **Step 2: Run to verify failure**

Run: `npm test 2>&1 | grep "data-landscape"`
Expected: FAIL.

- [ ] **Step 3: Implement**

Keep a `landscapePending` boolean in `academicTextToHtml`; set it on a `[LANDSCAPE]` line and consume it when `tableToHtml` runs. Extend `tableToHtml(rows, landscape)` with the attribute. In `blockToText` reuse `withLandscapeMarker`.

- [ ] **Step 4: Run tests**

Run: `npm test`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add src/lib/rich-text.ts tests/rich-text.test.ts
git commit -m "feat(rich-text): preserve [LANDSCAPE] marker through HTML bridge"
```

---

### Task 5: Keep the landscape attribute alive in TipTap

**Files:**

- Modify: `src/components/studio/word-editor-extensions.tsx`
- Modify: `src/components/studio/WordEditor.tsx:239-249` and the read-only table classes at `:2033`

**Interfaces:**

- Consumes: `@tiptap/extension-table`.
- Produces: `AcademicTable` (exported) — `Table.extend` adding `landscape: { default: false, parseHTML: el => el.hasAttribute("data-landscape"), renderHTML: attrs => attrs.landscape ? { "data-landscape": "true" } : {} }`.

- [ ] **Step 1: Implement extension** in `word-editor-extensions.tsx` as above.

- [ ] **Step 2: Use it** in `WordEditor.tsx`: replace `Table.configure({ resizable: true })` with `AcademicTable.configure({ resizable: true })`.

- [ ] **Step 3: Add landscape overflow styling** to both the editable and read-only class strings: `[&_.tableWrapper]:overflow-x-auto [&_table[data-landscape]]:min-w-[820px]`.

- [ ] **Step 4: Verify**

Run: `npm run typecheck && npm run lint && npm test`
Expected: typecheck silent, 0 lint warnings, tests PASS.

Manual check: insert `[LANDSCAPE]` + a wide Markdown table via paste, edit a cell, then `npm run dev` export path is covered in Task 6.

- [ ] **Step 5: Commit**

```bash
git add src/components/studio/word-editor-extensions.tsx src/components/studio/WordEditor.tsx
git commit -m "feat(editor): keep data-landscape attribute on tables"
```

---

### Task 6: Chapter sections split into portrait/landscape DOCX sections

**Files:**

- Modify: `src/lib/exportDocx.ts:805-902`
- Test: `tests/export-docx.test.ts`

**Interfaces:**

- Consumes: `segmentChapterContent` from Task 3.
- Produces:
  - `landscapePageSize(landscape: boolean, width: number, height: number): { width: number; height: number }` (exported; swaps only when landscape).
  - Chapter body is emitted as one `ISectionOptions` per segment. The chapter's first segment keeps `headerParagraph`, `titlePage`, and `pageNumbers.start` (only for chapter index 0); later segments omit the heading and `start`, keep the same headers/footers, and use swapped page size. Margins stay as configured.

- [ ] **Step 1: Write failing test**

```ts
import { landscapePageSize } from "@/lib/exportDocx";

test("landscapePageSize menukar lebar dan tinggi hanya saat landscape", () => {
  assert.deepEqual(landscapePageSize(false, 11906, 16838), {
    width: 11906,
    height: 16838,
  });
  assert.deepEqual(landscapePageSize(true, 11906, 16838), {
    width: 16838,
    height: 11906,
  });
});
```

- [ ] **Step 2: Run to verify failure**

Run: `npm test 2>&1 | grep landscapePageSize`
Expected: FAIL, not exported.

- [ ] **Step 3: Implement section split**

Inside `buildDocxDocument`, change the `chapterSections` construction from `map` to `flatMap` over `segmentChapterContent(chapter.content ?? "")` (fallback to one portrait segment for empty content). Build headers/footers once per chapter as today. Use `landscapePageSize(segment.landscape, paperWidth, paperHeight)`.

- [ ] **Step 4: Run tests**

Run: `npm test`
Expected: PASS including the existing Packer smoke tests.

- [ ] **Step 5: Commit**

```bash
git add src/lib/exportDocx.ts tests/export-docx.test.ts
git commit -m "feat(docx): export marked tables on separate landscape sections"
```

---

### Task 7: Tell the AI when to emit the marker

**Files:**

- Modify: `src/lib/writing-rules.ts:64-65`
- Test: `tests/writing-rules.test.ts`

**Interfaces:**

- Consumes: nothing.
- Produces: `TABLE_EXCEPTION` also instructs: when a table has many columns or is wider than the portrait print area, put `[LANDSCAPE]` on its own line immediately above the table caption (or above the table when it has no caption).

- [ ] **Step 1: Write failing test**

```ts
import { TABLE_EXCEPTION } from "@/lib/writing-rules";

test("TABLE_EXCEPTION memuat instruksi [LANDSCAPE]", () => {
  assert.match(TABLE_EXCEPTION, /\[LANDSCAPE\]/);
});
```

- [ ] **Step 2: Run to verify failure**

Run: `npm test 2>&1 | grep "instruksi \[LANDSCAPE\]"`
Expected: FAIL.

- [ ] **Step 3: Extend the constant** with the instruction sentence (exact wording is yours; must contain `[LANDSCAPE]` and say "di atas caption").

- [ ] **Step 4: Run tests**

Run: `npm test`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add src/lib/writing-rules.ts tests/writing-rules.test.ts
git commit -m "feat(prompt): ask AI to mark wide tables as landscape"
```

---

### Task 8: Auto-write honors locks without stopping unlocked descendants

**Files:**

- Modify: `src/app/(studio)/dashboard/studio/[projectId]/hooks/useAiGeneration.ts:142-273`
- Modify: `src/app/(studio)/dashboard/studio/[projectId]/StudioClient.tsx:755-768`

**Interfaces:**

- Consumes: `isSubchapterLocked` (Task 2).
- Produces: behavior only. `handleAutoWrite` no longer returns early on `sectionLocked`; instead:
  - `activeChapter.is_locked` still aborts (chapter-level lock unchanged).
  - Locked target with **no** descendants: no AI call, notice "Bagian terkunci: tidak ada turunan untuk ditulis."
  - Locked target **with** descendants: skip the intro write, run the existing descendant loop (already skips `child.locked`, loading existing text for context).
  - Unlocked target: unchanged.
  - Spawning new children is skipped whenever the target is locked.
- The `Tulis Otomatis` button is enabled on a locked sub-bab; label shows "Tulis Turunan (terkunci)" while `sectionLocked`.

- [ ] **Step 1: Modify the hook** per the rules above; use `isSubchapterLocked(activeSubchapter)` for the target check.

- [ ] **Step 2: Modify the button**

Replace `disabled={aiLoading || sectionLocked}` with `disabled={aiLoading}`; keep styling; render `sectionLocked ? "Tulis Turunan (terkunci)" : "Tulis Otomatis"`.

- [ ] **Step 3: Verify**

Run: `npm run typecheck && npm run lint && npm test`
Expected: clean, PASS.

Manual: lock a child, unlock the parent, run auto-write → child content unchanged, other children written. Lock a parent with unlocked children → children written, parent unchanged.

- [ ] **Step 4: Commit**

```bash
git add "src/app/(studio)/dashboard/studio/[projectId]/hooks/useAiGeneration.ts" "src/app/(studio)/dashboard/studio/[projectId]/StudioClient.tsx"
git commit -m "feat(auto-write): write unlocked descendants of locked subchapters"
```

---

### Task 9: Auto-write materializes H3/H4 subtrees in one renumber pass

**Files:**

- Modify: `src/app/(studio)/dashboard/studio/[projectId]/hooks/useAiGeneration.ts:152-273`

**Interfaces:**

- Consumes: `buildGeneratedSubchapters`, `canSpawnChildren`, `directChildSubchapters`, `subchapterLevel` (Task 2), `splitGeneratedSubsections(...).subsections[].depth` (Task 1).
- Produces: local `generateSubtree(sub: SubChapter, prevText: string): Promise<string>` in the hook, plus a module-level collector for spawn records:
  - Phase 1 (collect): walk the target subtree depth-first. For each unlocked node: no children → call AI; if `split` and `canSpawnChildren(node)`, record `{ parentId, parentLevel, subsections, orderStart }` and use `split.intro` as the node text; else use the raw text. With children → write the short intro (existing prompt) and recurse via `directChildSubchapters`. Locked node → skip its own text, recurse its unlocked children. Returns the last written text.
  - Phase 2 (materialize): build temp children per record, append to `activeChapter.subchapters`, run `renumberChapterSubchapters` once, remap collected text keys through `idMap`, save each text, then `setChapters` + `saveProject` + `mergeChapterContent`.

- [ ] **Step 1: Implement the two-phase walk** replacing the `descendants.length === 0` special case and the flat `else` branch, exposing it as `generateSubtree`. `prevText` remains the sequential context passed between generated sections.

- [ ] **Step 2: Verify hierarchy** with a temporary script against `buildGeneratedSubchapters` + `renumberChapterSubchapters` for output containing `###`/`####`; confirm resulting ids `1.1.1` and `1.1.1.1`. Delete the script.

- [ ] **Step 3: Run checks**

Run: `npm run typecheck && npm run lint && npm test`
Expected: clean, PASS.

- [ ] **Step 4: Commit**

```bash
git add "src/app/(studio)/dashboard/studio/[projectId]/hooks/useAiGeneration.ts"
git commit -m "feat(auto-write): create nested H3/H4 subchapters from AI headings"
```

---

### Task 10: `Tulis Satu Bab` uses the same subtree materialization

**Files:**

- Modify: `src/app/(studio)/dashboard/studio/[projectId]/hooks/useAiGeneration.ts:275-396`

**Interfaces:**

- Consumes: the collect/materialize logic from Task 9, `directChildSubchapters`, `canSpawnChildren`, `splitGeneratedSubsections`.
- Produces: local `generateSubtree(sub: SubChapter, prevText: string): Promise<string>` in the hook — returns the last written text; used by both handlers. Chapter-wide write spawns missing nested sub-chapters for unlocked subs and never writes a locked sub's content or adds children under it.

- [ ] **Step 1: Extract `generateSubtree`** from Task 9's inline walk (same signature: `(sub, prevText) => Promise<string>`) and call it from `handleWriteChapter` for each writable level-2 sub-tree. Keep the existing progress text, `prevText` chaining, and the `setContent`/`setHtml` update when the active sub-bab was written.

- [ ] **Step 2: Run checks**

Run: `npm run typecheck && npm run lint && npm test`
Expected: clean, PASS.

- [ ] **Step 3: Manual verification**

`npm run dev` → open a project → "Tulis Satu Bab" on a chapter whose AI output has `###`/`####`; confirm the sidebar shows nested level 3/4 children, numbering is `x.y.z`, and a locked child's content did not change.

- [ ] **Step 4: Commit**

```bash
git add "src/app/(studio)/dashboard/studio/[projectId]/hooks/useAiGeneration.ts"
git commit -m "feat(auto-write): share nested-subchapter generation with chapter write"
```

---

## Self-review notes

- Spec sections covered: lock semantics (Tasks 8-10), H3/H4 hierarchy (Tasks 1, 2, 9, 10), landscape marker + export (Tasks 3-7), editor fidelity (Task 5).
- Deliberate simplifications: `####` with no `###` maps to depth 1 (level 3) because depth is relative to the shallowest heading — no special case needed. Margins are not swapped for landscape sections; only page dimensions swap.
- Not asserted by tests (needs a zip reader): the literal `w:orient="landscape"` XML. Covered instead by `landscapePageSize` plus the Packer smoke test and a manual export check in Task 6/Step 4.
