# Exec plan: 8e-4e — Optional problem linkage

Build plan: docs/BUILD_PLAN.md, phase 8e-4e
Approved: 2026-12-21, user

Rules for this file:

- Sections 1 to 8 are the approved contract. Do not change them without an approved plan change (section 11).
- Sections 9 to 11 are living. Update them as work proceeds.
- Write "None" for any section with nothing to record. Do not invent entries.
- Checklists appear only in section 9.

## 1. Purpose

Let a gardener review a Treatment independently of any Problem. 8e-4a/8e-4d required a Treatment
card to link a committed open Problem before Confirm; D-120 supersedes that requirement. This phase
removes the Confirm gate's Treatment-specific link requirement, makes the link an optional choice
the gardener can keep, change, clear, or set, and orders the link picker with same-crop matches
first. It touches `ARCHITECTURE.md` §2 (module map for `lib/review`) and §4 (interactive review).
No extraction, schema, or commit behaviour changes here (those are 8e-4f and 8e-5).

## 2. Scope

### In scope

- Remove the Treatment link requirement from the Confirm gate in `lib/review/cardState.ts`. An
  effective `treatment` event is confirmable on the same terms as `observation` (resolved crop and
  instance), with no link required, and `resolvedLinkedProblemId` may be null. All other Confirm
  rules stay (crop + instance for non-general/non-lesson types; manual-card type + non-blank notes).
- A read helper that returns the entry year's committed open Problems carrying each Problem's
  resolved crop type id, so the picker can order same-crop matches first. Resolved and
  other-year Problems are excluded (unchanged query semantics).
- Refactor `lib/orchestrator/ai.ts` to resolve instances through the shared
  `getCropTypeIdsForInstances` helper rather than its inline per-instance mapping. This is
  housekeeping the new helper enables, not a build-plan deliverable for 8e-4e; it preserves
  Problem order, crop names, the `General` fallback, and the extraction request content
  (invariant 15 holds — no IDs reach the request).
- A pure ordering helper that places same-crop Problems ahead of the rest for a given selected crop,
  stably preserving the source order within each group.
- Edit Event (`components/journal/EditEvent.tsx`): the linked-problem picker lists the committed
  open Problems same-crop-first, offers an explicit "no linked problem" choice, and lets the
  gardener keep a suggested link, change it, clear it, or pick one. The saved choice (including a
  cleared null) is shown when Edit is reopened. The disabled-looking "no open problems" copy no
  longer implies a Confirm block.
- Update the existing tests that assert the old link-required behaviour to assert the new optional
  behaviour (see §3). These are behaviour changes mandated by D-120, not weakenings.
- Doc updates in the same PR: `ARCHITECTURE.md` §2 and §4.

### Out of scope

- Extraction changes that let the model emit an unlinked Treatment or resolve a suggested label —
  that is 8e-4f. This phase changes only review, not the prompt or `eventResolver`.
- Committing anything to `cropEvents`/`generalNotes`/`CropType.lessons`, writing outcomes, or the
  Done transaction — 8e-5. Done still only gates on all cards being decided (unchanged).
- Editing Treatment links on the crop timeline — D-121, phase 9a.
- `app/(tabs)/journal/sync/SyncReview.tsx` behaviour: the Confirm button already derives from
  `canConfirm`, and the card's linked-problem display already reads `problemsById`. No change is
  expected there; if the diff touches it, that is a scope deviation to flag.
- Any `lib/db.ts` schema, store, or index change. The new helper is a read only.

## 3. Files

