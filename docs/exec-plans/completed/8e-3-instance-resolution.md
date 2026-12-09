# Exec plan: Instance resolution

Build plan: docs/BUILD_PLAN.md, phase 8e-3
Approved: apoorva89, 2026-12-07 (confirmed in the workflow conversation)

Rules for this file:

- Sections 1 to 8 are the approved contract. Do not change them without an approved plan change (section 11).
- Sections 9 to 11 are living. Update them as work proceeds.
- Write "None" for any section with nothing to record. Do not invent entries.
- Checklists appear only in section 9.

## 1. Purpose

Phase 8e-3 adds the missing-instance gate to the extraction review. For a review card with a
resolved crop whose event is not a `lesson`, the app looks up the crop's instance for the event's
resolved year. If one exists, it sets `EventReview.resolvedInstanceId` and the card confirms
normally; if none exists, the card shows a blocking notice and Confirm stays disabled until the
user creates an instance through `InstanceQuickCreate` (D-050, D-051, D-095). `general` events and
`lesson` events skip the check, because they commit as `GeneralNote` or `CropType.lessons` records
and write no `CropEvent` (D-094, D-095). This phase touches `ARCHITECTURE.md` §4 (the review view
in the sync pipeline) and the trust boundary in §9 invariant I-14 (still nothing reaches the three
timeline stores in this phase — the Done commit is 8e-5). It does not change the `lib/db.ts` schema.

## 2. Scope

### In scope

- Extend the Confirm-enable predicate `canConfirm` in `lib/review/cardState.ts` (D-115) so that a
  non-`general`/non-`lesson` event **with** a resolved crop requires `resolvedInstanceId !== null`.
  `general` and `lesson` events stay enabled regardless of crop or instance; a
  non-`general`/non-`lesson` event with **no** resolved crop stays disabled. The predicate still
  reads only fields of the `EventReview` it is passed.
- Instance resolution in the review view (`app/(tabs)/journal/sync/SyncReview.tsx`): on load, for
  each card that needs an instance (event type is not `general`/`lesson` and `resolvedCropTypeId` is
  non-null), look up the crop's instances and find one whose `year` equals the year of the card's
  `resolvedDate` (D-108). If one is found and the card's `resolvedInstanceId` is null, set it to that
  instance's id. When resolution changes any card's `resolvedInstanceId`, persist the updated
  `PendingExtraction` once through `savePendingExtraction`.
- A blocking notice on each card that needs an instance but has none for the resolved year. Tapping
  the notice opens `InstanceQuickCreate` (below). While `resolvedInstanceId` is null on such a card,
  Confirm is disabled (follows from `canConfirm`). `general`/`lesson` cards and cards with a resolved
  instance show no notice.
- A new shared component `components/crops/InstanceQuickCreate.tsx` (D-051) that creates one
  `CropInstance` for a fixed `cropTypeId` and a prefilled `year`, with optional `variety` and source
  (nursery name) prefill. For a `nursery_pickup` card it is opened prefilled with `extracted.variety`
  and `extracted.nurseryName` where supplied. The source defaults to Nursery when a nursery name
  is supplied and Seed otherwise. For other event types, the crop and year are prefilled and the
  variety is blank. On create it
  returns the new instance; the review view sets that card's `resolvedInstanceId` to the new id and
  persists the `PendingExtraction`; the notice disappears and Confirm becomes enabled.
- Unit tests for the extended `canConfirm`, and e2e tests for the review-view behaviour above.
- Doc updates: `ARCHITECTURE.md` §2 (the `cardState.ts` row and a components note for
  `InstanceQuickCreate`) and §4 (the review view now resolves instances and may show the blocking
  notice); a draft `docs/DECISIONS.md` D-116 recording the realized `InstanceQuickCreate` contract as
  a cross-phase interface (see §11).

### Out of scope

- Committing anything to `cropEvents`, `generalNotes`, or `CropType.lessons` (8e-5). Done still
  performs no commit in this phase; its gate (`isReviewComplete`) is unchanged.
