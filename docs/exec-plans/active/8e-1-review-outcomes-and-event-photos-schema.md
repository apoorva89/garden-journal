# Exec plan: Review outcomes and event photos schema

Build plan: docs/BUILD_PLAN.md, phase 8e-1
Approved: apoorva89, 2026-12-02 (confirmed in the workflow conversation)

Rules for this file:

- Sections 1 to 8 are the approved contract. Do not change them without an approved plan change (section 11).
- Sections 9 to 11 are living. Update them as work proceeds.
- Write "None" for any section with nothing to record. Do not invent entries.
- Checklists appear only in section 9.

## 1. Purpose

Phase 8e-1 lands the one `lib/db.ts` schema bump that the rest of Phase 8e (Verification) needs,
so the database is wiped once rather than at each sub-phase. It adds the store that records the
outcome of each reviewed event (D-041), the `CropEvent.entryId` link back to its source entry with
its single-field index (D-084), and the `PendingExtraction.acknowledged` flag the stale-review
Keep action will write (D-086, used in 8f-3). This phase is schema and data-layer only: it writes
no outcomes, attaches no photos, and acknowledges no extractions — later sub-phases do that. It
touches `ARCHITECTURE.md` §3 (data model, denormalized-fields cascade) and the invariants in §9.

This phase changes the `lib/db.ts` schema and requires a database wipe (D-034).

## 2. Scope

### In scope

- A `reviewOutcomes` store recording the outcome of each reviewed event: confirmed as-is,
  confirmed after editing, dismissed, or added manually (D-041). Each record holds the entry
  reference, the outcome value, a snapshot of the card's `extracted` event (null for a manually
  added card) and its `edits`. Interface spec: https://github.com/apoorva89/garden-journal/issues/22
- `CropEvent.entryId: string` with a single-field `by-entryId` index, so events committed from an
  entry can be found (D-084). Set at commit by 8e-5; this phase only adds the field, the index, and
  the `getCropEventsByEntryId` query.
- `PendingExtraction.acknowledged?: boolean` recording that the user kept an extraction after the
  entry was edited (D-086). Written by 8f-3; this phase only adds the field.
- Data-layer functions: `addReviewOutcome`, `getReviewOutcomeById`, `getCropEventsByEntryId`. The
  caller of `addReviewOutcome` (8e-5) supplies a fully formed outcome record — the entry reference,
  the derived outcome value, and the `extracted`/`edits` snapshots — in the input; this phase's
  function only assigns the id and persists it.
- `createCropEvent` input gains the now-required `entryId`; its callers (test fixtures) are updated.

### Out of scope

- Writing outcome records and `CropEvent.entryId` — that is the Done commit in 8e-5. Someone could
  assume 8e-1 wires the commit; it does not. This phase proves the store and fields round-trip.
- Attaching photos to events (8e-6). `CropEvent` already carries a `photos: string[]` field (added
  with the 8b data model); 8e-1 adds no new photo field and only tests that a `CropEvent`
  round-trips with photo references. The tag-based auto-attach logic is 8e-6, per D-074.
- Using the `acknowledged` field — the stale-review Keep action is 8f-3.
- Making `EventReview.extracted` nullable — that is 8e-4, where manually added cards appear. This
  phase leaves `EventReview` unchanged. (The new `ReviewOutcome.extracted` is independently
  nullable, per D-041.)
- Any screen, UI, or display of outcomes or general notes (D-015 stays deferred).
- A `by-entryId` index on `reviewOutcomes`; see §8 Q-1.

## 3. Files

**lib/db.ts** [STOP-ASK] (single PR unit — schema and data layer are one coherent change):

- Add `export type ReviewOutcomeValue` (the four outcome values) and `export interface ReviewOutcome`.
- Add the `reviewOutcomes` store to both `GardenDBSchema` and the `SCHEMA` map (keyPath `id`, no index).
- Add `entryId: string` to `CropEvent`; add the `by-entryId` index on `cropEvents` to both
  `GardenDBSchema` and `SCHEMA`.
- Change `createCropEvent`'s input type so `entryId` is required.
- Add `acknowledged?: boolean` to `PendingExtraction`.
- Add `addReviewOutcome`, `getReviewOutcomeById`, `getCropEventsByEntryId`.
- No `openGardenDB` version bump: the DB stays at version 1 and the startup `isSchemaValid` guard
  (D-101) detects the missing store/index on an existing device and blocks on a wipe prompt. This
  matches how earlier stores (`pendingExtractions`, `generalNotes`, `apiUsageLogs`) were added.

