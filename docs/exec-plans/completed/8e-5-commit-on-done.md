# Exec plan: Commit on Done

Build plan: docs/BUILD_PLAN.md, phase 8e-5
Approved: 2026-12-22, user

Rules for this file:

- Sections 1 to 8 are the approved contract. Do not change them without an approved plan change (section 11).
- Sections 9 to 11 are living. Update them as work proceeds.
- Write "None" for any section with nothing to record. Do not invent entries.
- Checklists appear only in section 9.

## 1. Purpose

Phase 8e-5 is the commit step of the review loop. Up to now (8e-2 → 8e-4f) the review view lets the
user decide, edit, and gate each card, but nothing reaches a crop timeline: Done is gated but has no
click handler, and `EventReview.status` is the only thing persisted. This phase makes **Done** write
every decided card to durable storage in one all-or-nothing transaction, record an outcome per card,
finalize the entry (`extractionReviewedAt`, `needsSync`), and delete the `PendingExtraction`. It
touches `ARCHITECTURE.md` §3 (the `CropEvent.entryId`/`year` and `needsSync` cascade rules) and §4
(the review pipeline's Done transaction), and it exercises the §5/§9 trust boundary (invariant 14:
nothing reaches `cropEvents`, `generalNotes`, or `CropType.lessons` until the user confirms).

## 2. Scope

### In scope

- A new composite function in `lib/db.ts`, `commitReview`, that performs the entire Done commit in a
  single `readwrite` transaction spanning `cropEvents`, `generalNotes`, `cropTypes`,
  `journalEntries`, `pendingExtractions`, and `reviewOutcomes`. All-or-nothing: if any write throws,
  the transaction aborts and none of its writes persist. It reads the entry and the
  `PendingExtraction` inside the transaction, makes no network call, and returns **every** affected
  record to honour invariant 11 (D-036): the updated entry, the created
  `CropEvent`/`GeneralNote`/`ReviewOutcome` records, any `CropType` updated by a lesson append, any
  problem `CropEvent` marked resolved, and the deleted `PendingExtraction`.
- Per-card commit of the **effective** event (`extracted` overlaid with `edits`,
  via `effectiveEvent` in `lib/review/cardState.ts`), for each card with status `confirmed`:
  - A non-`general`/non-`lesson` event (`observation`, `problem`, `treatment`, `nursery_pickup`,
    `harvest`) writes one `CropEvent` with `entryId` = the entry, `cropInstanceId` =
    `resolvedInstanceId`, `date` = `resolvedDate`, `year` = the year of `resolvedDate`, `type` = the
    effective event type, `notes` = the effective notes, `linkedProblemId` = `resolvedLinkedProblemId`
    for a `treatment` and `null` for every other type, `photos: []` (8e-6 attaches), `weatherC: null`,
    `weatherIcon: null`, and `resolved: false` (relevant only for `problem`).
  - A `general` event writes one `GeneralNote` linked by `entryId`, with `date` = `resolvedDate`,
    `text` = the effective notes, and no `isLesson` (D-083).
  - A `lesson` event with `resolvedCropTypeId === null` writes one `GeneralNote` with `isLesson: true`
    (D-087).
  - A `lesson` event with a resolved crop appends a lesson to that `CropType.lessons`, with the same
    append semantics as `addLessonToCropType` (D-033), performed **inside** the commit transaction
    (see §11) so a later failure rolls the lesson back too.
  - A card with status `dismissed` writes nothing to `cropEvents`, `generalNotes`, or
    `CropType.lessons`.
- "Mark resolved": on a **confirmed** `treatment` card whose `resolvedLinkedProblemId` is non-null,
  the review view shows a "Mark resolved" checkbox, unchecked by default (D-071). On Done, for each
  such card the user checked, the linked problem's `CropEvent.resolved` is set to `true` inside the
  same transaction. An unchecked checkbox leaves the problem's `resolved` unchanged. No checkbox is
  shown for an unlinked treatment, a non-treatment card, or a pending treatment card.
- An outcome record (`reviewOutcomes`) for **every** card (confirmed and dismissed), carrying the
  derived `ReviewOutcomeValue`, a snapshot of `extracted` (null for a manually added card), and
  `edits` (D-041, D-113). The value is derived by a new pure function `reviewOutcomeValue` in
  `lib/review/cardState.ts`.
- Entry finalization inside the transaction: set `JournalEntry.extractionReviewedAt`, then apply the
  D-097 `needsSync` rule (clear `needsSync` by omitting the key when the entry has `weatherC`;
  invariant 8 keeps it `1` or absent, never `0`).
- Delete the entry's `PendingExtraction` inside the transaction.
- Wiring the review view's **Done** button to call `commitReview` with the per-card "Mark resolved"
  selection; on success navigating away so the entry's review is no longer reachable with cards; on
  failure showing an error and leaving nothing committed.

### Out of scope

- Attaching photos to committed events (8e-6). `CropEvent.photos` is committed as `[]`.
- Copying the entry's weather onto committed `CropEvent`s. They are committed with `weatherC: null`
  and `weatherIcon: null`. Timeline weather is deferred beyond 9a (D-128 in §11).
- Any `lib/db.ts` schema, store, or index change. Every store, field, and type this phase writes
  (`reviewOutcomes`, `CropEvent.entryId`, `GeneralNote`, `extractionReviewedAt`) already exists from
  8e-1. No DB wipe is needed.