- The Edit Event screen and "Add missed event" (8e-4), including the inline "create a new crop"
  affordance that 8e-4 will reuse from `InstanceQuickCreate`. This phase builds the component with a
  fixed `cropTypeId`; it does not add crop-type search or crop-type creation.
- Retrofitting the phase-4c tag-sheet missing-instance nudge to use the `InstanceQuickCreate`
  component. The nudge described by D-050 (and the shared component of D-051) does not appear to be
  wired in the current code even though the build plan lists 4c as Done; see §8 Q-1. This phase builds
  `InstanceQuickCreate` for the review view only and changes nothing in the New Entry flow.
- Changing an existing `CropInstance`. When an instance for the crop and year already exists, it is
  used as-is; its `variety` and `source` are never overwritten from the extraction (build-plan 8e-3:
  "An existing instance is never changed from those values"). The prefill applies only to a
  newly created instance.
- The "Mark resolved" checkbox on confirmed Fix cards (8e-5, D-071), re-run and staleness handling
  (8f-2, 8f-3), and photo attachment (8e-6).
- Any `lib/db.ts` schema change. `EventReview.resolvedInstanceId` already exists (nullable) from 8b/
  8d-4; `createCropInstance` and `getCropInstancesByType` already exist. No new store, index, or field,
  and no DB wipe.

## 3. Files

Single PR unit — the predicate change and the review-view wiring are tightly coupled and are best
reviewed together.