**lib/__tests__/db.test.ts**: new tests for AC-2 through AC-7, AC-9, AC-11, and AC-12; update
existing `createCropEvent` fixtures to pass `entryId`.

**lib/__tests__/sync.test.ts**: update existing `createCropEvent` fixtures to pass `entryId`
(no behaviour change).

**lib/__tests__/requestBuilder.test.ts**, **e2e-integration/anthropic-live.spec.ts**, and
**e2e-integration/openai-live.spec.ts**: add source `entryId` values to existing crop-event
fixtures to match the required type. The approved fixture-only scope extension is recorded in §11.

**lib/__tests__/schemaGuard.test.ts**: verify the new store and single-field index on a fresh DB. Reuse the existing generic missing-store and missing-index tests for guard rejection (AC-1 and AC-8).

**docs/DECISIONS.md**: add the drafted D-113 from §11 (concrete `ReviewOutcome` shape, refining
D-041). Kept in this PR per the Docs rule.

**ARCHITECTURE.md**: no change. §3 does not enumerate stores, and the `CropEvent.entryId` cascade
row already exists in the denormalized-fields table (set at commit, does not cascade — D-089). No
new `lib/` module, so no §2 row.

## 4. Acceptance criteria

Each criterion is a test case written first and confirmed to fail for the right reason. Tests run
against `fake-indexeddb` through `openGardenDB(new IDBFactory())`, per the existing suite.

| ID    | Observable behaviour | Level  | Test file and name |
| ----- | -------------------- | ------ | ------------------ |
| AC-1  | A fresh DB from `SCHEMA` has the `reviewOutcomes` store and the `cropEvents` `by-entryId` index; `isSchemaValid` returns `false` on a DB whose stores omit `reviewOutcomes` (the wipe-prompt trigger a device on the old schema hits). | unit | `lib/__tests__/schemaGuard.test.ts` › fresh schema assertions and existing `returns false when a store is missing` |
| AC-2  | `addReviewOutcome` then `getReviewOutcomeById` reads back the same record: `entryId`, `outcome`, a non-null `extracted` snapshot, and `edits`. | unit | `lib/__tests__/db.test.ts` › `addReviewOutcome stores and reads back an outcome with its extracted snapshot and edits` |
| AC-3  | An outcome created with `outcome: 'added_manually'` and `extracted: null` reads back with `extracted` null. | unit | `lib/__tests__/db.test.ts` › `addReviewOutcome stores an outcome with a null extracted snapshot` |
| AC-4  | `addReviewOutcome` returns the created record, including its generated `id` (invariant 11). | unit | `lib/__tests__/db.test.ts` › `addReviewOutcome returns the created record` |
| AC-5  | `createCropEvent` with an `entryId` and photo references, read back via `getCropEventById`, retains both. | unit | `lib/__tests__/db.test.ts` › `createCropEvent stores entryId and photo references` |
| AC-6  | `getCropEventsByEntryId` returns the events for that entry and excludes events of other entries. | unit | `lib/__tests__/db.test.ts` › `getCropEventsByEntryId returns events for the entry and excludes others` |
| AC-7  | `savePendingExtraction` with `acknowledged: true`, read back via `getPendingExtractionByEntryId`, returns `acknowledged: true`; a record saved without it reads back without the flag. | unit | `lib/__tests__/db.test.ts` › `savePendingExtraction records and returns the acknowledged flag` |
| AC-8  | The new `cropEvents` `by-entryId` index is single-field; `isSchemaValid` returns `false` when it is absent (invariant 10). | unit | `lib/__tests__/schemaGuard.test.ts` › fresh index key-path assertion and existing `returns false when an index is missing` |
| AC-9  | The full existing Vitest suite passes with the schema change (existing fixtures updated for the required `entryId`). | unit | `npm run test` (whole `lib/__tests__` suite green) |
| AC-10 | On the installed home-screen app, after pulling the branch on a device holding the pre-8e-1 schema, the schema-guard wipe prompt appears; after wiping, the app opens with no errors and normal operation resumes. | manual | On-device; listed as pending in the PR |
| AC-11 | An outcome created with `outcome: 'confirmed_as_is'`, a non-null `extracted` snapshot, and no `edits` reads back with `edits` absent (the store does not require the optional field). | unit | `lib/__tests__/db.test.ts` › `addReviewOutcome stores an outcome with no edits` |
| AC-12 | `getCropEventsByEntryId` returns an empty array for an entry with no committed events (no throw, no stale data). | unit | `lib/__tests__/db.test.ts` › `getCropEventsByEntryId returns an empty array for an entry with no events` |