- Re-run and staleness handling (8f-2, 8f-3) and the `acknowledged` field.
- Editing or re-deciding a card — 8e-2 → 8e-4f own those; this phase only reads the decided state.
- Committed-event date edits and their cascade (12b); `CropEvent` dates do not cascade from entry
  edits (D-089).

## 3. Files

Unit membership is noted per file: `[Unit 1]` is the commit transaction (lib layer); `[Unit 2]` is
the Done button and Mark resolved UI (app layer). Unit 2 depends on Unit 1 merged.

**lib/**
- `lib/db.ts` — modified `[Unit 1]`. Adds `commitReview`, a composite transaction function over
  existing stores. Document why the inline sync check matches D-097 after review.
  No schema, store, index, or stored-field change.
- `lib/review/cardState.ts` — modified `[Unit 1]`. Adds the pure function `reviewOutcomeValue(review)`
  that derives a `ReviewOutcomeValue` from `status`, `extracted`, and `edits`. Imported by
  `commitReview`.

**app/**
- `app/(tabs)/journal/sync/SyncReview.tsx` — modified `[Unit 2]`. Adds the "Mark resolved" checkbox
  and its selection state, wires the Done button's click handler to `commitReview`, navigates on
  success, and shows an error on failure.

**tests/**
- `lib/__tests__/db.test.ts` — modified `[Unit 1]`. Unit tests for `commitReview` (AC-1 … AC-8)
  against `fake-indexeddb`.
- `lib/__tests__/cardState.test.ts` — modified `[Unit 1]`. Unit tests for `reviewOutcomeValue` (AC-9).
  Also verify that the helper rejects pending cards.

**e2e/**
- `e2e/sync.spec.ts` — modified `[Unit 2]`. A new `describe` block, "Commit on Done", holds
  AC-10 … AC-14. The existing `seedPendingExtraction` helper already seeds events, instances,
  problems, and crop types; the new tests add read-back helpers (e.g. reading `cropEvents`,
  `generalNotes`, `cropTypes.lessons`, `reviewOutcomes`, and the entry back from IndexedDB after Done)
  and navigate to the Crop Type screen for AC-13. The AC-14 write-failure test reuses the one-shot
  `IDBDatabase.prototype.transaction` injection technique established by 8e-2's AC-10.

**docs/**
- `docs/ARCHITECTURE.md` — two updates `[Unit 1]`:
  - §2 `lib/` table: extend the `lib/review/cardState.ts` row to note `reviewOutcomeValue` (derives the
    stored `ReviewOutcome` value from card state, `extracted`, and `edits`, D-113).
  - §4 (review pipeline): replace the sentence "The Done transaction is added in 8e-5." with a
    description of `commitReview` — Done commits every confirmed card, writes one `ReviewOutcome` per
    card, sets `extractionReviewedAt` and applies the D-097 `needsSync` rule, and deletes the
    `PendingExtraction`, all in one transaction.
- `docs/DECISIONS.md` — add D-127 (see §11), the single-transaction Done commit and the
  `reviewOutcomeValue` location `[Unit 1]`.
  Include the standard separator before D-127 and record D-128 from §11 in the same unit.

## 4. Acceptance criteria

### Unit 1 — Commit transaction

| ID | Observable behaviour | Level | Test file and name |
| -- | -------------------- | ----- | ------------------ |
| AC-1 | After `commitReview`, a confirmed non-`general`/non-`lesson` card writes exactly one `CropEvent` with `entryId` = the entry, `cropInstanceId` = the card's `resolvedInstanceId`, `date` = `resolvedDate`, `year` = the year of `resolvedDate`, `type` = the effective (edited) type, `notes` = the effective (edited) notes, `linkedProblemId: null`, `photos: []`, and `resolved: false`; a `dismissed` card in the same extraction writes no `CropEvent`. The returned `CropEvent` equals the stored one. | unit | `lib/__tests__/db.test.ts` — "commitReview writes a CropEvent for a confirmed standard card using edited values and nothing for a dismissed card" |
| AC-2 | Confirm three cards with distinct edited notes that differ from their extracted notes. After `commitReview`, the `general` card writes one `GeneralNote` without `isLesson`, and the crop-less `lesson` writes one with `isLesson: true` and appears in no `CropType.lessons`. Both notes have `entryId` equal to the reviewed entry's ID, `date` equal to the respective card's `resolvedDate`, and `text` equal to that card's effective notes. The crop-linked `lesson` appends one lesson to that crop's `CropType.lessons` with `text` equal to its effective notes. The returned `GeneralNote` records and updated `CropType` equal the stored ones. | unit | `lib/__tests__/db.test.ts` — "commitReview routes general and lesson cards to GeneralNote and CropType.lessons" |
| AC-3 | After `commitReview` with an empty resolve-selection, a confirmed unlinked `treatment` card writes a `CropEvent` with `linkedProblemId: null`, and a confirmed linked `treatment` writes one with `linkedProblemId` = the problem's id while that problem's `resolved` stays `false`; when the linked treatment's review id is passed in the resolve-selection, the linked problem's `resolved` becomes `true` and the updated problem `CropEvent` is returned. | unit | `lib/__tests__/db.test.ts` — "commitReview links a Treatment to its Problem and marks the Problem resolved only when requested" |
| AC-4 | After `commitReview`, a confirmed manually added card (`extracted: null`) whose `resolvedDate` equals the entry's date writes exactly one `CropEvent` whose `date` equals the entry's date and whose `year` is the year of that date. | unit | `lib/__tests__/db.test.ts` — "commitReview commits a manually added card with the entry date" |
| AC-5 | After `commitReview`, `reviewOutcomes` holds exactly one record per card: `confirmed_as_is` for a confirmed card with non-null `extracted` and no `edits`, `confirmed_after_edit` for a confirmed card with `edits`, `dismissed` for a dismissed card, and `added_manually` for a confirmed card with null `extracted`; each record carries the card's `extracted` snapshot (null for the manual card) and its `edits`. The returned `ReviewOutcome` records equal the stored ones. | unit | `lib/__tests__/db.test.ts` — "commitReview writes one outcome per card with the derived value and snapshot" |
| AC-6 | After `commitReview`, the entry has `extractionReviewedAt` set and its `PendingExtraction` is deleted; an entry that had `weatherC` set has `needsSync` absent, and an entry with `weatherC` null still has `needsSync === 1`. The returned updated entry and deleted `PendingExtraction` equal the stored/removed records. | unit | `lib/__tests__/db.test.ts` — "commitReview finalizes the entry, clears needsSync only with weather, and deletes the PendingExtraction" |
| AC-7 | After `commitReview` on an empty extraction (zero `EventReview` records), the entry has `extractionReviewedAt` set, the D-097 `needsSync` rule is applied (absent when the entry has `weatherC`, else `1`), and the `PendingExtraction` is deleted, while nothing is written to `cropEvents`, `generalNotes`, `cropTypes`, or `reviewOutcomes`. | unit | `lib/__tests__/db.test.ts` — "commitReview on an empty extraction finalizes the entry and writes no records" |
| AC-8 | When one write inside `commitReview` fails, the transaction aborts: no `CropEvent`, `GeneralNote`, or `ReviewOutcome` is written, no `CropType.lessons` is changed, the `PendingExtraction` still exists, and the entry has no `extractionReviewedAt` and still has `needsSync === 1`. | unit | `lib/__tests__/db.test.ts` — "a failed write in commitReview rolls back every write in the transaction" |
| AC-9 | `reviewOutcomeValue` returns `dismissed` for a dismissed card, `added_manually` for a confirmed card with null `extracted`, `confirmed_after_edit` for a confirmed card with `edits`, and `confirmed_as_is` for a confirmed card with non-null `extracted` and no `edits`. | unit | `lib/__tests__/cardState.test.ts` — "reviewOutcomeValue derives the outcome from status, extracted, and edits" |

### Unit 2 — Done button and Mark resolved UI
Depends on: Unit 1 merged

| ID | Observable behaviour | Level | Test file and name |
| -- | -------------------- | ----- | ------------------ |
| AC-10 | In the review view, a "Mark resolved" checkbox, unchecked, appears only on a confirmed `treatment` card whose linked problem is set; it is absent on a confirmed unlinked `treatment`, a confirmed non-`treatment` card, and a pending `treatment` card with a link. | e2e | `e2e/sync.spec.ts` — "Mark resolved appears only on a confirmed linked Treatment, unchecked by default" |
| AC-11 | Tapping Done on an extraction with a confirmed crop-event card and a dismissed card writes the `CropEvent` for the confirmed card and nothing for the dismissed one, deletes the `PendingExtraction`, and reopening that entry's review shows the "No extraction to review" empty state with no AI or weather request issued. | e2e | `e2e/sync.spec.ts` — "Done commits confirmed cards, deletes the extraction, and reopening makes no network call" |
| AC-12 | With a confirmed linked `treatment` and its committed open problem, tapping Done with "Mark resolved" unchecked leaves the problem `resolved: false`, and tapping Done with it checked sets the problem `resolved: true`. | e2e | `e2e/sync.spec.ts` — "checking Mark resolved on Done sets the linked Problem resolved; unchecked leaves it open" |
| AC-13 | After tapping Done on an extraction containing a confirmed `lesson` card resolved to a crop, navigating to that crop's Crop Type screen shows the exact effective notes saved after editing the lesson. Use edited notes distinct from the extracted text. | e2e | `e2e/sync.spec.ts` — "a committed lesson appears on the Crop Type screen" |
| AC-14 | When an IndexedDB write fails during the Done commit, the review shows an error and nothing is committed: the `PendingExtraction` still exists, the entry has no `extractionReviewedAt`, and no `CropEvent` was written. | e2e | `e2e/sync.spec.ts` — "a failed commit shows an error and leaves nothing committed" |

## 5. Invariant check (ARCHITECTURE §9)

| Invariant | Touched | How it is held | Test or check |
| --------- | ------- | -------------- | ------------- |
| 1. Dependencies run one way: `app/` → `components/` → `lib/`. `lib/` never imports from `components/` or `app/`, and `components/` never imports from `app/`. | yes | `commitReview` (in `lib/db.ts`) imports `effectiveEvent`/`reviewOutcomeValue` from `lib/review/cardState.ts` — a `lib/`→`lib/` import. `cardState.ts` imports only the `EventReview` type from `lib/db.ts` (type-only, erased), so there is no runtime cycle. `SyncReview.tsx` (`app/`) imports from `lib/`. No reverse import. | Code review; import check on both modules. |
| 2. Only `lib/db.ts` touches IndexedDB. | yes | All commit writes happen in `commitReview` inside `lib/db.ts`. The review view calls `commitReview` and touches no store directly. | Code review; AC-1 … AC-8 drive the persisted path. |
| 5. All writes go to IndexedDB first. Save paths make no network calls. | yes | `commitReview` writes only to IndexedDB and makes no network call; the Done click triggers only `commitReview`. | AC-11 and AC-14 assert zero AI/weather requests on the Done path. |
| 8. `needsSync` is `1` or absent, never `0` or `false`. | yes | When the D-097 rule clears `needsSync`, `commitReview` omits the key (does not set it to `0`), reusing the `applyNeedsSyncRule` pattern inside the transaction. | AC-6 (weather case asserts the key is absent; no-weather case asserts it is still `1`). |
| 11. Every create, update, and delete function in `lib/db.ts` returns the affected record (D-036). | yes | `commitReview` is a composite transaction rather than a single CRUD call; it honours the invariant by returning **every** affected record — the updated entry, the created `CropEvent`/`GeneralNote`/`ReviewOutcome` records, any `CropType` updated by a lesson append, any problem `CropEvent` marked resolved, and the deleted `PendingExtraction`. | Code review; AC-1 (CropEvent), AC-2 (GeneralNote and updated CropType), AC-3 (problem CropEvent), AC-5 (ReviewOutcome), AC-6 (updated entry and deleted PendingExtraction) each assert the returned record matches the stored/removed record. |
| 13. Weather and AI calls happen only in the sync orchestrator, started by the user, never at save. | yes | The Done commit makes no weather or AI call. | AC-11 and AC-14 (route interception asserts zero AI/weather requests). |
| 14. Nothing reaches `cropEvents`, `generalNotes`, or `CropType.lessons` until the user confirms that card. | yes | `commitReview` writes to those three stores only for cards with status `confirmed`; a `dismissed` card writes nothing to them. Done is the explicit user confirmation that runs the commit. | AC-1 (dismissed writes no `CropEvent`), AC-2 (routing of confirmed general/lesson cards), AC-7 (empty extraction writes nothing to those stores). |
| 15. The model never sees database IDs; `matchedRosterName` is a name and `linkedProblemRef` an ephemeral label; app code resolves both after parsing. | yes | `commitReview` writes only the already-resolved IDs on the review (`resolvedInstanceId`, `resolvedCropTypeId`, `resolvedLinkedProblemId`), never the model's `matchedRosterName`/`linkedProblemRef`. | Code review; AC-1/AC-3 assert committed IDs come from the resolved fields. |

Invariant 21 (shared `<Modal>`) is **not touched**: this phase adds no new dialog or sheet. The
"Mark resolved" control is an inline checkbox on the card; `EditEvent` and `InstanceQuickCreate` are
unchanged.

Adds a field derived from another field: no. `commitReview` sets `CropEvent.year` from the event's
`date` at write time, which is the existing D-026 create-time derivation already implemented in
`createCropEvent` (not a new denormalized-field cascade). `needsSync`'s rule is the existing D-097
rule reapplied, not a new derived field. No new denormalized-field cascade tests are required.

## 6. Dependencies and stop-and-ask triggers

- New packages: none.
- `lib/db.ts` schema or store changes: none. `commitReview` is a new composite function that writes
  existing stores (`cropEvents`, `generalNotes`, `cropTypes`, `journalEntries`, `pendingExtractions`,
  `reviewOutcomes`). It adds no store or index and changes no stored field's type, nullability, or
  shape. No DB wipe is required.
- Service worker, manifest, or base path changes: none.
- AI provider behaviour or extraction spec changes: none.
- Build plan edits: none.

## 7. Decisions needed before approval

None. The design decisions this phase required — how `addLessonToCropType` takes part in the single
commit transaction, where `reviewOutcomeValue` lives, and the `CropEvent` weather fields at commit —
were resolved while writing; see §11 (and the draft D-127). The build plan explicitly delegates the
lesson-in-transaction decision to this exec plan.

## 8. Open questions

None.

## 9. Progress

- 2026-12-22T18:33:10Z Recorded the approved plan for both units on the Unit 1 branch. Unit 1 tests and implementation are pending. Unit 2 awaits the Unit 1 merge.

- 2026-12-22T18:43:26Z Verified all nine tests failed at 24c5ba2. Implemented Unit 1 locally and drafted D-127 and architecture updates. Typecheck, lint and build completed. Vitest passed 201/202 under vmForks. AC-8 passed separately under forks. Paused for test guidance.

- 2026-12-22T19:36:57Z Committed only the approved AC-8 adjustment in 54e9f50. The focused rollback test passed under the default vmForks pool.

- 2026-12-22T19:39:14Z Committed Unit 1 and accompanying architecture and D-127 updates in 1c38751. Lint, typecheck, all 202 Vitest tests and both build steps passed.

- 2026-12-22T19:39:45Z Playwright passed 314 tests in development. Both production-only skips passed in the four-test service worker run against the static export. Unit 1 AC-1 through AC-9 pass. Unit 2 awaits merge.

- 2026-12-22T20:02:43Z Addressed Unit 1 review gaps A1, A2, B1 and B2 with pending-card coverage, a D-097 comment, the D-127 separator and D-128. Lint, typecheck, 203 unit tests and both build steps passed. Playwright passed 314 development tests and all four production service worker tests, including the two skipped in development.

PR #151 review sequence (comment timestamps unavailable, commit times in UTC)

- [x] Round 1 at `5a35c04` — A approved AC-1 through AC-9 and raised A1–A3. B approved scope and invariants and raised B1–B2. Neither found a blocker.
- [x] 2026-12-22T19:59:06Z — `1362b2e` recorded the human-approved follow-ups in §3 and §11.
- [x] 2026-12-22T20:02:43Z — `c6e7027` completed the fix round recorded above. The fix report classified A1, A2, B1 and B2 as gaps, left A3 unchanged and reported both commits pushed.
- [x] Round 2 at `c6e7027` — A approved the adjusted rollback assertions and coverage. B verified the first-round dispositions and approved. The human signed off on the same SHA. CI passed [test](https://github.com/apoorva89/garden-journal/actions/runs/51156648525/job/157990836381) and [deploy](https://github.com/apoorva89/garden-journal/actions/runs/51156648525/job/157995120503).

- 2026-12-22T20:41:41Z Unit 2 follows the Unit 1 merge at bec7c1e. All six Chromium cases for AC-10–AC-14 failed at ad610a7 before implementation. Wired Done and Mark resolved in SyncReview. Lint, typecheck, 203 unit tests and the isolated static export and service worker build passed.

- 2026-12-22T20:44:14Z Committed Unit 2 in f888ee4. Production Playwright passed 334/336 with four workers. Both WebKit failures passed serially. A separate single-worker production run passed all 12 AC-10–AC-14 cases without retries across Chromium and WebKit. Installed-device checks remain pending.

- 2026-12-22T20:57:19Z Unit 2 follow-up after Claude's investigation. Both WebKit failures reproduced in the four-worker production suite (334/336). With the AC-11 navigation assertion, lint and typecheck passed, AC-11 passed 10 WebKit repetitions and the suite passed 335/336 with retries disabled.

- 2026-12-23T01:26:03Z PR #154 A1/B1 (Unit 2, AC-14). Both clean-database Chromium cases failed before the source change in the isolated production copy. Each expected zero commit alerts and found one. Committed tests in `b179b9f` before changing SyncReview.

- 2026-12-23T01:27:32Z PR #154 verification passed workspace lint, typecheck, 203 unit tests, static export and service worker build. All 340 production Playwright cases passed in isolation with two workers and retries disabled. AC-14 remains unverified on device.

- 2026-12-22 PR #154 round 2 A4 — Added independent Mark resolved reset tests for Undo and a notes-only edit. All 10 focused production cases passed across Chromium and WebKit without retries. Build, typecheck and lint of the spec passed.

PR #154 review sequence (comment timestamps unavailable, commit times in UTC)

- [x] Round 1 at `c75e13c` — A verified TDD evidence (failing tests at `ad610a7` before `f888ee4`), AC-10–AC-14 render conditions and observable coverage, and DoD. No blocker. Non-blocking: `commitFailed` not cleared in `saveEdit` or `addMissedEvent`.
- [x] Round 1 at `c75e13c` — B confirmed scope (three files, matches §3), no invariant violations, all five Unit 2 ACs covered. No blocker. Non-blocking: same `commitFailed` clearing gap.
- [x] Human manual testing before fix round — Confirmed AC-10, AC-11 (return to Sync, removal of the Review link, Airplane mode), AC-12 (Done succeeded with either choice), AC-13 (lesson on Crop Type screen), and visual checks on installed iPhone PWA. AC-12 `resolved` storage and AC-14 commit error left pending (no timeline UI; forced write failure not feasible on device).
- [x] 2026-12-23T01:24:59Z — `b179b9f` wrote repro tests for A1/B1 against a clean database; both Chromium cases failed as expected (expected 0 commit alerts, received 1).
- [x] 2026-12-23T01:27:32Z — `dba9089` cleared `commitFailed` in `saveEdit` and `addMissedEvent`. All 340 production Playwright tests passed. Fix classified A1/B1 as defects resolved.
- [x] Round 2 at `dba9089` — A approved the two regression tests and all AC coverage. Non-blocking: A4 Mark resolved reset paths (undo→re-confirm and edit→re-confirm) untested; not AC-mandated. B verified first-round dispositions; noted `setSaving(false)` not reset on success (router.replace unmounts the component — not a live defect). Both approved.
- [x] 2026-12-23T02:57:50Z — `8be2f9b` added two independent Playwright tests for the A4 reset paths (Undo and notes-only edit). All 10 focused production cases passed across Chromium and WebKit without retries.
- [x] Round 3 at `8be2f9b` — A verified AC coverage (all five criteria, TDD discipline, AC-14 locator tightened not weakened, no test skipped or deleted). No blocker.
- [x] Round 3 at `8be2f9b` — B confirmed scope, invariants (I-1, I-2, I-5, I-8, I-13, I-14, I-15, I-21), working rules, and security. No blocker. Both approved.
- [x] Human APPROVED at `8be2f9b`. CI passed: test (12m7s) and deploy (10s).

## 10. Surprises & discoveries

- 2026-12-22T20:57:19Z AC-11 race addressed. The existing offline test at sync.spec.ts:903 passed 10 focused WebKit runs but timed out waiting five seconds for service worker control in both full runs before opening Review. Cause unknown. This test lies outside AC-10–AC-14 and remains unchanged.

- 2026-12-22T20:41:41Z AC-11 intermittently fails in development WebKit at sync.spec.ts:1643. After the storage assertions pass, page.goto(reviewUrl) races the successful navigation to /journal/. One of two unchanged WebKit repeats passed. The production four-worker run reproduced this race and a separate service worker controller timeout at line 903. Both passed with the configured CI worker count of one. Verification is unblocked, but parallel timing remains intermittent. The supplied tests are unchanged. AC-11 could wait for the return URL before reopening.

- 2026-12-22T18:43:26Z Resolved 2026-12-22T19:36:57Z in 54e9f50 — AC-8 at lib/__tests__/db.test.ts:981 reports “Compared values have no visual difference.” The strict comparison uses the original create result against an IndexedDB clone. Suspect cross-realm prototypes under vmForks. The approved assertion passed without a pre-read.

Neither review round nor the fix round on PR #151 introduced a blocker.

- 2026-12-23T01:26:03Z Next.js also renders an empty route announcer with role alert. The regression tests target the commit message and count hidden matches so opening a modal cannot mask a stale alert.

- 2026-12-22 A4 — The initial run used a stale export missing the checkbox. After rebuilding, the edit test showed that Save returns the linked treatment to pending. Re-confirming exposes the checkbox again.

All three rounds on PR #154 concluded without blockers.

## 11. Decision log

- 2026-12-22: Wait for the Journal URL before reopening Review in AC-11. The database write can precede navigation. Checking the intended destination also catches misrouting that a generic URL change would miss.

- 2026-12-22: Per user approval, compare the stored entry with toEqual and explicitly assert that extractionReviewedAt is absent. This checks rollback across clone boundaries and avoids the proposed extra pre-read for strict equality.

- 2026-12-22: Track updated crops and problems by ID to return only each final stored value. A list per write could include intermediate versions. Explicitly abort and await settlement on errors because synchronous throws can bypass automatic request rollback.

- 2026-12-22: The Done commit is one `readwrite` transaction in a new `lib/db.ts` function,
  `commitReview`, spanning `cropEvents`, `generalNotes`, `cropTypes`, `journalEntries`,
  `pendingExtractions`, and `reviewOutcomes`. Reason: the build-plan entry requires the commit to be
  all-or-nothing; a single transaction gives that guarantee directly. Alternatives: a sequence of
  existing single-store mutators (`createCropEvent`, `addLessonToCropType`, `addReviewOutcome`, …) —
  rejected because each opens its own auto-commit transaction, so a mid-sequence failure would leave
  a partial commit.
- 2026-12-22: `addLessonToCropType` does **not** participate as a separate call; its append semantics
  (read the `CropType`, append a `{ id, text, createdAt }` lesson, put it back) are performed inside
  the commit transaction on the transaction's `cropTypes` store. Reason: calling
  `addLessonToCropType` would open its own transaction, breaking atomicity; folding the write in keeps
  the lesson subject to the same rollback. Alternatives: change `addLessonToCropType`'s signature to
  accept an external transaction/store — rejected to avoid changing a function used by other callers
  (the Crop Type screen, "Notes for next season") for no benefit here. The implementer may extract a
  small pure helper shared by both paths if it reduces duplication.
- 2026-12-22: The outcome value is derived by a new pure function `reviewOutcomeValue` in
  `lib/review/cardState.ts`, and `commitReview` imports it. Reason: `cardState.ts` is the established
  home of review-loop logic (D-115) and the rule is pure and unit-testable without a DOM; keeping it
  there avoids a new `lib/` module (and a new `ARCHITECTURE.md` §2 row). D-113 already mandates the
  writer (8e-5) derive the stored value. Alternatives: a new `lib/review/reviewOutcome.ts` module
  (more surface for one small function); inline in `commitReview` (not unit-testable in isolation).
- 2026-12-22: Committed `CropEvent`s are written with `weatherC: null` and `weatherIcon: null` and
  `photos: []`. Reason: neither per-event weather nor photo attachment is in this phase's Done-when;
  photos are planned for 8e-6. D-128 below records the weather decision from
  [issue #149](https://github.com/apoorva89/garden-journal/issues/149).

Draft durable decision to add to `docs/DECISIONS.md` on merge:

> ### D-127 — Done commits in one transaction via `commitReview`
> **Type:** Technical
> **Status:** Current
> **Date:** 2026-12-22
> **Phase:** 8e-5
> **Context:** Tapping Done must commit every confirmed review card, record an outcome per card,
> finalize the entry, and delete the `PendingExtraction`, with an all-or-nothing guarantee
> (build plan 8e-5; D-041, D-086, D-097). The commit spans six stores and includes a lesson append,
> which `addLessonToCropType` (D-033) normally performs in its own transaction.
> **Decision:** `commitReview` in `lib/db.ts` performs the whole commit in one `readwrite`
> transaction over `cropEvents`, `generalNotes`, `cropTypes`, `journalEntries`, `pendingExtractions`,
> and `reviewOutcomes`. It reads the entry and `PendingExtraction` inside the transaction, writes a
> `CropEvent`/`GeneralNote`/lesson for each confirmed card by its effective event type, writes one
> `ReviewOutcome` per card, sets `extractionReviewedAt` and reapplies the D-097 `needsSync` rule,
> deletes the `PendingExtraction`, and returns every affected record — the updated entry, the created
> `CropEvent`/`GeneralNote`/`ReviewOutcome` records, any `CropType` updated by a lesson append, any
> problem `CropEvent` marked resolved, and the deleted `PendingExtraction` (invariant 11, D-036). The lesson append
> is performed inside this transaction, not by calling `addLessonToCropType`, so it rolls back with
> the rest. The outcome value is derived by the pure `reviewOutcomeValue(review)` in
> `lib/review/cardState.ts` (extending the D-115 module): `dismissed` for a dismissed card,
> `added_manually` for a confirmed card with null `extracted`, `confirmed_after_edit` for a confirmed
> card with `edits`, else `confirmed_as_is`. Committed `CropEvent`s carry `photos: []` (8e-6) and
> null weather.
> **Alternatives:** Chaining existing single-store mutators — rejected, each opens its own
> auto-commit transaction, so a mid-chain failure leaves a partial commit. Changing
> `addLessonToCropType` to take an external transaction — rejected, needless churn to a shared
> function. A separate `lib/review/reviewOutcome.ts` module — rejected, one small pure function fits
> in `cardState.ts`.
> **Consequences:** Done is atomic; dismissed and edited cards stay measurable via the outcome store
> after the `PendingExtraction` is deleted (D-086). 9a reads committed events by `CropEvent.entryId`.

- 2026-12-22: **D-128: Defer Timeline weather beyond 9a** → Keep weather on journal entries and defer
  Timeline weather beyond 9a. In 8e-5, leave `weatherC` and `weatherIcon` null on committed crop events.
  If Timeline weather is added later, read it from the linked entry only when weather is available and
  the dates match. Reason: Done remains available without weather under D-097, so a later sync can fill
  it in. Alternatives considered: copy weather at Done or display linked entry weather in 9a.

- 2026-12-22: The user approved the four actionable review findings on PR #151.
  §3 now includes pending-card coverage, a D-097 comment, and the D-127 formatting
  and D-128 decision log updates. These additions leave runtime behaviour unchanged.

- 2026-12-22 (`c6e7027`, PR #151 A3) — Keep returning the updated crop supplied to `put`. AC-2 compares it with the stored clone, so a second read would add work without changing the return contract.

- 2026-12-22: Use router.replace with the existing Back destination so Done returns to Sync or Journal without adding a completed review to history. A fixed Journal destination would lose the Sync context. Keep selected review IDs in component state, clear them on undo or edit, and retain them after a failed commit. Persisting selections would change the storage contract and carrying them across edits could resolve a different problem. Reuse the saving guard to prevent concurrent card changes and duplicate submissions.

- 2026-12-22: Clear the Done error after an edit persists and when Add missed event opens its draft. Opening an existing card for editing alone leaves the error intact. A2 is informational. Keep the AC-11 assertion and leave #153 separate.

- 2026-12-22 A4 — Keep the same linked problem through the notes edit and re-confirm without Undo so the edit test isolates the save path. Both tests require a visible, unchecked checkbox after re-confirmation.

## 12. Outcomes & retrospective

### Unit 1 outcome

[PR #151](https://github.com/apoorva89/garden-journal/pull/151) delivered the six-store commit and outcome helper (AC-1–AC-9). Unit 2 remains pending until Unit 1 merges. The Done handler, Mark resolved control and AC-10–AC-14 are still outstanding. No new follow-up issue was documented. Existing [#149](https://github.com/apoorva89/garden-journal/issues/149) supplied D-128.

### What went well

All nine acceptance tests failed before implementation (`24c5ba2`, §9). AC-8 forced the final delete to fail after earlier writes, then checked all six stores. Both reviewers approved both rounds. The four approved follow-ups changed tests and documentation only.

### What was harder than expected

AC-8 passed under forks but failed under vmForks with visually identical values. The suspected cause was a prototype difference across realms (§10). The approved comparison checks stored values and separately proves the review timestamp is absent. Review also caught that D-128 had reached §11 without reaching the durable decision log.

### Process changes

The user declined both recommendations for Unit 1. The template and runbook remain unchanged.

1. In `docs/exec-plans/TEMPLATE.md` §7, require a check after resolving §8 questions that every new numbered §11 decision appears in §3 under `docs/DECISIONS.md`, with its owning unit and the standard separator.
2. In `docs/flow/RUNBOOK.md` Step 4a, tell test writers comparing fake-indexeddb clones with input objects to use structural equality plus explicit absence assertions for omitted keys. Reserve strict prototype checks for criteria that require them.

### Workflow evidence

**Reviewer findings** — PR #151, round 1 at `5a35c04` and round 2 at `c6e7027`.

- A1 — Pending rejection covered in `c6e7027`. A accepted the post-source test as coverage of existing behaviour in round 2.
- A2 — Documented why D-097 reduces to a weather check after finalization (`c6e7027`).
- A3 — Returned crop matches the stored value. No change (§11, AC-2).
- B1 — Added D-128 to `docs/DECISIONS.md` (`c6e7027`).
- B2 — Restored the separator before D-127 (`c6e7027`).
- Round 2 A — Missing records, incomplete cards, missing instances and invalid problems lack direct guard tests. Accepted outside AC-1–AC-9. AC-8 covers rollback.
- Round 2 B — **VERIFIED** `lib/db.ts` at `c6e7027` already awaits both `entries.put` and `extractions.delete` before `tx.done`. No change needed.
- Round 2 B — Direct invocation in the pending-card test differs from the optional calls in AC-9. Accepted as a style observation.

**Human calls**

- Step 3, 2026-12-22T18:18:19Z — Requested direct corrections and approval, bypassing another revision and review cycle. The branch incorporated D-125 and D-126 before approval (orchestration log).
- [#149](https://github.com/apoorva89/garden-journal/issues/149) — Deferred Timeline weather beyond 9a because weather can arrive after Done and dates can differ. Event weather stays null (§11 D-128).
- Step 4c, 2026-12-22T19:36:30Z — Resolved the AC-8 stop by approving structural equality and an absence check without an extra read. Default-pool verification passed (`54e9f50`).

**Pre-merge manual testing**

None.

**Verification coverage**

None.

**Workflow friction**

- The Step 3.5 log at 18:29:24Z records stale Q-1 and 9a references after #149. The Step 4c stop is documented in §10.
- **UNKNOWN** The supplied PR export omits comment dates. §9 uses reviewed SHAs for ordering.

**Improvements and follow-through**

- 1 — proposed. No later-phase evidence.
- 2 — proposed. No later-phase evidence.

**Feature outcomes**

- `1c38751` and AC-1–AC-9 establish persistence, finalization and rollback at the library boundary. User-facing behaviour awaits Unit 2 (§4).

### Unit 2 outcome

[PR #154](https://github.com/apoorva89/garden-journal/pull/154) delivered the Done handler, Mark resolved control, and AC-10–AC-14. Three review rounds and two fix rounds completed with no blockers. The fix rounds addressed `commitFailed` clearing on edit-save and add-missed-event (A1/B1) and Mark resolved reset paths (A4). Manual testing on the installed iPhone PWA covered the accessible steps of AC-10 through AC-13. AC-14 commit error remains unverified on device.

### What went well (Unit 2)

All six Chromium cases failed before implementation. Both stale alert tests failed before the source fix. A4 added coverage of existing behavior without changing source. Both reviewers approved all three rounds.

### What was harder than expected (Unit 2)

Waiting for the Journal URL before reopening Review fixed the AC-11 WebKit race. The separate service worker timeout reproduced on main (#153). The alert tests target the exact message including hidden elements to distinguish it from the route announcer and detect stale alerts behind dialogs. All ten focused A4 cases passed against a fresh export.

### Process changes (Unit 2)

No `PROCESS IMPROVEMENT` entries appear in the orchestration-breaks log for the Unit 2 runs. None proposed.

### Workflow evidence (Unit 2)

**Reviewer findings**

- A1/B1 — `commitFailed` not cleared in `saveEdit` or `addMissedEvent`. Identified independently by both A and B in round 1 at `c75e13c`. Repro tests in `b179b9f`; source fix in `dba9089`. Both reviewers approved in round 2. **VERIFIED** (repro output in fix report: "expected 0 commit alerts and found one").
- A4 — Mark resolved reset paths (undo→re-confirm and edit→re-confirm) untested; not AC-mandated. Identified by reviewer A in round 2 at `dba9089`. Two Playwright tests added in `8be2f9b` covering both paths. Reviewer A confirmed coverage in round 3.
- Round 3 A — `updateStatus` alert clearing untested for confirm/dismiss/undo paths; edit-save and add-missed-event regressions have dedicated tests. Minor, defensive. No change made.
- Round 3 B — Navigation normally unmounts the component after Done. The reviewer considered a silent navigation failure theoretical.

**Human calls**

- The user requested A4 coverage and confirmed the installed iPhone PWA as the only manual test target. Human approval applies to `8be2f9b`.

**Pre-merge manual testing**

- The user confirmed the Sync return path, removal of the Review link, offline completion, checkbox visibility and defaults, both checkbox choices, the Tomato lesson, layout and readability. They also confirmed Mark resolved resets after Undo and editing.

**Verification coverage**

- CI passed on HEAD `8be2f9b`: test (12m7s), deploy (10s).
- Playwright verified stored event and resolution values, direct navigation and reopening, request interception and rollback. The iPhone UI cannot expose stored resolution values or force a write failure. No device network trace was taken.

**Improvements and follow-through**

None for Unit 2.

**Feature outcomes**

- `f888ee4` completes the commit path: Done writes confirmed cards to `cropEvents`/`generalNotes`/`CropType.lessons`, records one `ReviewOutcome` per card, sets `extractionReviewedAt`, applies the D-097 `needsSync` rule, and deletes the `PendingExtraction` — all in one transaction. Mark resolved (AC-10, AC-12) closes a linked problem in the same commit. Human on-device testing on the installed iPhone PWA confirmed the end-to-end flow.