**lib/**
- `lib/review/cardState.ts` — modified. `canConfirm` gains the instance requirement for a
  non-`general`/non-`lesson` event with a resolved crop. No signature change (still `(review)`).

**components/**
- `components/crops/InstanceQuickCreate.tsx` — new shared component (D-051). Props: required
  `cropTypeId: string`, `cropName: string` (for display), `year: number`; optional `variety?: string`
  and `nurseryName?: string` prefill (source defaults to nursery when a nursery name is supplied,
  otherwise to Seed); callbacks `onCreated(instance: CropInstance)` and `onCancel()`.
  Creates the instance via `createCropInstance`. Imports only from `lib/`.

**app/**
- `app/(tabs)/journal/sync/SyncReview.tsx` — modified. Loads the resolved crops' instances, resolves
  each eligible card's instance for the resolved year and persists `resolvedInstanceId` when it
  changes, renders the blocking notice and the `InstanceQuickCreate` sheet, and persists the new id
  after a create.

**tests/**
- `lib/__tests__/cardState.test.ts` — modified. The existing
  `canConfirm follows D-094/D-095 across event type and crop combinations` case changes: an
  `observation` card with a resolved crop but `resolvedInstanceId: null` now expects `false`, and a
  new assertion covers the same card with `resolvedInstanceId` set expecting `true`. `general`,
  `lesson` (with and without crop), and no-crop cases are unchanged. This is a deliberate behaviour
  change — 8e-2 explicitly deferred the instance condition to 8e-3 — not a weakening of coverage.

**e2e/**
- `e2e/sync.spec.ts` — modified. A new `describe` block "Interactive review: instance resolution"
  holds the new e2e ACs. The seed helpers are extended to seed `cropInstances` records (a crop
  instance with a given `cropTypeId` and `year`) so a card's crop can have or lack an instance for
  the resolved year; existing seeding behaviour is preserved.

**docs/**
- `docs/ARCHITECTURE.md` — two updates:
  - §2 `lib/` table, `cardState.ts` row: note that `canConfirm` also enforces the instance
    requirement for a non-`lesson`/non-`general` event with a resolved crop (D-095). Add a
    components note that `components/crops/InstanceQuickCreate.tsx` is the shared instance-creation
    form (D-051).
  - §4 (review view): state that for a card with a resolved crop and a non-`lesson` event the view
    resolves the crop's instance for the card's resolved year and sets `resolvedInstanceId`; when
    none exists it shows a blocking notice and Confirm stays disabled until the user creates one
    through `InstanceQuickCreate`, which sets `resolvedInstanceId`.
- `docs/DECISIONS.md` — add draft D-116 (see §11) documenting the realized `InstanceQuickCreate`
  contract as a cross-phase interface (consumed by 8e-4 and a future 4c retrofit).

## 4. Acceptance criteria

Each criterion is a test case. Write the test first and confirm it fails for the right reason.

| ID   | Observable behaviour | Level | Test file and name |
| ---- | -------------------- | ----- | ------------------ |
| AC-1 | `canConfirm` returns `false` for a non-`general`/non-`lesson` event with a resolved crop and `resolvedInstanceId: null`, and `true` for the same card with `resolvedInstanceId` set; it still returns `true` for `general`, for `lesson` with or without a resolved crop, and `false` for a non-`general`/non-`lesson` event with no resolved crop. | unit | `lib/__tests__/cardState.test.ts` — "canConfirm follows D-094/D-095 across event type and crop combinations" (extended with the instance condition) |
| AC-2 | Opening the review with a non-`lesson` card whose resolved crop has one `CropInstance` for the card's resolved year shows no instance notice and an enabled Confirm; the stored `EventReview.resolvedInstanceId` equals that instance's id, and that `CropInstance` record is unchanged (same `variety` and `source`). | e2e | `e2e/sync.spec.ts` — "a card whose crop has an instance for the year resolves it and shows no notice" |
| AC-3 | Opening the review with a non-`lesson` card whose resolved crop has no `CropInstance` for the card's resolved year shows the blocking notice and a disabled Confirm; the stored `EventReview.resolvedInstanceId` stays null. | e2e | `e2e/sync.spec.ts` — "a card whose crop has no instance for the year shows the blocking notice and disabled Confirm" |
| AC-4 | Tapping the notice on such a card opens `InstanceQuickCreate` with the crop fixed to the card's crop and the year field set to the card's resolved year; for a `nursery_pickup` card whose `extracted` has `nurseryName` and `variety`, those fields are also prefilled and the source is nursery. | e2e | `e2e/sync.spec.ts` — "the notice opens InstanceQuickCreate prefilled with crop and year, and with nursery name and variety for a nursery pickup" |
| AC-5 | After creating the instance through `InstanceQuickCreate`, exactly one `CropInstance` exists for that crop and year, the notice is gone, Confirm is enabled, and the stored `EventReview.resolvedInstanceId` equals the created instance's id; no request is issued to the AI or weather endpoints during the create. | e2e | `e2e/sync.spec.ts` — "creating the instance clears the notice, enables Confirm, and stores resolvedInstanceId with no network call" |
| AC-6 | Opening the review with a `general` card and a `lesson` card that has a resolved crop shows no instance notice on either, Confirm is enabled on both without any instance, and the stored `resolvedInstanceId` for both stays null. | e2e | `e2e/sync.spec.ts` — "general and lesson cards skip the instance check" |
| AC-7 | Tapping the notice on a card whose `extracted` supplies neither `nurseryName` nor `variety` (including a `nursery_pickup` card with those fields empty) opens `InstanceQuickCreate` with the crop fixed and the year set, the variety field blank, and the source set to Seed. | e2e | `e2e/sync.spec.ts` — "the notice opens InstanceQuickCreate with blank variety and Seed source when no nursery name or variety was extracted" |
| AC-8 | When the resolved crop has more than one `CropInstance` for the card's resolved year, resolution sets `EventReview.resolvedInstanceId` to the earliest instance by `createdAt` (and by `id` order when `createdAt` ties), and that choice is stable across repeated review loads. | e2e | `e2e/sync.spec.ts` — "a crop with multiple instances for the year resolves deterministically to the earliest" |
| AC-9 | On a card with no instance for the resolved year, tapping the notice to open `InstanceQuickCreate` and then cancelling (`onCancel`) without creating closes the form, leaves the blocking notice visible, keeps Confirm disabled, creates no `CropInstance`, and leaves the stored `EventReview.resolvedInstanceId` null. | e2e | `e2e/sync.spec.ts` — "cancelling InstanceQuickCreate leaves the notice and disabled Confirm and creates no instance" |

## 5. Invariant check (ARCHITECTURE §9)

| Invariant | Touched | How it is held | Test or check |
| --------- | ------- | -------------- | ------------- |
| 1. Dependencies run one way: `app/` → `components/` → `lib/`. `lib/` never imports from `components/` or `app/`, and `components/` never imports from `app/`. | yes | `cardState.ts` imports only the `EventReview` type from `lib/db`; `InstanceQuickCreate` (in `components/`) imports only from `lib/db`; `SyncReview` (in `app/`) imports both. No reverse import. | Code review; the new component imports nothing from `app/`. |
| 2. Only `lib/db.ts` touches IndexedDB. | yes | Instance reads/creates and the `resolvedInstanceId` persist all go through existing `lib/db.ts` functions (`getCropInstancesByType`/`getAllCropInstances`, `createCropInstance`, `savePendingExtraction`). The component and view hold no direct IndexedDB access. | Code review; AC-2/AC-5 exercise the stored path. |
| 5. All writes go to IndexedDB first. Save paths make no network calls. | yes | The new writes this phase adds — persisting `resolvedInstanceId` and creating a `CropInstance` — go to IndexedDB and make no network call. | AC-5 asserts zero AI/weather requests during the create. |
| 11. Every create, update, and delete function in `lib/db.ts` returns the affected record (D-036). | no | No `lib/db.ts` mutation function is added or changed; `createCropInstance` and `savePendingExtraction` already return their record. | n/a |
| 13. Weather and AI calls happen only in the sync orchestrator, started by the user, never at save. | yes | Resolving and creating an instance make no provider or weather call. | AC-5 (route interception asserts no AI/weather request). |
| 14. Nothing reaches `cropEvents`, `generalNotes`, or `CropType.lessons` until the user confirms that card. | yes | This phase writes nothing to those three stores; it only creates a `CropInstance` (a prerequisite, not one of the three timeline stores) and updates `resolvedInstanceId` inside the `PendingExtraction`. The Done commit is deferred to 8e-5. | AC-2/AC-5 write only to `cropInstances` and `pendingExtractions`; no timeline write is made. |
| 10. All indexes are single-field (§3). | no | No new index. The instance lookup uses the existing single-field `by-cropTypeId` index and filters by `year` in memory (D-037). | n/a |

Adds a field derived from another field: no. `resolvedInstanceId` is a one-time resolved reference
set during review (from the crop and the resolved year), not a denormalized field that cascades from
a source field, so no cascade tests are required.

## 6. Dependencies and stop-and-ask triggers

- New packages: none.
- `lib/db.ts` schema or store changes: none. `EventReview.resolvedInstanceId` already exists
  (nullable), as do `createCropInstance` and `getCropInstancesByType`/`getAllCropInstances`. No new
  store, index, or field, and no change to any stored field's type, nullability, or shape. No DB
  wipe required.
- Service worker, manifest, or base path changes: none.
- AI provider behaviour or extraction spec changes: none. `extracted.nurseryName`/`extracted.variety`
  are read only, consumed as prefill; `ExtractedEventSchema` is unchanged.
- Build plan edits: none.

## 7. Decisions needed before approval

None. The three design decisions (whether to build the shared `InstanceQuickCreate` now, how and when
to persist `resolvedInstanceId`, and the tie-break when more than one instance exists for the crop
and year) were resolved while writing; see §11. The 4c-retrofit question is non-blocking and recorded
in §8.

## 8. Open questions

None.

## 9. Progress

Checklist, mandatory. Timestamped in UTC. Record the failing-test step as well as the passing step,
so the order of work is visible. (Implementer adds entries starting at step 3; empty until then.)

- [x] 2026-12-08 03:34 UTC — Confirmed the approved baseline fails because Confirm ignores a missing instance, the review leaves the stored instance ID null, and the notice is absent.

- [x] 2026-12-08 03:39 UTC — Passed lint, typecheck, 175 unit tests, the static and service-worker build, and all 182 Playwright tests against the production export.
- [x] 2026-12-08 03:39 UTC — Committed the instance resolution, quick-create form, and architecture and decision updates in `032f6ba`.
- [x] 2026-12-08 22:38 UTC — Added review coverage for a failed instance backfill and a retry after a failed link. Both cases passed in Chromium and WebKit. Set D-116 to Current as requested in review.
- [x] 2026-12-08 — Reviewer A, round 1 (sha 1958e40): APPROVED. Non-blocking: `loadFailed` branch untested; retry-after-link-failure path untested.
- [x] 2026-12-08 — Reviewer B, round 1 (sha 1958e40): APPROVED. Non-blocking: D-116 status "Draft for review" is not a valid DECISIONS.md status; correct value is "Current".
- [x] 2026-12-08 — Reviewer A, round 2 (sha bd8ac5a): BLOCKING. Load-time backfill and quick-create callback write a full PendingExtraction from an earlier snapshot; a concurrent two-tab scenario could overwrite a confirmed or dismissed card status.
- [x] 2026-12-08 — Reviewer B, round 2 (sha bd8ac5a): BLOCKING. (1) Concurrent two-tab submission of InstanceQuickCreate can create duplicate CropInstance records for the same crop and year. (2) Same stale-write concern as reviewer A.
- [x] 2026-12-08 — Human decision: deferred both multi-tab concurrency findings to issue #126; no source changes in this phase. Both findings are outside the AC set and outside the single-user offline-first scope of 8e-3.
- [x] 2026-12-08 — Reviewer A, round 3 (sha bd8ac5a): APPROVED. Deferred concurrency findings confirmed as outside the AC set. Non-blocking: `bd8ac5a` mixes D-116 status change and test coverage in one commit.
- [x] 2026-12-08 — Reviewer B, round 3 (sha bd8ac5a): APPROVED. D-115 body now slightly stale (doesn't mention `resolvedInstanceId` requirement); forward-looking note and `ARCHITECTURE.md §2` cover intent. Multi-tab findings confirmed as not violating any §9 invariant.
- [x] 2026-12-08 — Human APPROVED. Manual testing passed. Device and individual on-device checks were not enumerated.
- [x] 2026-12-08 — CI passed: `test` (4m 44s, job 147877194226) and `deploy` (9s, job 147880141405).

## 10. Surprises & discoveries

- 2026-12-08 03:35 UTC — ESLint hit ENOENT while Playwright recreated test-results. Resolved by rerunning lint with the results directory stable.
- 2026-12-08 03:36 UTC — All instance-resolution browser cases passed. The full dev run had one WebKit navigation timeout on Settings. The two-worker dev rerun reproduced the timeout. Resolved for release verification by running against the production static export with the CI Playwright configuration. All 182 passed, including WebKit navigation and service worker coverage. The development-server timeout remains reproducible.
- 2026-12-08 — Reviewer A round 2 blocking — load-time backfill and quick-create callback write a stale full extraction, potentially overwriting a confirmed or dismissed card status in a concurrent two-tab scenario. Deferred to issue #126, resolved 2026-12-08 by human decision.
- 2026-12-08 — Reviewer B round 2 blocking — concurrent two-tab InstanceQuickCreate submission can create duplicate CropInstance records for the same crop and year. Deferred to issue #126, resolved 2026-12-08 by human decision.

## 11. Decision log

- 2026-12-07: The human approved Seed as the fallback source for AC-7 in the workflow
  conversation. `InstanceQuickCreate` defaults to Nursery with a supplied nursery name and
  Seed otherwise. Updated the scope, component contract, acceptance criterion, and draft D-116.

- 2026-12-07: Build the shared `InstanceQuickCreate` component now, in
  `components/crops/InstanceQuickCreate.tsx`, rather than inlining an instance form in the review
  view. Reason: D-051 mandates a shared instance-creation component with a required `cropTypeId`, a
  prefilled year, and optional variety/source prefill; 8e-4 ("create a new crop inline") and a future
  4c retrofit reuse it. The component currently has one consumer (the review view); that is expected
  under D-051. Alternatives: an inline form in `SyncReview.tsx` (rejected — duplicates work 8e-4 and
  4c will share and contradicts D-051); extending `NewCropForm` (rejected — it is a monolithic
  screen with crop-type search this phase does not need). Realized contract recorded as draft D-116
  below.
- 2026-12-07: Resolve each eligible card's instance on review load and persist `resolvedInstanceId`
  through `savePendingExtraction` once per load when resolution changes a value (a one-time backfill;
  8d-4 leaves it null), and persist again after an `InstanceQuickCreate` create. Reason: the
  build-plan "Done when" requires that a card whose crop has an instance "sets `resolvedInstanceId`",
  and 8e-5 reads it at commit, so it must be stored; persisting at resolution time gives a directly
  observable stored value and keeps `canConfirm` a pure read of `review.resolvedInstanceId`.
  Alternatives: resolve only in memory and persist lazily at Confirm/Done (rejected — leaves the
  stored value absent until Confirm and couples instance resolution to the status write). This write
  is not a network save-path and touches none of the three timeline stores, so I-5/I-13/I-14 hold.
- 2026-12-07: The year used for instance lookup and for prefilling `InstanceQuickCreate` is the year
  of the card's `resolvedDate` (D-108), which is guaranteed to lie in the entry's calendar year.
  Reason: D-108 states 8e-3 "reads the resolved year for instance lookup"; using `resolvedDate`
  keeps the lookup and the later committed-event year (8e-5) consistent. Alternatives: read the
  entry's `date`/`yearMonth` directly (rejected — equivalent today but duplicates the resolution
  rule and could drift from D-108).
- 2026-12-07: When more than one `CropInstance` exists for the crop and the resolved year, resolve to
  the earliest by `createdAt` (deterministic, with a stable fallback to `id` order). Reason: the
  normal case is one instance per crop per year; a deterministic tie-break avoids a non-reproducible
  choice. Alternatives: pick an arbitrary record (rejected — non-deterministic); block Confirm until
  the user disambiguates (rejected — out of scope and not required by the build plan).
- 2026-12-07: **D-117: Reconcile build-plan 4c status; schedule the tag-sheet nudge retrofit after
  8e-3** → The build-plan 4c entry no longer claims Done: it is corrected to reflect that the
  missing-instance nudge (D-050) and the shared `InstanceQuickCreate` (D-051) were not wired into the
  New Entry tag sheet. The actual tag-sheet retrofit is scheduled as its own work after 8e-3 completes,
  and the 4c entry is modified to account for 8e-3 now creating `components/crops/InstanceQuickCreate.tsx`
  (the retrofit reuses that component rather than building it). Nothing in 8e-3 changes. The build-plan
  edit itself goes through the human (AGENTS.md: "Editing the build plan. Scope changes go through the
  human first"); this decision records the human's approval of the direction, not a licence for an
  agent to edit `BUILD_PLAN.md` unprompted. Resolves §8 Q-1 (Issue #124). Reason: D-050/D-051 are
  Current decisions with intact rationale, so the nudge should be built, not dropped — but not in 8e-3;
  the immediate low-cost correction is to stop the build plan asserting something false, and the
  retrofit rides along after this phase once `InstanceQuickCreate` exists. Alternatives considered:
  drop/deprecate the nudge by superseding D-050 (rejected — rationale still holds; the review-view
  check only catches crops mentioned in text, D-070); do nothing and leave 4c marked Done (rejected —
  keeps the build plan inaccurate and resurfaces in 8e-4).

- 2026-12-07: Use a native modal dialog and a read-only year. The dialog provides modal focus and
  keyboard cancellation, and the fixed year ensures the instance can satisfy the review card.
  Alternatives considered: manually manage focus in an overlay or allow a year that would not
  match the card.
- 2026-12-07: Apply a created instance to every unresolved eligible card for the same crop and
  year in the current extraction. This clears notices for cards that now have a match and avoids
  duplicate creations from the same review. Alternative considered: require a reload for other
  cards to see the instance.
- 2026-12-07: Let the form await the consumer callback and retain the created record if linking
  fails. A retry then saves the review link without creating a second instance. Alternative
  considered: close the form and rely on reloading to backfill the link.
- 2026-12-07: Surface review-load failures with a reload message. Rendering cards before the
  instance backfill is saved could show a Confirm action whose instance link is not durable.
  Alternative considered: render cards with the in-memory resolution after a failed write.

- 2026-12-08: Deferred multi-tab stale-write and duplicate-instance findings to issue #126 rather than fixing in this phase. Both were raised as BLOCKING by reviewers A and B in round 2. The human approved the deferral on the basis that these are genuine concurrency edge cases outside the AC set; the app is single-user offline-first; `resolveInstances` already handles multiple instances deterministically; and no AC asserts single-tab-only behaviour. When issue #126 is picked up, regression tests should be written first.
- 2026-12-08: Set D-116 status to `Current` in `docs/DECISIONS.md` (from non-standard "Draft for review"), prompted by Reviewer B round 1 non-blocking finding. The component is built and shipped; `Current` is the correct status per the DECISIONS.md status vocabulary. Applied in fix commit `bd8ac5a`.

Draft durable decision to add to `docs/DECISIONS.md` on merge:

> ### D-116 — `InstanceQuickCreate` shared component contract
> **Type:** Technical
> **Status:** Current
> **Date:** 2026-12-07
> **Phase:** 8e-3
> **Context:** D-051 specified a shared `InstanceQuickCreate` component but it was not realized in
> code. Phase 8e-3 needs it in the review view to create a crop's instance for the entry's year, and
> 8e-4 ("create a new crop inline") and a future phase-4c nudge retrofit will reuse it.
> **Decision:** `components/crops/InstanceQuickCreate.tsx` is the shared instance-creation form. Its
> props are a required `cropTypeId: string`, a display `cropName: string`, and a prefilled
> `year: number`; optional `variety?: string` and `nurseryName?: string` prefill (source defaults to
> Nursery when a nursery name is supplied and Seed otherwise); and callbacks `onCreated(instance: CropInstance)` and
> `onCancel()`. It creates exactly one `CropInstance` via `createCropInstance` and never updates an
> existing one. It performs no crop-type search or crop-type creation; the `cropTypeId` is fixed by
> the caller.
> **Alternatives:** Inline the instance form per consumer (duplicates logic across the review view,
> 8e-4, and 4c); extend `NewCropForm` (couples a quick-create to a full screen with crop-type search).
> **Consequences:** The review view (8e-3), the Edit Event screen's inline create (8e-4), and a future
> 4c retrofit share one creation form and prefill contract.

## 12. Outcomes & retrospective

### What was delivered

All nine acceptance criteria (AC-1 through AC-9) are implemented, tested, and passing in CI. `canConfirm` now requires `resolvedInstanceId !== null` for a non-general/non-lesson event with a resolved crop (AC-1). The review view resolves and persists the instance id on load (AC-2, AC-3, AC-8), renders a blocking notice with disabled Confirm when no instance exists (AC-3, AC-9), applies the earliest-instance tie-break (AC-8), skips the check for `general` and `lesson` cards (AC-6), and opens `InstanceQuickCreate` prefilled with crop, year, and optionally variety and nursery name (AC-4, AC-7). Creating an instance clears the notice, enables Confirm, and stores the id with no network call (AC-5); cancelling leaves the card blocked and creates no instance (AC-9). Two additional browser tests added in the fix round cover the `loadFailed` path and the retry-after-link-failure path. D-116 added to `docs/DECISIONS.md` (Status: Current). `ARCHITECTURE.md §2` and §4 updated for instance resolution and the new shared component.

Nothing in the approved scope was deferred or dropped.

### What differed from the plan

Two browser tests (backfill failure, retry-link failure) were added beyond the original nine AC tests. These cover implementation decisions recorded in §11 and are classified as gap coverage, not scope changes.

Multi-tab concurrency findings (stale-state overwrites, duplicate instances on concurrent submit) were raised as BLOCKING in review round 2 and deferred to issue #126 with human approval. No AC or delivered behaviour in the single-tab case was affected.

### What went well

- TDD was clean: test commits `2dcb819` and `8794e04` precede the source commit `032f6ba`; a failing baseline was confirmed before implementation began.
- AC coverage was sufficient for review round 1 to find only gap-coverage issues (error handling paths), not AC failures.
- Each AC had a test asserting observable state (stored `resolvedInstanceId`, UI visibility, Confirm enablement), not just function execution.
- The fix round addressed all three non-blocking round-1 findings in a single commit.
- Lint, typecheck, 175 unit tests, and production build passed on the first implementation attempt.
- The multi-tab concurrency concern was identified, triaged, and deferred cleanly without requiring source changes.
- CI `test` and `deploy` gates both passed on HEAD.

### What was harder than expected

- Two full review rounds were required because both reviewers independently raised a multi-tab concurrency concern in round 2 that was outside the AC set. Human triage was needed to close the BLOCKING verdict.
- The first retro-writer attempt (2026-12-07T21:43:00Z) could not write to the portfolio files due to a Claude provider allowlist restriction, requiring an orchestrator-level correction and a re-run.
- Multiple orchestration retries were required due to sandbox permission issues: branch creation denied (succeeded on retry with escalation), Chromium e2e launch failures, Claude session limit hit before a verdict, and an empty retro result rejected by the runner.

### Process changes

No `PROCESS IMPROVEMENT` entries were found in the orchestration-breaks log. The following improvements are proposed based on observations from this phase's runs:

1. **`docs/flow/RUNBOOK.md`, Step 4.5** — The exec-plan commit check is already in the runbook text, but was not run before `gh pr create` in this phase, requiring a correction commit after the PR was opened (2026-12-07T20:13:36Z). Make the check a named sub-step ("4.5a — Verify exec plan is committed") with the shell command on its own line so it reads as a discrete gate rather than embedded prose.

2. **`.flow/` Claude provider configuration for the retro-writer role** — The retro-writer prompt grants both `docs/portfolio-evidence.md` and `docs/portfolio-verified.md`, but the Claude provider allowlist for the retro-writer role permits writes only to the plan file. This caused the first retro-writer attempt to fail on portfolio writes and required an orchestrator-level correction (2026-12-07T21:43:00Z, 21:45:07Z, and the current re-run). Add `docs/portfolio-evidence.md` and `docs/portfolio-verified.md` to the allowed write paths in the retro-writer's Claude provider configuration.

### Workflow evidence

**Reviewer findings**

- Reviewer A, round 1 (sha 1958e40): two non-blocking gap findings — `loadFailed` path untested, retry-after-link-failure path untested. Both resolved in fix commit `bd8ac5a`. **VERIFIED** (fix report in PR comment history.)
- Reviewer B, round 1 (sha 1958e40): one non-blocking finding — D-116 status "Draft for review" is non-standard; correct value is "Current". Resolved in `bd8ac5a`. **VERIFIED**
- Reviewer A, round 2 (sha bd8ac5a): one BLOCKING finding — stale-state backfill could overwrite user decisions in a multi-tab scenario. Deferred to issue #126 by human decision. **VERIFIED** (human APPROVED verdict in PR comment history.)
- Reviewer B, round 2 (sha bd8ac5a): two BLOCKING findings — (1) duplicate CropInstance on concurrent two-tab submit; (2) same stale-write concern. Both deferred to issue #126. **VERIFIED**
- Reviewer A, round 3 non-blocking: `bd8ac5a` mixes D-116 status change and test coverage in one commit. Not addressed (commit already pushed). **INFERRED**
- Reviewer B, round 3 non-blocking: D-115 body now slightly stale re: `resolvedInstanceId`. Not addressed in this PR; forward-looking note in D-115 and `ARCHITECTURE.md §2` cover intent. **INFERRED**

**Human calls**

- Human deferred multi-tab stale-write and duplicate-instance findings to issue #126 rather than requiring a source fix. This changed the round-2 BLOCKING verdict to APPROVED; rationale was that the findings are outside the phase's AC set and outside the offline-first single-user scope of 8e-3. **VERIFIED** (PR comment history.)

**Pre-merge manual testing**

- Four on-device checks listed in the PR body remained pending at review. The human reported manual testing passed (device and individual checks not enumerated). Device-specific verification remains unconfirmed. **INFERRED** (PR comment: "The project owner reports that manual testing passed"; no device or check list was supplied.)

**Verification coverage**

- None. All CI gates passed: `test` (4m 44s, job 147877194226) and `deploy` (9s, job 147880141405).

**Improvements and follow-through**

1. Runbook Step 4.5 exec-plan check (item 1 above) — **proposed**; not yet applied.
2. Retro-writer Claude allowlist (item 2 above) — **proposed**; not yet applied. This gap caused the current re-run.
</content>
</invoke>