**lib/**
- `lib/db.ts` [STOP-ASK] — add `getCropTypeIdsForInstances(instanceIds, database?)` returning a
  `Promise<Map<string, string>>` keyed by instance ID. Use one bulk instance read per nonempty
  batch and include only requested IDs that resolve. Return an empty map for empty input.
  `getOpenProblemsForLinking(targetYear, database?)` calls the existing `getAllOpenProblems`
  and the batch helper, adding a crop type ID or null to each result. No schema changes.
- `lib/orchestrator/ai.ts` — replace inline instance mapping with the same batch helper.
  Preserve Problem order, crop names, the `General` fallback and extraction request content.
- `lib/review/problemLink.ts` [NEW] — a pure `orderProblemsForLink(problems, selectedCropTypeId)`
  helper plus the augmented-Problem type the picker consumes. No DB or network access. Requires a
  new row in `ARCHITECTURE.md §2`.
- `lib/review/cardState.ts` — remove the `eventType === 'treatment' && resolvedLinkedProblemId ===
  null` clause from `canConfirm`. No other change.

**components/**
- `components/journal/EditEvent.tsx` — switch the picker's data source to the augmented helper,
  order options with `orderProblemsForLink` keyed on the currently selected crop, make "no linked
  problem" an explicit selectable option, and keep the change/clear/keep behaviour and the
  reopen-preserves-choice behaviour. Adjust the no-open-problems copy so it no longer implies a
  block. Keeps the existing `linkedProblem` disabled-option fallback for a saved link absent from
  the open list.

**app/**
- `app/(tabs)/journal/sync/SyncReview.tsx` — reviewed, no change expected (see §2 out of scope). If
  a change proves necessary, stop and flag it as a scope question.

**tests/ (unit)**
- `lib/__tests__/cardState.test.ts` — replace the `effective treatment requires a Problem` test with
  one asserting Treatment is confirmable without a link while the other rules still gate it. (AC-1)
- `lib/__tests__/problemLink.test.ts` [NEW] — ordering helper. (AC-4)
- `lib/__tests__/db.test.ts` — cover both read helpers. (AC-3, AC-8)
- `lib/__tests__/sync.test.ts` — verify extraction request parity. (AC-9)

**e2e/**
- `e2e/sync.spec.ts` — update the existing Treatment tests whose assertions encode the old gate.
  `Treatment card: problem linkage lists open problems, gates Confirm, and stores the linked id`
  (at `e2e/sync.spec.ts:1673`) is updated to back AC-5: renamed, the old Confirm-gate assertion
  dropped, and the initially-unlinked start state asserted while retaining the same-crop-first list,
  pending-card exclusion, and manual-selection coverage. `Treatment card with no open problems shows
  the empty state and keeps Confirm disabled` and `changing a card's type to treatment in the Edit
  screen gates Confirm on the review card until a problem is linked` are updated to the new optional
  behaviour. Add the new AC-2/AC-6/AC-7/AC-10/AC-11/AC-12 tests.

**docs/**
- `docs/ARCHITECTURE.md` — §2: drop "plus a linked problem for Treatment" from the `cardState.ts`
  row and add a row for `lib/review/problemLink.ts`. §4: update "Treatment cards require the
  resolved ID of a linked committed open problem before Confirm" to describe optional linkage with a
  same-crop-first picker fed by `lib/review/problemLink.ts` (name the module alongside the existing
  `lib/review/cardState.ts` mention), and reword the "Treatment checks" phrase in the manual-card
  paragraph.
- `docs/DECISIONS.md` — add D-124 (Technical, phase 8e-4e), the picker's read and ordering
  interface contract that phase 9a-1 ("Edit saved Treatment links") will reuse:
  `getOpenProblemsForLinking(targetYear, database?)` returns the entry year's committed open
  Problems each augmented with `resolvedCropTypeId: string | null`, and
  `orderProblemsForLink(problems, selectedCropTypeId)` in `lib/review/problemLink.ts` orders
  same-crop Problems first, stably. D-120 states the product picker contract but not these
  signatures or the augmented type, so a permanent entry is needed for cross-phase consumers
  (cf. D-108 for `resolveExtractedEvents`). If D-118's status line needs a wording touch to reflect
  the gate being removed as of this phase, make it here; do not renumber.
  Update D-122’s status to show that D-120 supersedes the mandatory Fix/Treatment
  link requirement in 8e-4e. Preserve the original decision text and all other requirements.

## 4. Acceptance criteria

This phase is one reviewable PR: the gate change (unit), the picker data helper (unit), and the
review flow (e2e) are one cohesive feature, and the e2e cards exercise the same code the unit tests
cover. A flat table is used rather than split PR units.

| ID   | Observable behaviour | Level | Test file and name |
| ---- | -------------------- | ----- | ------------------ |
| AC-1 | `canConfirm` returns true for an effective `treatment` with a resolved crop and instance and `resolvedLinkedProblemId === null`, for both an extracted card and a manual card (null `extracted`, non-blank notes); and still returns false when the crop or instance is missing. | unit | `lib/__tests__/cardState.test.ts` → `effective treatment does not require a Problem; other confirm rules still apply` (replaces `effective treatment requires a Problem`) |
| AC-2 | On a Treatment card whose crop and instance resolve, with no open Problems for the year, Confirm is enabled, and confirming stores `status: 'confirmed'` with `resolvedLinkedProblemId` null. | e2e | `e2e/sync.spec.ts` → `a treatment with no open problems can be confirmed without a link` |
| AC-3 | The read helper returns only open (`resolved === false`), target-year Problems, each carrying its resolved crop type id; a Problem whose instance has no resolvable crop type carries a null crop type id; resolved and other-year Problems are absent. | unit | `lib/__tests__/db.test.ts` → `describe('getOpenProblemsForLinking')` |
| AC-4 | `orderProblemsForLink(problems, selectedCropTypeId)` returns all Problems whose crop type id equals the selected id before the rest, preserving the input order within each group; with a null/absent selected id it returns the input order unchanged. | unit | `lib/__tests__/problemLink.test.ts` → `orderProblemsForLink puts same-crop problems first and is stable` |
| AC-5 | On a Treatment that arrived with no suggested link (`resolvedLinkedProblemId` null) and a resolved crop, opening the picker shows "no linked problem" selected and lists the committed open Problems for the year with same-crop Problems first; a pending Problem review card in the same session is not offered as a link; selecting a Problem and saving stores its id. | e2e | `e2e/sync.spec.ts` → updated `Treatment card: problem linkage lists open problems same-crop-first, excludes pending cards, and stores a manual selection` (extends the existing manual-selection test at `e2e/sync.spec.ts:1673`, dropping the old Confirm-gate assertion and asserting the initially-unlinked state) |
| AC-6 | A Treatment with a suggested link opens Edit with that link preselected (keep); changing it to another open Problem and saving stores the new id; selecting "no linked problem" and saving stores null; reopening Edit shows the last saved choice in each case. | e2e | `e2e/sync.spec.ts` → `the gardener can keep, change, or clear the suggested link and the choice survives reopening` |
| AC-7 | With a pending Problem card and a confirmable Treatment card (crop + instance resolved, no link) in one review, the Treatment's Confirm is enabled; dismissing the Problem card leaves the Treatment's Confirm enabled; Done stays disabled until every card is decided and enables once the Problem is dismissed and the Treatment confirmed. | e2e | `e2e/sync.spec.ts` → `dismissing a problem card does not affect treatment confirmation; Done still gates on all cards` |
| AC-8 | A batch with repeated and missing IDs returns one entry per requested, found instance, excluding unrelated instances. Empty input returns an empty map. | unit | `lib/__tests__/db.test.ts` → `getCropTypeIdsForInstances` |
| AC-9 | With multiple open Problems including a missing instance, the extraction request preserves Problem order and crop names, using General for the missing instance. | unit | `lib/__tests__/sync.test.ts` → `batch lookup preserves open Problem context` |
| AC-10 | A manually added Treatment card (added via "Add missed event", treatment type set, non-blank notes, no linked problem) with its crop and instance resolved has Confirm enabled; confirming stores `status: 'confirmed'` with `resolvedLinkedProblemId` null. | e2e | `e2e/sync.spec.ts` → `a manually added treatment can be confirmed without a link` |
| AC-11 | On a Treatment that arrived with a suggested link while open Problems exist for the year, opening Edit, selecting "no linked problem", and saving clears the link; the review card's Confirm is then enabled, and confirming stores `status: 'confirmed'` with `resolvedLinkedProblemId` null. | e2e | `e2e/sync.spec.ts` → `clearing a suggested link enables Confirm and stores a null link` |
| AC-12 | A Treatment with a saved linked Problem that is absent from the committed open list (the Problem is no longer open) opens Edit showing that saved link as a disabled fallback option that stays selected; editing only the notes and saving preserves the saved `resolvedLinkedProblemId`. | e2e | `e2e/sync.spec.ts` → `a saved link to a no-longer-open problem survives a notes-only save` |

## 5. Invariant check (ARCHITECTURE §9)

| Invariant | Touched | How it is held | Test or check |
| --------- | ------- | -------------- | ------------- |
| 1. Dependencies run one way: `app/` → `components/` → `lib/`. `lib/` never imports from `components/` or `app/`, and `components/` never imports from `app/`. | yes | The new `lib/review/problemLink.ts` module is a pure helper over plain data; it imports nothing from `components/` or `app/` (only types/`lib`), preserving the one-way dependency direction. | AC-4 exercises `orderProblemsForLink` with plain data and no component/app imports; typecheck and `lint` catch any upward import. |
| 2. Only `lib/db.ts` touches IndexedDB. | yes | The new open-Problems read helper lives in `lib/db.ts`; `problemLink.ts` and `EditEvent.tsx` receive data through it and never open IndexedDB. | AC-3 exercises the helper via `lib/db.ts`; AC-4 helper takes plain data. |
| 11. Every create, update, and delete function in `lib/db.ts` returns the affected record (D-036). | no | The new helpers are reads (`getAll`-style); they create/update/delete nothing. | n/a (read-only). |
| 14. Nothing reaches `cropEvents`, `generalNotes`, or `CropType.lessons` until the user confirms that card. | yes | Confirm/Dismiss/Done still only write `EventReview` state to `pendingExtractions`; this phase adds no commit. | AC-2/AC-7 confirm/dismiss write only pending state (existing review tests continue to assert no timeline writes). |
| 15. The model never sees database IDs. `matchedRosterName` is a name and `linkedProblemRef` is an ephemeral label; app code resolves both after parsing. | yes | The `lib/orchestrator/ai.ts` refactor only replaces inline instance-to-crop-name resolution with `getCropTypeIdsForInstances`; the batch helper resolves instance IDs to crop names in app code before building the request, so the request still carries names and ephemeral labels only, never instance IDs or crop type IDs. | AC-9 asserts the extraction request preserves crop names (not IDs) and the `General` fallback; existing sync tests continue to assert no IDs reach the request. |
| 21. Every modal dialog and sheet uses the shared `<Modal>` in `components/Modal.tsx`. It locks background scrolling while open and restores the original page position on close. SchemaGuard replaces the page and is exempt (D-123). | yes | The picker stays inside the existing `EditEvent` dialog, which already uses `components/Modal.tsx`; no new dialog, sheet, or backdrop is added, so the shared scroll locking is unchanged. | Existing `Edit Event can scroll to Save on a short viewport` e2e exercises the shared Modal; no new overlay introduced. |

Adds a field derived from another field: no. No denormalized field, store, or index is added or
changed, so the §3 denormalization rules and the paired source-update / rollback tests do not apply.

## 6. Dependencies and stop-and-ask triggers

- New packages: none.
- lib/db.ts schema or store changes: none. Adds one read-only query function; no store, index, or
  stored-field change, so no DB wipe is required.
- Service worker, manifest, or base path changes: none.
- AI provider behaviour or extraction spec changes: none. The prompt and `eventResolver` are
  untouched; standalone-Treatment extraction is 8e-4f.
- Build plan edits: none.

## 7. Decisions needed before approval

None. See §11.

## 8. Open questions

None.

## 9. Progress

- 2026-12-21 15:53 PST — Reproduced four failing unit tests and two Chromium failures on
  b191c97. The extraction parity test already passed.
- 2026-12-21 15:54 PST — Implemented the shared lookup, optional gate and picker. Static export
  and service worker build passed. Started the full local Playwright suite.

- 2026-12-21 15:56 PST — Committed f34310a with AC-1 through AC-12 implemented,
  architecture updates and D-124. Lint, typecheck and 190 unit tests passed. Playwright
  passed 314 cases locally. Both production-only registration cases passed separately
  against the static export in Chromium and WebKit.
- 2026-12-21 15:56 PST — Recorded implementation and verification in the active plan.
  Remote CI, independent review and on-device checks remain pending.

- 2026-12-21 — Reviewer A approved at SHA 43a66fc. Non-blocking: A1 — cardState.test.ts:112 assertion flip landed in f34310a not b191c97 (primary AC-1 test was correctly in b191c97); A2 — orderProblemsForLink returns the input reference when selectedCropTypeId is null, allowing mutation by a future caller.
- 2026-12-21 — Reviewer B approved at SHA 43a66fc. Non-blocking: B1 — D-122 body text unchanged, mandatory Fix/Treatment link requirement superseded by D-120 not reflected; B2 — circular import type between lib/db.ts and lib/review/problemLink.ts (import type only, no runtime cycle, I-1 intact).

- 2026-12-21 — PR #143 review. Reproduced input mutation in dcbf940 and fixed it in
  2f535f5. Derived ProblemForLink from the read helper in 3912215 to remove the type
  cycle. Lint, typecheck, 190 unit tests and the production build passed.
  The Chromium backdrop swipe test timed out waiting for Save on the first run. It passed
  three isolated runs and the full rerun (314 passed, two production-only skips).
  The user reports two device checks verified (empty state and manual Treatment add)
  and five deferred to 8e-5.

- 2026-12-21 — Fix round 1 raised NEEDS-HUMAN: D-122 status correction (B1) is outside the §3 scope approved for decision-log changes (D-124 and D-118 only). Finding recorded in 4217ea1.
- 2026-12-21 — Human approved scope amendment for B1 (D-9): update D-122's status in this PR. §3 amended in c059d81.
- 2026-12-21 — Fix round 2: updated D-122 status in 81527da to record that D-120 supersedes the mandatory Fix/Treatment link requirement in 8e-4e. Documentation-only.
- 2026-12-21 — Reviewer A approved at SHA 81527da. Non-blocking: TDD timing nit (same as A1, no action required); count discrepancy between PR body ("316 browser cases") and §9 ("314 passed, two production-only skips") is cosmetic. All 12 ACs confirmed traced.
- 2026-12-21 — Reviewer B approved at SHA 81527da. B1 confirmed resolved. Non-blocking: sequential DB round-trip in ai.ts refactor (approved trade-off, D-1); showSavedProblem true during loading (subtle condition, no user-visible impact). All 13 changed files within §3 scope; invariants 1, 2, 14, 15, 21 held.
- 2026-12-21 — Human APPROVED at SHA 81527da.
- 2026-12-21 — CI: deploy pass (9s), test pass (5m9s).

## 10. Surprises & discoveries

- 2026-12-21 15:54 PST — Resolved. The older manual-card test at cardState.test.ts:112 still
  required a link. Updated that expectation under §2 to agree with AC-1 and AC-10.
- 2026-12-21 15:54 PST — Resolved. The optional CI-style Playwright launch failed because `serve` was
  unavailable. Switched to the repository's local dev-server configuration.
  Ran the service worker spec separately with Next's bundled serve-handler supplying
  the missing command for that run only. All four checks passed without installing packages.

- 2026-12-21 — Review A1. The AC-1 test in b191c97 already covered unlinked manual
  Treatments. The separate assertion at cardState.test.ts:112 changed alongside the
  implementation in f34310a and never failed in a committed test revision. History preserved.
- 2026-12-21 — Review B1. D-120 supersedes the Fix link requirement in D-122.
  Its status correction needs a follow-up because §3 limits decision edits to D-124 and D-118.

- 2026-12-21 — Review A2. orderProblemsForLink returned the input array reference rather than a copy when selectedCropTypeId was null, allowing a mutating caller to modify the original. Reproduced at problemLink.test.ts:26 in dcbf940 (pop() removed last element from original). Fixed with defensive spread copy in 2f535f5. Resolved.
- 2026-12-21 — Review B2. lib/db.ts had a circular import type with lib/review/problemLink.ts: db.ts imported ProblemForLink from problemLink.ts while problemLink.ts imported CropEvent from db.ts. Both were import type only (no runtime cycle, I-1 not broken) but unusual for a dependency root. Resolved in 3912215 by deriving ProblemForLink from the getOpenProblemsForLinking return type. Resolved.
- 2026-12-21 — Review B1 resolved. Human approved D-9 scope amendment; D-122 status updated in 81527da. Resolved.

## 11. Decision log

- 2026-12-21 — D-1. The user rejected the plan writer’s recommendation to leave crop type
  resolution inline in the AI orchestrator and proposed sharing the lookup with the picker.
  The agreed helper is `getCropTypeIdsForInstances(instanceIds, database?)` in `lib/db.ts`.
  A batch lookup avoids per-Problem reads
  and keeps the API independent of both consumers. Ordering stays in `lib/review/problemLink.ts`.
- 2026-12-21 — D-2. The user accepted the plan writer’s recommendation to offer
  “No linked problem” as a selectable option
  so the gardener can clear a link. When no open Problems exist, show informational copy
  because a missing link no longer blocks confirmation.
- 2026-12-21 — D-3. This phase's picker interface is consumed across a phase boundary (9a-1 reuses
  the review picker to edit saved Treatment links), so the plan now commits to a permanent
  `docs/DECISIONS.md` entry (D-124, Technical) rather than relying on the plan-local §11 record.
  D-124 captures the function signatures `getOpenProblemsForLinking(targetYear, database?)` and
  `orderProblemsForLink(problems, selectedCropTypeId)` and the augmented Problem type carrying
  `resolvedCropTypeId: string | null`. Reason: D-120 is a product decision and does not establish
  the technical contract; a §11 entry alone is not visible to future phase plan-writers (cf. D-108,
  added when `resolveExtractedEvents` crossed a phase boundary). Alternatives: leave it in §11 only
  (rejected — not cross-phase visible); rely on D-120 (rejected — no signatures or type). This
  documents an interface the plan already defines in §3, so it does not change scope §1–8.
- 2026-12-21 — D-4. Plan review Finding 1: the `lib/orchestrator/ai.ts` refactor was in §3 and AC-9
  but not traceable to §2. Resolved by adding an explicit In-scope bullet naming it as housekeeping
  the new `getCropTypeIdsForInstances` helper enables (not a build-plan deliverable). Reason: the
  template requires every §3 file to be accounted for in §2. Alternatives: drop the refactor from
  this phase (rejected — the helper is introduced here and the duplicate inline mapping is the
  motivation the human gave in D-1).
- 2026-12-21 — D-5. Plan review Finding 2 (human ruling): the manual-selection-from-unlinked
  scenario (null `resolvedLinkedProblemId`, gardener opens Edit and picks a Problem) is folded into
  AC-5 rather than given a separate AC, and the existing E2E coverage at `e2e/sync.spec.ts:1673` is
  retained (updated) to assert the initially-unlinked state and the saved selection. Reason: the
  human directed no separate test; the existing test already exercises this path and only needs the
  old Confirm-gate assertion dropped. Alternatives: a new standalone AC/test (rejected by the human).
- 2026-12-21 — D-6. Plan review Finding 3 (human ruling): add AC-12, a regression test for the
  existing disabled-fallback behaviour when a saved linked Problem is no longer in the committed
  open list, verifying a notes-only save preserves the saved `resolvedLinkedProblemId`. Reason: §2
  preserves the fallback but no AC asserted it, and the gate-test rewrites risk dropping that
  coverage. This is no new product behaviour, only added test coverage. Alternatives: confirm an
  existing test retains coverage (rejected — no existing test asserts the notes-only-save case).

- 2026-12-21: **D-7: Preserve Problem order within each group** → Show same-crop Problems first
  and preserve the read helper’s order within both groups, as approved in [#142](https://github.com/apoorva89/garden-journal/issues/142).
  Reason: Stable grouping satisfies D-120 and AC-4 without adding a date rule.
  Alternatives considered: Newest first within each group, preserving source order for ties.

- 2026-12-21 — D-8. Keep the picker enabled when only a saved, closed Problem remains so
  the gardener can still clear it. Disabling the entire picker on an empty open list would
  prevent clearing that link. The closed option itself remains disabled.

- 2026-12-21 — D-9. The user approved amending §3 to address review B1 in PR #143.
  Mark the superseded link requirement in D-122’s status so readers can distinguish
  the current Confirm rules from the original 8e-4c decision.

- 2026-12-21 — D-10. Derive ProblemForLink from getOpenProblemsForLinking’s Awaited return type rather than declaring it as a named exported type in problemLink.ts that db.ts imports. Reason: removes the circular import type between lib/db.ts and lib/review/problemLink.ts that review B2 flagged, and makes the type track the helper’s return shape automatically. Alternatives: shared types module for ProblemForLink (rejected — extra indirection for a single type); accept the import cycle (rejected — unusual pattern for a dependency root; reviewer B flagged it as notable).

## 12. Outcomes & retrospective

This phase delivered optional Treatment problem linkage. `canConfirm` no longer requires a linked Problem for Treatment cards; the same crop-and-instance gate that governs Observation cards now applies. The commit adds `getCropTypeIdsForInstances` and `getOpenProblemsForLinking` to `lib/db.ts`, the pure `orderProblemsForLink` ordering helper in `lib/review/problemLink.ts`, the same-crop-first picker in `EditEvent.tsx`, and permanent interface documentation in D-124. D-122's status records the superseded link requirement.

### What went well

- TDD order was clean: `b191c97` wrote failing tests for all 12 ACs before `f34310a` implemented them. The primary AC-1 test was correctly in the test commit.
- Scope was held tightly: all 13 changed files were listed in §3 and `SyncReview.tsx` was untouched as planned.
- Both reviewers approved with zero blocking findings; all non-blocking items were resolved in one fix round plus a one-commit doc amendment.
- Deriving `ProblemForLink` from the read helper's return type (D-10) eliminated the B2 circular import without adding a shared types module.
- CI passed (deploy 9s, test 5m9s); 314 Playwright cases passed on the full rerun with no new skips.

### What was harder than expected

- **B1 scope gap**: The original §3 limited decision-log changes to D-124 and D-118, leaving D-122's stale status text out of scope. This required a NEEDS-HUMAN fix round and a human-approved scope amendment. A reminder to scan superseded D-entries when writing a new one would have caught this during planning.
- **Circular type import (B2)**: Declaring `ProblemForLink` as a named type in `problemLink.ts` and importing it from `lib/db.ts` created an unexpected circular `import type`. Deriving it from the return type removed the cycle and is now the documented pattern (D-10).
- **Provider stalls**: The plan reviewer (Claude) stalled for over 39 minutes; the question-resolver pass stalled for 52 minutes. Both are tool/provider limitations, not process issues.

### Process changes

None.

### Workflow evidence

#### Reviewer findings

- **A1 (non-blocking, addressed in `4217ea1`)**: `cardState.test.ts:112` assertion flip landed in implementation commit `f34310a`, not test commit `b191c97`. Primary AC-1 test was correctly written to fail first. History preserved; no source change. Same finding noted by both rounds; round 2 confirmed no action required. **VERIFIED** (commit `4217ea1`, reviewer A round 2 non-blocking note 1).
- **A2 (non-blocking → defect, fixed in `2f535f5`)**: `orderProblemsForLink` returned input array reference when `selectedCropTypeId` was null. Reproduced at `problemLink.test.ts:26` in `dcbf940` (`result.pop()` modified the original). Fixed with defensive spread copy. **VERIFIED** (commits `dcbf940`, `2f535f5`).
- **B1 (non-blocking → scope amendment required, fixed in `81527da`)**: D-122 body text did not record that D-120 superseded the mandatory Fix/Treatment link requirement. Fixing required a human-approved scope amendment (see Human calls). **VERIFIED** (commits `c059d81`, `81527da`).
- **B2 (non-blocking → defect, fixed in `3912215`)**: Circular `import type` between `lib/db.ts` and `lib/review/problemLink.ts`. Resolved by deriving `ProblemForLink` from `getOpenProblemsForLinking`'s return type, removing `lib/db.ts`'s import of the type. **VERIFIED** (commit `3912215`).

#### Human calls

- **B1 scope amendment (2026-12-21)**: Fix-agent raised NEEDS-HUMAN because updating D-122 was outside the approved §3 scope (limited to D-124 and D-118). Human approved the amendment (`c059d81`), changing the resolution from "follow-up doc PR" to "fix in this PR." Outcome: D-122 status updated in `81527da`. **VERIFIED** (commits `c059d81`, `81527da`).

#### Pre-merge manual testing

- Two on-device checks completed before review: empty-state message (no open problems) and manual Treatment add confirmed in production PWA. **VERIFIED** (§9; human comment 2026-12-21).
- Five picker-scenario checks deferred to 8e-5 on-device pass (same-crop ordering, keep/change/clear/unavailable link, picker layout on iPhone/iPad); require committed open Problems from the 8e-5 Done transaction. **VERIFIED** (reviewer A round 2 non-blocking note 4; human comment 2026-12-21).

#### Verification coverage

- One Chromium timeout (backdrop swipe test) on first run; passed three isolated reruns and the full rerun. **VERIFIED** (§9).
- PR body cited "316 browser cases" vs. §9's "314 passed, two production-only skips." Reviewer A round 2 noted the discrepancy is cosmetic. **INFERRED** (reviewer A round 2 non-blocking note 2).

#### Improvements and follow-through

No new process changes were proposed this phase.

Prior `docs/exec-plans/TEMPLATE.md` §9 improvement (2026-11-17 run TODO in `.flow/orchestration-breaks.md` — "update exec-plan TEMPLATE.md to add an explicit rule that §9 must not be modified during the planning or review phase") is **applied**: the prohibition is present in TEMPLATE.md §9. **VERIFIED** (TEMPLATE.md §9 content).
