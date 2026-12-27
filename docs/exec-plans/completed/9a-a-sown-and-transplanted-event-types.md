# Exec plan: Crop Timeline — sown + transplanted event types

Build plan: docs/BUILD_PLAN.md, phase 9a-a
Approved: 2026-12-23, project owner via chat

Rules for this file:

- Sections 1 to 8 are the approved contract. Do not change them without an approved plan change (section 11).
- Sections 9 to 11 are living. Update them as work proceeds.
- Write "None" for any section with nothing to record. Do not invent entries.
- Checklists appear only in section 9.

## 1. Purpose

Phase 9a-a adds two new event types — `sown` and `transplanted` — to the data layer and the AI
extraction spec, so that the Crop Timeline screen (9a-b) has distinct from-seed and transplant
events to render. It makes only the stop-and-ask data-layer and AI changes: the `CropEvent.type`
union, the `ExtractedEventSchema` enum, and the extraction system prompt. No screen is built here.
Touches `ARCHITECTURE.md` §3 (data model), §5 (Request building), and §9 (invariants
6, 10, 11, 14, 15, 16, 17).

## 2. Scope

### In scope

- `lib/db.ts`: add `'sown' | 'transplanted'` to the `CropEvent.type` union. No store, index, or
  schema-version change. Both types fall through the existing `else` branch in `commitReview`
  unchanged, exactly as `nursery_pickup` and `harvest` do today (they require a resolved instance
  and write a `CropEvent`).
- `lib/ai/extractionSpec.ts`: add `'sown'` and `'transplanted'` to the `eventType` `z.enum`. The
  tool schema and the `ExtractedEvent` TypeScript type derive from this enum automatically
  (invariant 17), so no second definition is added.
- `lib/ai/requestBuilder.ts`: add system-prompt rules distinguishing the two new types:
  - `sown` = seeds placed in soil or trays (from-seed growers).
  - `transplanted` = a plant moved to its final outdoor location (a nursery sapling or an indoor
    seedling planted out).
  - Both are distinguished from `nursery_pickup` (collecting the sapling from the nursery) and from
    `observation` (a crop-specific activity with no better fit).
- A new durable decision entry `D-129` in `docs/DECISIONS.md` covering the `sown`/`transplanted`
  type definitions and the Crop Timeline season-summary display ruling from issue #156 (separate
  stat boxes, up to four; the first box is omitted when no planting event exists). The display
  ruling is recorded now because 9a-b consumes it; it is not implemented in this phase.
- Updating the existing enum assertions in `lib/__tests__/extraction.test.ts` (the full
  `eventType` list on the "accepts all valid eventType values" test and the sorted-enum assertion
  on the "treatment replaces fix" test) to include the two new values. This is a deliberate
  extension of the expected set, not a weakening of a test.

### Out of scope

- The Crop Timeline screen and the season-summary stat boxes themselves (9a-b). D-129 records the
  display ruling; it does not build it.
- Dedicated badge styling, labels, or picker ordering for the new types. `SyncReview.tsx`'s
  `formatEventType` and `EditEvent.tsx`'s type picker both derive their display and options
  generically from the schema, so `Sown` and `Transplanted` appear automatically with no change to
  those files. A consequence is that, from this phase on, a reviewer can pick and commit a `sown`
  or `transplanted` event in the existing review/Edit flow; nothing renders it until 9a-b, which is
  acceptable — the `CropEvent` is stored and surfaces on the Timeline in 9a-b. AC-7 verifies the two
  new types appear in the Edit type picker with the crop picker shown; no badge/label/ordering work
  is done here.
- "Save as lesson" on the Timeline (`DECISIONS.md` D-018).
- Any schema-version bump, migration, or database wipe. The change is additive to the allowed
  string values of `CropEvent.type`; no existing stored record is invalidated and no store or index
  changes (see §6).

## 3. Files

**lib/ (source)**

- `lib/db.ts` [STOP-ASK] — extend the `CropEvent.type` union with `'sown' | 'transplanted'`.
  No store/index/version change.
- `lib/ai/extractionSpec.ts` [STOP-ASK] — add `'sown'`, `'transplanted'` to the `eventType`
  `z.enum`.
- `lib/ai/requestBuilder.ts` [STOP-ASK] — add the sown/transplanted distinction rules to
  `SYSTEM_PROMPT`.