## 5. Invariant check (ARCHITECTURE §9)

| Invariant | Touched | How it is held | Test or check |
| --------- | ------- | -------------- | ------------- |
| 2. Only `lib/db.ts` touches IndexedDB. | yes | All new stores, fields, and functions live in `lib/db.ts`; no other module gains IndexedDB access. | Code review; new functions are in `lib/db.ts`. |
| 6. No migration code. The `upgradeneeded` handler creates all stores from scratch, with no version checks. A startup `isSchemaValid` check detects when the local DB is missing a store or index; it is not a migration (D-101). If it fails, the app blocks on a wipe prompt before any data is read. | yes | No version bump and no migration branch is added; the new store/index go into `SCHEMA` so `upgradeneeded` creates them on a fresh DB and `isSchemaValid` reports them missing on an old one. | AC-1, AC-8. |
| 10. All indexes are single-field (§3). | yes | The only new index, `by-entryId` on `cropEvents`, has a string `keyPath`; `reviewOutcomes` adds no index. | AC-8. |
| 11. Every create, update, and delete function in `lib/db.ts` returns the affected record (D-036). | yes | `addReviewOutcome` returns the created record with its id. | AC-4. |

Adds a field derived from another field: **no**. `CropEvent.entryId` is a link set once at commit
from the source entry and, by D-089, explicitly does not cascade from later entry edits, so it is
not a derived-and-cascading field requiring the source-update and rollback tests. `CropEvent.year`
(derived from `date`) already exists and is unchanged. `ReviewOutcome.extracted`/`edits` are
snapshots, not derived fields. No new cascade tests are required.

## 6. Dependencies and stop-and-ask triggers

- New packages: none.
- lib/db.ts schema or store changes: **yes [STOP-ASK]** — authorized by this build-plan phase and
  by D-041, D-084, D-086. Changes:
  - Adds store `reviewOutcomes` (keyPath `id`, no index).
  - Adds index `by-entryId` on `cropEvents` (single-field, keyPath `entryId`).
  - Adds field `CropEvent.entryId` (string, required).
  - Adds field `PendingExtraction.acknowledged` (optional boolean).
  - No version bump; the `isSchemaValid` guard (D-101) triggers the wipe prompt on old DBs.
  There is no migration path (D-034, D-081), so **AC-10** requires a DB wipe on test devices before
  testing.
- Service worker, manifest, or base path changes: none.
- AI provider behaviour or extraction spec changes: none. `ExtractedEvent` is imported only as the
  type of the `ReviewOutcome.extracted` snapshot; `ExtractedEventSchema` is not changed.
- Build plan edits: none.

## 7. Decisions needed before approval

None. The cross-phase shape questions are resolved in §11 (D-113 draft).

## 8. Open questions

None.

## 9. Progress

- 2026-12-02T14:37:20-08:00: Confirmed eight baseline failures for the missing schema and API. Implemented the
  approved data-layer changes and drafted D-113 in the decision log. The default unit run passed
  172 of 173 tests. A diagnostic run with `npm run test -- --pool=forks` passed all 173.

- 2026-12-02T14:46:30-08:00: Test-writer commit `4508b9d` resolved the AC-4
  readback assertion failure, with the targeted test passing in `vmForks`.
- 2026-12-02T14:50:19-08:00: Committed the three approved fixture updates in
  `9a84588`. All 173 tests passed in the default pool. Standalone typecheck,
  lint, and the production build including service worker generation passed.
- 2026-12-02T14:52:10-08:00: Reproduced the WebKit dev-server navigation
  timeout on clean `main` (`ed8645a`) with the same pointer interception.
  Started the full E2E suite against the production export using the existing
  CI server configuration.

- 2026-12-02T14:55:20-08:00: Stopped the production confirmation run under the
  three-failure rule after the Chromium provider selection assertion failed for
  the third time. Recorded the diagnostic results below.

