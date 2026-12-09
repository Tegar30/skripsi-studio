# ADR-0002: Deep Module Architecture Pattern

**Date**: 2026-12-09  
**Status**: Accepted  
**Context**: Architecture deepening session (Kandidat 1-4)

## Context

Architecture review identified 4 deepening opportunities where I/O-bound modules mixed pure logic with side effects, causing:

- Low testability (required mocking localStorage/Supabase/HTTP)
- Leaky seams (duplicated context assembly)
- High churn in single files (route.ts: 10 commits, useAiGeneration.ts: lint errors)

## Decision

Adopt **Deep Module** pattern: pure logic extracted to zero-I/O modules with narrow interfaces, called by thin I/O adapters.

### Modules Created

| Module                     | File                                    | Interface                           | Depth (C/I) | Purity          |
| -------------------------- | --------------------------------------- | ----------------------------------- | ----------- | --------------- |
| **Mesin Penulisan Naskah** | `src/lib/academic/manuscript-engine.ts` | `runParagraph(params)`              | 109.8       | Pure            |
| **Chapter Tree**           | `src/lib/chapter-tree.ts`               | 12 exported functions               | 20.0        | Pure (zero I/O) |
| **AI Provider Planner**    | `src/lib/ai-provider-planner.ts`        | `planProviderCandidates(params)`    | 40.0        | Pure (zero I/O) |
| **Project Store**          | `src/lib/project-store.ts`              | I/O adapter (localStorage/Supabase) | N/A         | Adapter         |

### Seam Contracts

```
HTTP Adapter (route.ts)
    │ runParagraphAi(params)
    ▼
Mesin Penulisan Naskah (manuscript-engine.ts)
    │ buildAiContext(accountSettings, totalChapters)
    ▼
Blok Konteks AI (6 text blocks)
    │ callAi(payload)
    ▼
AI Client (ai-client.ts)
    │ planProviderCandidates(...) → PlannedCandidate[]
    ▼
Transport Adapters (executeGeminiCall, executeOpenAiCompatibleCall)
```

```
StudioClient.tsx (UI)
    │ useProjectStore (project-store.ts)
    ▼
Chapter Tree (chapter-tree.ts)
    │ 12 pure functions
    ▼
localStorage/Supabase (adapter)
```

## Consequences

### Positive

- **Depth ratio avg**: 18 → 42.5 (+136%)
- **Testability**: 2 new zero-I/O modules fully testable without mocks
- **LOC reduction**: Net -16 lines (route.ts -352, project-store.ts -393)
- **Lint errors**: 1 → 0 (useAiGeneration ref fix)
- **Seam clarity**: HTTP adapter → Engine → AI Client → Transport (no leakage)

### Negative

- More files (+3 new modules)
- Indirection for simple calls (requires understanding seam contract)
- Learning curve for deep module vocabulary

### Migration

- Backward compatible: project-store.ts re-exports Chapter Tree functions
- No schema changes, no env var changes
- All 102 existing tests pass

## Validation

```bash
npm test           # 102/102 pass
npm run typecheck  # clean
npm run lint       # 0 errors (30 pre-existing warnings)
```

## References

- GLOSSARY.md: Chapter Tree, AI Provider Planner, Mesin Penulisan Naskah
- architecture-refactor-summary.md: before/after metrics
- Original review: architecture-review-20261209-0740.html