**tests**

- `lib/__tests__/extraction.test.ts` — add schema accept/reject cases for the new types; update the
  "accepts all valid eventType values" list and the "treatment replaces fix" sorted-enum assertion
  to include `sown` and `transplanted`.
- `lib/__tests__/requestBuilder.test.ts` — add a system-prompt test asserting the sown/transplanted
  distinction; confirm the existing prompt-rule tests still pass.
- `lib/__tests__/db.test.ts` — add CRUD round-trip cases for `sown`/`transplanted` `CropEvent`s and
  a `commitReview` case that confirms both route through the `else` branch to `cropEvents`. Both new
  cases also assert the function return value (invariant 11): `createCropEvent` returns the stored
  record and `commitReview` returns the written `cropEvents`.

**e2e**

- `e2e/sync.spec.ts` — extend the hardcoded event-type list in the existing
  `crop picker is shown for every event type except general` test (line 2340) to include `sown` and
  `transplanted`, so the crop-requiring Edit flow is verified for the two new types this phase makes
  pickable. No other e2e change.

**docs**

- `docs/DECISIONS.md` — new entry `D-129` (type definitions + season-summary display ruling).
  Goes in the PR for explicit review.
- `docs/ARCHITECTURE.md` — §5 (Request building) should note that the prompt now also
  distinguishes `sown` and `transplanted` from `nursery_pickup` and `observation` (cite D-129).
  No new `lib/` module, so no new §2 row.
- `docs/BUILD_PLAN.md` [STOP-ASK] — replace the `D-###` placeholders in the 9a-a and 9a-b entries
  with `D-129`. This only fills the placeholder the entries themselves instruct to fill; no scope
  change. Build-plan edits go through the human.

No `app/` or `components/` files are modified (see §2 for why the review/Edit UI needs no change).

## 4. Acceptance criteria

All acceptance criteria are tightly coupled — the enum change and the union change must land
together for the project to typecheck (`commitReview` assigns the effective `eventType` into
`CropEvent.type`), and the prompt change is part of the same extraction-spec decision. This is a
single reviewable PR; a flat AC table is used.