- 2026-12-02T15:46:51-08:00: Committed the approved Settings fix and persistence
  regression in `71eb99b`. The new save-confirmation assertion first failed
  against the old export because no status appeared. After the first fix
  attempt, Chromium passed 20 consecutive focused runs with retries disabled.
  The full production-export run passed the provider test in Chromium and
  WebKit, with 148 first-pass results and two unrelated Chromium tests passing
  on retry. Lint, standalone typecheck, all 173 unit tests, and the production
  build including service worker generation passed locally. AC-10 remains
  pending on-device.

- Follow-up: clean production main at `ed8645a` reproduced both pre-existing Chromium Settings failures with retries disabled (provider 11/20, API key 10/20). The human moved both fixes to [a separate issue](https://github.com/apoorva89/garden-journal/issues/116). The provider code and test change were reverted from this phase.

## 10. Surprises & discoveries

- Resolved: AC-4's strict equality readback assertions failed under the configured
  `vmForks` pool because fake-indexeddb returns structured clones from another realm.
  The human approved the test writer's use of `toEqual` in `4508b9d`, and the targeted
  test passed under `vmForks`.
- Resolved: Standalone typecheck reported TS2322 for three fixtures missing
  `CropEvent.entryId`. The fixtures now supply it under the approved scope extension
  in §11. The standalone typecheck passed after the fixture updates.
- Independent development failure, diagnosed: The previous full and isolated WebKit
  development runs timed out in `tab bar navigates between tabs`. The resumed full run with tracing again
  reported `Test timeout of 30000ms exceeded` (145 passed, two existing
  production-only skips). The Settings URL assertion and `networkidle` completed.
  The trace shows the Next.js Dev Tools portal intercepting pointer events on the
  final Journal click. An isolated run on clean `main` (`ed8645a`) reproduced
  the same timeout and interception.
- Previously blocked: The first production-export run passed 147 of 150 tests, including
  WebKit tab navigation and both offline reload tests. Chromium Settings tests
  saw a missing provider selection and a blank API key after immediate reload.
  Their traces started reload less than 1 ms after the preceding action, which
  may interrupt the async save. The SyncSheet ordering test read zero rows
  immediately after opening the sheet, then its failure snapshot showed all
  three dates in order. Neither the isolated Settings run nor the full
  75-test Chromium run against production `main` reproduced these failures.
  In the confirmation run, the API key test passed and the SyncSheet ordering
  test passed on retry. The provider selection failed again and on its one retry,
  reaching three failures. At `e2e/settings.spec.ts:80`, the Chromium assertion
  expected `/bg-forest/` after reload and received `bg-bone text-muted` after
  5,000 ms. Stopped the confirmation run and left the provider persistence path
  for a separately approved investigation.
- Resolved under human approval: On the unchanged production export, 6 of 12
  Chromium provider tests failed at the post-reload selection assertion. In a
  separate browser probe, 15 of 16 fresh contexts started the Settings put but
  did not report transaction completion before the selection was lost on reload.
  The one retained selection reported transaction completion. The click starts
  an asynchronous write and the selected styling is optimistic. Settings now
  reports successful completion of the pill save before the test reloads and
  verifies the selection from storage.
- Independent production intermittents: Chromium's API key after blur and
  SyncSheet oldest-first tests again failed on their initial attempt and
  passed on the first retry. The API key assertion received an empty string
  and the order assertion received an empty list. Both are outside the
  approved provider-pill fix.
- Pending: AC-10 requires the installed home-screen app on a device with the
  pre-8e-1 IndexedDB schema.

## 11. Decision log

- Human-approved scope change: replace the duplicate phase-specific missing-store and missing-index tests with the existing generic guard tests, retaining checks for the new store and single-field index on a fresh database. Approved in the [human review comment](https://github.com/apoorva89/garden-journal/pull/115#issuecomment-7363237568).

- 2026-12-01: `reviewOutcomes` store uses keyPath `id` and carries no index. Reason: the only 8e-1
  and 8e-5 access paths are create and read-by-id; eval-time queries can `getAll` and filter in
  memory (D-037), and an index added later would force another wipe (D-034). Alternatives: a
  `by-entryId` index now (rejected as YAGNI; see §8 Q-1).
- 2026-12-01: No `openGardenDB` version bump. Reason: the project has no migration path (D-034);
  the startup `isSchemaValid` guard (D-101) already detects a missing store/index and blocks on a
  wipe prompt, which is how `pendingExtractions`, `generalNotes`, and `apiUsageLogs` were added.
  Alternatives: bump the version and add a migration (rejected by D-034).
- 2026-12-01: `CropEvent.entryId` is a required string, not optional. Reason: every committed event
  has a source entry (D-084), and `createCropEvent` has no production callers yet, so requiring it
  costs only test-fixture updates and prevents orphaned events. Alternatives: optional `entryId`
  (rejected; would permit events with no source link).
- 2026-12-01: Concrete `ReviewOutcome` interface, refining D-041 into a stable cross-phase contract
  consumed by 8e-5 (writes outcomes) and the eval phase (reads them). Draft for docs/DECISIONS.md,
  to be copied in at merge:

  > ### D-113 — Concrete ReviewOutcome record shape
  > **Type:** Technical
  > **Status:** Current
  > **Date:** 2026-12-01
  > **Phase:** 8e-1
  > **Context:** D-041 defined the outcome store's semantics but not its stored shape. 8e-5 writes
  > one record per reviewed card and the eval phase reads them, so the shape is a cross-phase
  > contract.
  > **Decision:** The `reviewOutcomes` store holds `ReviewOutcome` records:
  > `{ id: string; entryId: string; outcome: ReviewOutcomeValue; extracted: ExtractedEvent | null;
  > edits?: Partial<ExtractedEvent> }`, where
  > `ReviewOutcomeValue = 'confirmed_as_is' | 'confirmed_after_edit' | 'dismissed' | 'added_manually'`.
  > `extracted` is null only for `added_manually`. The outcome value is derived by the writer (8e-5)
  > from the card state, `extracted`, and `edits` (D-041); it is then stored, not recomputed on read.
  > **Alternatives:** Storing only the card state and recomputing the outcome on read (rejected: the
  > `PendingExtraction` is deleted on Done (D-086), so the card state is gone).
  > **Consequences:** Dismissed and edited cards stay measurable after the `PendingExtraction` is
  > deleted (D-086). A `by-entryId` index is deferred (§8 Q-1 of the 8e-1 plan).

  This concretizes D-041 within the approved scope and is not a departure from §1–8.

- 2026-12-02: **D-114: Defer review outcome indexing and review card linkage** → Carry the planned
  outcome shape into AI evaluation design. Start by reading outcomes through `lib/db.ts` with
  `getAll` and filtering by `entryId` in memory. Add a single-field `by-entryId` index only if the
  evaluation workload demonstrates a need. Revisit `eventReviewId` only if evaluation needs to
  join outcomes to a separately retained record keyed by review card ID. Reason: the existing
  outcome ID, source entry ID, and snapshots cover D-041 measurements, adding an index would
  trigger a wipe (D-034, D-101), and Done deletes the pending extraction (D-086). Alternatives
  considered: add the `by-entryId` index in 8e-1, or persist `eventReviewId` in 8e-1. Approved in
  [issue #113](https://github.com/apoorva89/garden-journal/issues/113).

- 2026-12-02: The human approved the AC-4 readback assertion fix in `4508b9d` and
  extended the file scope to fixture-only `entryId` additions in
  `lib/__tests__/requestBuilder.test.ts`, `e2e-integration/anthropic-live.spec.ts`,
  and `e2e-integration/openai-live.spec.ts`. These additions allow the fixtures to
  satisfy the required `CropEvent.entryId` contract. Making the field optional would
  permit events without a source entry, contrary to D-084.

- 2026-12-02: The human authorized a narrow Settings and E2E scope extension for
  the provider-selection persistence failure at `e2e/settings.spec.ts:76`.
  Count verified fix attempts, excluding unchanged reruns. Keep AC-10 pending
  on-device. Approved contract sections and workflow rule wording are unchanged.

- 2026-12-02: Show provider-pill save progress and announce success only after
  the existing `saveSettings` call completes. The latest pill save owns the
  status, and typing a provider clears it. This gives the user and the
  persistence test a transaction-backed signal while keeping model suggestions
  responsive to the click. Alternatives considered: waiting a fixed interval
  before reloading, which leaves the test timing-dependent, and using selected
  styling as the signal, which currently updates before the write completes.

## 12. Outcomes & retrospective

<!-- Filled in at completion by the retro-writer. -->
