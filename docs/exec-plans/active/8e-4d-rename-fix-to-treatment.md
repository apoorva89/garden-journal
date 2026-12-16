# Exec plan: 8e-4d — Rename Fix to Treatment

Build plan: docs/BUILD_PLAN.md, phase 8e-4d
Approved:

Rules for this file:

- Sections 1 to 8 are the approved contract. Do not change them without an approved plan change (section 11).
- Sections 9 to 11 are living. Update them as work proceeds.
- Write "None" for any section with nothing to record. Do not invent entries.
- Checklists appear only in section 9.

## 1. Purpose

Use Treatment for a garden intervention so its name leaves the outcome open (D-120). After 8e-4c, align manual and extracted cards with storage while retaining the required Problem link. This touches ARCHITECTURE §§2–5 and preserves §9.

## 2. Scope

### In scope

- Replace the event discriminator with `treatment` in CropEvent and ExtractedEventSchema, derived types and tool schemas, prompt rules and examples, pending reviews, edits and fixtures. Preserve the observation fallback and required open Problem instruction.
- Rename the indexed lookup and local identifiers, retaining linked Problem exclusion. Keep reference resolution, effective values, crop and instance checks, manual notes, picker behaviour and link clearing unchanged.
- Verify Review and Edit labels, update both live test expectations and current architecture descriptions, and require the D-034 reset.

### Out of scope

- Optional links, altered picker ordering or resolution controls and relaxed extraction rules belong to later D-120 phases. No new Done writes or timeline editing.
- No legacy alias, migration, structural schema change, provider change or rewrite of historical decisions. D-034 and D-120 cover the transition.

## 3. Files

- Storage — `lib/db.ts` [STOP-ASK]
- Extraction — `lib/ai/extractionSpec.ts` [STOP-ASK], `lib/ai/requestBuilder.ts` [STOP-ASK]
- Review — `lib/review/cardState.ts`, `components/journal/EditEvent.tsx`
- App — None. Review formats the effective type.
- Unit tests — `lib/__tests__/extraction.test.ts`, `lib/__tests__/requestBuilder.test.ts`, `lib/__tests__/db.test.ts`, `lib/__tests__/eventResolver.test.ts`, `lib/__tests__/sync.test.ts`, `lib/__tests__/cardState.test.ts`
- Browser tests — `e2e/sync.spec.ts`, `e2e-integration/anthropic-live.spec.ts`, `e2e-integration/openai-live.spec.ts`
- Docs — `docs/ARCHITECTURE.md`, `docs/exec-plans/active/8e-4d-rename-fix-to-treatment.md`

## 4. Acceptance criteria

Write automated cases first on fresh databases where applicable. Record the expected failures before implementation. Keep existing assertions when renaming fixtures.

| ID | Observable behaviour | Level | Test file and name |
| ---- | -------------------- | ----- | ------------------ |
| AC-1 | A linked treatment parses. The identical payload with fix fails. The generated tool enum replaces only fix and retains all six other values. | unit | lib/__tests__/extraction.test.ts — treatment replaces fix in parsing and tool schema |
| AC-2 | System instructions require a linked open Problem for Treatment, list treatment among specific types, retain the observation fallback and omit the old event name. | unit | lib/__tests__/requestBuilder.test.ts — Treatment retains the Problem rule |
| AC-3 | Read back a stored treatment and its linkedProblemId. The linked Problem disappears from open results while an unrelated open Problem remains. | unit | lib/__tests__/db.test.ts — linked treatment excludes only its Problem |
| AC-4 | P1 resolves to the committed Problem ID and P9 stays unresolved. After mocked sync both pending extracts retain treatment and their original refs with the corresponding resolved IDs. No crop event is added. | unit | lib/__tests__/eventResolver.test.ts — treatment resolves known refs only, lib/__tests__/sync.test.ts — pending treatments round trip |
| AC-5 | Extracted, edited and manual treatments with otherwise valid fields fail Confirm without a link and pass with one. Missing crop, instance or required manual notes still blocks. Editing to observation removes the link requirement. | unit | lib/__tests__/cardState.test.ts — effective treatment requires a Problem |
| AC-6 | Review displays Treatment. Edit shows Treatment and the Problem picker. Saving a change to Treatment and reopening preserves the effective label and selected link without overwriting the original extraction. | e2e | e2e/sync.spec.ts — Treatment survives Edit and reload |
| AC-7 | Add missed event offers Treatment and omits Fix. With valid notes and crop instance, Confirm stays disabled until an open Problem is linked. The saved manual card retains treatment in edits and null extraction. | e2e | e2e/sync.spec.ts — manual Treatment requires a linked Problem |
| AC-8 | Before testing the changed build on each test device, confirm Wipe local database in Settings, reload and verify previous entries and pending reviews are absent. Record as pending in the PR until checked on device. | manual | Device log — D-034 pre-test reset |

## 5. Invariant check (ARCHITECTURE §9)