| ID   | Observable behaviour | Level | Test file and name |
| ---- | -------------------- | ----- | ------------------ |
| AC-1 | `ExtractedEventSchema.parse` succeeds for an event with `eventType: 'sown'` and for one with `eventType: 'transplanted'`, and `safeParse` fails for an unknown type string (e.g. `'planted'`). | unit | `lib/__tests__/extraction.test.ts` › `accepts sown and transplanted and rejects an unknown type` |
| AC-2 | The tool schema returned by `buildExtractionRequest` (derived from `ExtractedEventSchema`, no second schema) lists `sown` and `transplanted` in `events.items.properties.eventType.enum`; the sorted enum equals the nine expected values. | unit | `lib/__tests__/extraction.test.ts` › `treatment replaces fix in parsing and tool schema` (sorted-enum assertion extended to the nine values) |
| AC-3 | `createCropEvent` with `type: 'sown'` and with `type: 'transplanted'` each stores a record that `getCropEventById` reads back with that `type`, and the value `createCropEvent` returns equals that stored record (invariant 11). | unit | `lib/__tests__/db.test.ts` › `createCropEvent stores and retrieves sown and transplanted events` |
| AC-4 | After `commitReview`, a confirmed card whose effective `eventType` is `sown` (and one that is `transplanted`), with a resolved crop and instance, writes one `CropEvent` of that `type` to `cropEvents` with the card's `cropInstanceId`, `entryId`, date and `year` — routed through the same `else` branch as `nursery_pickup` — and the returned `result.cropEvents` equals the stored `cropEvents` (invariant 11, matching the pattern at `db.test.ts:850`). | unit | `lib/__tests__/db.test.ts` › `commitReview writes sown and transplanted cards as crop events` |
| AC-5 | `request.system` from `buildExtractionRequest` states that `sown` means seeds placed in soil or trays, that `transplanted` means a plant moved to its final outdoor location, and distinguishes both from `nursery_pickup` (collecting the sapling) and from `observation` (generic crop activity). | unit | `lib/__tests__/requestBuilder.test.ts` › `system prompt distinguishes sown, transplanted, nursery_pickup and observation` |
| AC-6 | The existing extraction, request-builder and db test suites pass unchanged except for the enum/union list updates named in §3 — no test is skipped, deleted, or weakened. | unit | Full run of `lib/__tests__/extraction.test.ts`, `lib/__tests__/requestBuilder.test.ts`, `lib/__tests__/db.test.ts` |
| AC-7 | In the Edit flow, selecting event type `sown` and selecting `transplanted` each keeps the crop search picker visible (the two new types take the non-general, crop-requiring path, confirming §2's claim that they appear automatically in the picker). The existing `general`-hides-picker assertion is unchanged. | e2e | `e2e/sync.spec.ts` › `crop picker is shown for every event type except general` (type list extended with `sown` and `transplanted`) |

## 5. Invariant check (ARCHITECTURE §9)

| Invariant | Touched | How it is held | Test or check |
| --------- | ------- | -------------- | ------------- |
| 6. No migration code. The `upgradeneeded` handler creates all stores from scratch, with no version checks. A startup `isSchemaValid` check detects when the local DB is missing a store or index; it is not a migration (D-101). If it fails, the app blocks on a wipe prompt before any data is read. | yes | Event types are stored as plain strings. Adding allowed values needs no store, index, or version change, so the `upgradeneeded` handler and `isSchemaValid` are untouched; no migration is written. | `lib/__tests__/db.test.ts` existing schema/round-trip tests pass (AC-6); AC-3 round-trips new values on a fresh DB. |
| 10. All indexes are single-field (§3). | no | No index is added or changed. | Existing db tests (AC-6). |
| 11. Every create, update, and delete function in `lib/db.ts` returns the affected record (D-036). | yes | No `lib/db.ts` function signature changes; the new type values flow through `createCropEvent` and the unchanged `commitReview` `else` branch, both of which already return the affected record. The two new db tests assert this return value for the new types, matching the existing pattern at `db.test.ts:850`. | AC-3 (`createCropEvent` return equals stored record), AC-4 (`commitReview` returned `cropEvents` equals stored). |
| 14. Nothing reaches `cropEvents`, `generalNotes`, or `CropType.lessons` until the user confirms that card. | yes | `commitReview` still only writes confirmed cards; the new types take the existing `else` path and gain no new write site. | AC-4 (only the confirmed card writes a `CropEvent`); existing dismiss/confirm tests (AC-6). |
| 15. The model never sees database IDs. `matchedRosterName` is a name and `linkedProblemRef` is an ephemeral label; app code resolves both after parsing. | no | Prompt change adds only event-type definition text; no ID is introduced. | Existing `no database IDs in request` test (AC-6). |
| 16. User-written text in the extraction prompt (entry text, `nextSeasonNote`, crop names, problem excerpts) is wrapped in explicit data tags. | no | Only the static `SYSTEM_PROMPT` rule text changes; data-tag wrapping of user content is untouched. | Existing data-tag tests (AC-6). |
| 17. `ExtractedEventSchema` is the single source for extraction types. Derive the tool schema and the TypeScript type from it; never write a second one. | yes | The two values are added only to the `z.enum`; `ExtractedEvent` and the tool schema derive from it. `CropEvent.type` is the separate committed-storage union (a distinct storage concern, not an extraction type), kept in sync by hand as it already is. | AC-2 (derived tool schema reflects the enum); `tsc --noEmit`. |

Adds a field derived from another field: no.

Modal check: no dialogs, sheets, or backdrops are added or changed. `<Modal>` usage is unaffected.

## 6. Dependencies and stop-and-ask triggers

- New packages: none.
- lib/db.ts schema or store changes: **[STOP-ASK]**. Affected store: `cropEvents`; affected field:
  `CropEvent.type`. The change is purely additive — it adds `'sown'` and `'transplanted'` to the
  allowed string values. No store or index is added or removed, no field's type/nullability/shape
  changes, and no existing stored record becomes invalid (every current value is still allowed).
  The 9a-a build plan specifies no migration or wipe. Neither `upgradeneeded` nor
  `isSchemaValid` changes. The approved exception in §11 waives the manual wipe criterion.
- Service worker, manifest, or base path changes: none.
- AI provider behaviour or extraction spec changes: **[STOP-ASK]**. The `ExtractedEventSchema`
  `eventType` enum gains two values and the system prompt gains rules for them. No provider wire
  format changes. Both providers derive their tool schema from `ExtractedEventSchema`, so neither
  provider file changes.
- Build plan edits: **[STOP-ASK]**. Only to replace the `D-###` placeholder with `D-129` in the
  9a-a and 9a-b entries, as those entries instruct. No scope change.

## 7. Decisions needed before approval

None. Both decisions were approved and recorded in §11.

## 8. Open questions

None.

## 9. Progress

- [x] 2026-12-23 — Plan approved, including D-129 and the test-device wipe exception.
- [x] 2026-12-23 — Step 4a tests committed in `d93f4d3`. Schema, prompt and picker checks failed as expected. AC-3 and AC-4 passed at runtime and failed type checking.

- [x] 2026-12-23 22:29 PST — Implemented AC-1 through AC-7 in `668e19e` and documented D-129.
  Confirmed four unit failures before implementation. Lint, typecheck, 207 unit tests and both
  build steps passed. Playwright passed 342 local checks. Both production-only checks and both
  crop picker checks passed against the static export.

- [x] 2026-12-24 — Extended AC-4 for review B2. Both planting types discard stale problem links, including a treatment edited to transplanted. All 207 unit tests and typecheck passed.

- [x] 2026-12-24 — Review round 1. Reviewer A approved at SHA 7f3da2b (zero blocking; two
  non-blocking: plan §2 "nine expected values" note, enum ordering cosmetic difference). Reviewer B
  approved at SHA 7f3da2b (zero blocking; three non-blocking: exec plan file not listed in §3,
  `linkedProblemId` exhaustive-union note, D-129 display guidance stored in a D-entry).

- [x] 2026-12-24/25 — Fix report: all five non-blocking items classified as gaps; no production
  code changes. AC-4 strengthened in `722bece` to verify both planting types discard stale
  `linkedProblemId`, including a `treatment` card edited to `transplanted`. All 207 unit tests and
  typecheck passed.

- [x] 2026-12-27 — Review round 2. Reviewer A re-approved at SHA `722bece` (zero blocking; noted
  B2 strengthening is legitimate coverage, not a weakening). Reviewer B re-approved at SHA
  `722bece` (zero blocking, zero non-blocking; all carry-forward items B1–B3 resolved).

- [x] 2026-12-27 — The user verified all three checks on the installed iPhone PWA.
  Both event types appeared in Edit, both retained the crop picker, and both labels were readable.
  [Human approval](https://github.com/apoorva89/garden-journal/pull/163#issuecomment-8128944992) covered `722bece`.

## 10. Surprises & discoveries

- 2026-12-23 — Local CI-mode Playwright lacked the `serve` executable. Its generated
  `.serve` copy also caused ESLint to scan bundled JavaScript. Moved the copy out of the
  checkout and switched to the configured local Playwright dev server.
  Resolved by adding cached `serve` to PATH for the production checks. Lint passed.

## 11. Decision log

- 2026-12-23: Approved **D-129 — `sown` and `transplanted` event types and the Timeline season summary**
  (Type: Product; Phase: 9a-a) to be added to `docs/DECISIONS.md`.
  **Decision:** Add two crop event types. `sown` = seeds placed in soil or trays (from-seed
  growers). `transplanted` = a plant moved to its final outdoor location (a nursery sapling or an
  indoor seedling planted out). Both are distinct from `nursery_pickup` (collecting the sapling from
  the nursery) and from `observation` (a crop-specific activity with no better fit). They are stored
  on `CropEvent.type` and recognised by `ExtractedEventSchema`; they require a resolved crop instance
  and commit through the same path as `nursery_pickup`/`harvest`. The Crop Timeline (9a-b) season
  summary uses event dates to show up to four boxes (issue #156). When `nursery_pickup` and
  `transplanted` share a date, show Picked up, First harvest and Last harvest. When the dates
  differ, insert Transplanted after Picked up. For crops grown from seed, show Sowed followed
  by Transplanted if present, then First harvest and Last harvest. With no planting event,
  show only the two harvest boxes. With no events, hide the entire summary.
  **Reason:** The Timeline needs to tell from-seed sowing, transplanting, and nursery pickup apart to
  summarise a crop's season; `observation` conflated them. **Alternatives considered:** (a) reuse
  `nursery_pickup`/`observation` and infer planting from text — rejected, not reliably separable at
  display time; (b) a single `planted` type — rejected, it loses the from-seed vs transplant
  distinction the summary needs. Durable; copied into `docs/DECISIONS.md` at merge.
- 2026-12-23: Approved the test-device wipe exception. No schema-version bump. **Reason:** adding allowed
  string values to `CropEvent.type` preserves existing records. Stores, indexes and
  `isSchemaValid` are unchanged.
  **Alternative considered** — Require a manual wipe on test devices under the template.
  This would discard compatible data without testing an upgrade path.

- 2026-12-23 — Used the existing local browser suite plus a targeted production run with
  cached `serve` to cover registration and AC-7 without installing a package. A dev-only
  run would leave the production registration checks untested.

## 12. Outcomes & retrospective

### What was delivered

AC-1 through AC-7 met. Added `sown` and `transplanted` to `ExtractedEventSchema`'s `eventType`
enum, the `CropEvent.type` union, and the system prompt. No schema-version bump; existing stored
records are unaffected. D-129 added to `docs/DECISIONS.md` with the season-summary display ruling
for 9a-b. Both new types appear in the Edit picker automatically and require a resolved crop
instance, routed through the existing `else` branch of `commitReview`. Two review rounds; no
blocking findings.

### What went well

- TDD ordering was clean: test commit `d93f4d3` (all AC checks failing) precedes implementation
  `668e19e` by nine minutes.
- Both review rounds had zero blocking items. The phase scope was narrow and the invariant
  analysis in §5 was complete.
- AC-7 needed no source change to `EditEvent.tsx` or `SyncReview.tsx` — the picker's generic
  derivation from `ExtractedEventSchema` was verified end-to-end by the e2e test.
- All CI gates passed on both submitted SHAs.

### What was harder than expected

- Local CI-mode Playwright hit a missing `serve` executable; the generated `.serve` binary copy
  also caused ESLint to scan bundled JS (§10). Resolved by moving the binary out of the checkout
  and using a cached `serve` on PATH.
- AC-3 and AC-4 passed at runtime but failed type checking before implementation, producing mixed
  pass/fail results during the red step. This is expected TDD behaviour for enum extensions but
  could be surprising without the §9 note.

### Process changes

No `PROCESS IMPROVEMENT` entries appear in `.flow/orchestration-breaks.md` for this phase's run.

None.

### Workflow evidence

**Reviewer findings**

- A1 (Reviewer A, round 1 at SHA 7f3da2b): Plan §2 "nine expected values" note — accurate; flagged
  to prevent future confusion between the 9-value extraction enum and the 8-value `CropEvent.type`
  union. Resolved by acknowledgment; no action.
- A2 (Reviewer A, round 1 at SHA 7f3da2b): The fix-agent checked the reported enum ordering difference.
  The shared values already appear in the same order.
- B1 (Reviewer B, round 1 at SHA 7f3da2b): Exec plan file not listed in §3 — acknowledged as
  within existing workflow; living plan updates are expected output. Resolved by acknowledgment.
- B2 (Reviewer B, round 1 at SHA 7f3da2b): `commitReview` gates `linkedProblemId` via
  `eventType === 'treatment'` check rather than exhaustive union — not a bug but noted. Resolved by
  AC-4 strengthening in `722bece`; both new types now asserted to discard stale `linkedProblemId`,
  including a treatment-edited-to-transplanted card. Confirmed correct by round-2 reviewer A.
- B3 (Reviewer B, round 1 at SHA 7f3da2b): D-129 "Consequences" paragraph contains 9a-b display
  spec — unusual placement but explicitly approved in the plan. Resolved by acknowledgment.

**Human calls**

None. Both review rounds ended with agent approval; human accepted without overriding any agent
recommendation.

**Pre-merge manual testing**

None.

**Verification coverage**

- Reviewer A suggested an optional test for a missing crop instance on the new planting types.
  The user proceeded to signoff without adding it. Both types use the existing shared guard.

**Improvements and follow-through**

None (no PROCESS IMPROVEMENT entries in `.flow/orchestration-breaks.md` for this run).