| Invariant | Touched | How it is held | Test or check |
| --------- | -------- | -------------- | ------------- |
| 1. Dependencies run one way: `app/` → `components/` → `lib/`. `lib/` never imports from `components/` or `app/`, and `components/` never imports from `app/`. | no | Keep review logic in lib and rendering in components. | Import diff |
| 2. Only `lib/db.ts` touches IndexedDB. | yes | Use existing database helpers for both stores. | AC-3, AC-4 |
| 3. Network-facing modules (`lib/weatherSync.ts`, `lib/orchestrator/geocode.ts`, AI providers) never touch the database. The sync orchestrator reads and writes; they only fetch. | no | Leave persistence to the orchestrator. | AC-4 |
| 4. Network calls originate in `lib/`. | no | No new calls. | Network diff |
| 5. All writes go to IndexedDB first. Save paths make no network calls. | yes | Keep edits local. | AC-6 |
| 6. No migration code. The `upgradeneeded` handler creates all stores from scratch, with no version checks. A startup `isSchemaValid` check detects when the local DB is missing a store or index; it is not a migration (D-101). If it fails, the app blocks on a wipe prompt before any data is read. | yes | Reset test data explicitly. Leave the guard and store creation intact. | AC-8 and upgrade diff |
| 7. A date edit updates the entry, all its photos' `entryDate`, and all its `GeneralNote` dates in one `readwrite` transaction spanning the stores (§3). | no | Leave date transactions unchanged. | DB suite |
| 8. `needsSync` is `1` or absent, never `0` or `false` (§3). | no | Preserve sync flags. | Sync suite |
| 9. Photos are stored as `ArrayBuffer`; the store never contains a `Blob` (§3). | no | Leave photo storage unchanged. | DB suite |
| 10. All indexes are single-field (§3). | yes | Reuse by-type. | AC-3 and index diff |
| 11. Every create, update, and delete function in `lib/db.ts` returns the affected record (D-036). | no | Keep write return values. | DB suite |
| 12. No backend or proxy. External calls go directly from the browser to Open-Meteo, a geocoding API, and the AI provider. | no | Keep browser transports unchanged. | Provider diff |
| 13. Weather and AI calls happen only in the sync orchestrator, started by the user, never at save. | no | Use the existing user-triggered sync. | Sync suite |
| 14. Nothing reaches `cropEvents`, `generalNotes`, or `CropType.lessons` until the user confirms that card. | yes | Persist only pending reviews during extraction and editing. | AC-4, AC-6 |
| 15. The model never sees database IDs. `matchedRosterName` is a name and `linkedProblemRef` is an ephemeral label; app code resolves both after parsing. | yes | Resolve P1 locally. | AC-2, AC-4 |
| 16. User-written text in the extraction prompt (entry text, `nextSeasonNote`, crop names, problem excerpts) is wrapped in explicit data tags. | yes | Change instruction vocabulary only. | Request builder suite |
| 17. `ExtractedEventSchema` is the single source for extraction types. Derive the tool schema and the TypeScript type from it; never write a second one. | yes | Replace the enum member once and derive consumers. | AC-1 and typecheck |
| 18. Provider and model are Settings values. No provider name or model ID appears in source code. | no | Leave Settings selection intact. | Provider config suite |
| 19. No automatic AI retries. | no | Leave failure handling intact. | Sync suite |
| 20. Geolocation is one-shot, requested only on user tap. `watchPosition` is never used. | no | No location changes. | Geocode suite |

Adds a field derived from another field: no.

## 6. Dependencies and stop-and-ask triggers

- Requires 8e-4c. New packages: none.
- [STOP-ASK] Approve replacing `fix` with `treatment` in `cropEvents.type`, `pendingExtractions.events[].extracted.eventType` when extracted exists and `pendingExtractions.events[].edits.eventType` when present. AC-8 is destructive. The store/index guard cannot detect old values.
- Service worker, manifest, or base path changes: none.
- [STOP-ASK] Approve the extraction enum and corresponding instruction rename only. Provider behaviour stays unchanged.
- Build plan edits and invariant changes: none.

## 7. Decisions needed before approval

None.

## 8. Open questions

None.

## 9. Progress

- 2026-12-15 16:48 PST — Verified approved tests at 98e4df7 before implementation. Six targeted Vitest cases failed on the old enum, instructions, lookup, pending records and Confirm gate. Both Chromium cases failed with Treatment unavailable in Edit.

- 2026-12-15 16:49 PST — Committed daeea89 covering storage, extraction, review and architecture. All 180 unit tests passed. Lint passed on rerun.

- 2026-12-15 16:51 PST — AC-1 through AC-7 passed. Typecheck and production build passed. Playwright passed 300 development cases and all four static-export service worker cases, including both production-only checks. AC-8 remains pending on each device. Recorded verification in this plan commit.

## 10. Surprises & discoveries

- 2026-12-15 16:49 PST — ESLint encountered ENOENT while Playwright recreated test-results. Resolved by rerunning lint after browser startup. No source change was needed.
- 2026-12-15 16:51 PST — The production test server could not find serve. Resolved by putting the existing cached executable on PATH for that run.

## 11. Decision log

- 2026-12-15 — Use one PR. The same discriminator crosses the schema, stored records and UI, so separate PRs would leave incompatible producers and consumers. Considered separate storage and review PRs.
- 2026-12-15 — Follow D-120 for the durable downstream value and D-118 for the current gate. D-120 already records the interface, so no duplicate D-entry is needed. Considered relaxing linkage now and rejected it because 8e-4e owns that change.
- 2026-12-15 — Keep the physical database version and indexes unchanged and require the explicit D-034/D-081 wipe. Only allowed values change. A version bump would trigger store creation against existing stores and a compatibility reader would retain the obsolete value.
- 2026-12-15 — Use deterministic mocked sync and browser fixtures for acceptance. Update live provider checks for the same Treatment and P1 expectation. Requiring live calls would make verification depend on credentials and model output.

## 12. Outcomes & retrospective

None.
