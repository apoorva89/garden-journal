# Exec plan: Card states and Done gate

Build plan: docs/BUILD_PLAN.md, phase 8e-2
Approved: apoorva89, 2026-12-04 (confirmed in the workflow conversation)

Rules for this file:

- Sections 1 to 8 are the approved contract. Do not change them without an approved plan change (section 11).
- Sections 9 to 11 are living. Update them as work proceeds.
- Write "None" for any section with nothing to record. Do not invent entries.
- Checklists appear only in section 9.

## 1. Purpose

Phase 8e-2 turns the read-only extraction review (8d-5) into an interactive one. Each card gains
Confirm and Dismiss actions with undo, persisted in the entry's `PendingExtraction`, and the review
view gains a Done button that is enabled only once every card is confirmed or dismissed. Nothing is
committed to the crop timeline yet — this phase builds the card-state machine and the Done gate that
8e-5 will act on. It touches `ARCHITECTURE.md` §4 (sync pipeline / review view) and the trust
boundary in §5/§9 invariant I-14 (nothing reaches `cropEvents`, `generalNotes`, or `CropType.lessons`
until the user confirms — and in this phase, even confirming writes nothing).

## 2. Scope

### In scope

- Confirm and Dismiss buttons on each review card in the review view
  (`app/(tabs)/journal/sync/SyncReview.tsx`).
- Card-state rule: Confirm is enabled for a `general` event, a `lesson` event (with or without a
  resolved crop), or any event with a resolved crop (`resolvedCropTypeId` non-null); disabled
  otherwise (D-094, D-095). The instance condition for non-lesson events with a resolved crop is
  added in 8e-3, so in this phase such a card has Confirm enabled.
- Dismiss is available on every card regardless of resolution.
- Undo: a confirmed card shows a visible Undo control (accessible name "Undo confirmation") and a
  dismissed card shows a visible Undo control (accessible name "Undo dismissal"). Activating the
  control returns the card to `pending`, which re-disables the Done button until the card is decided
  again. A `pending` card shows no Undo control. This replaces the repeat-tap-to-undo behaviour from
  the original build-plan entry (see §11).
- Persistence: each state change writes the updated `EventReview.status` into the entry's
  `PendingExtraction` so the state survives closing and reopening the app.
- A Done button on the review view, disabled while any card is `pending`, enabled once every card is
  `confirmed` or `dismissed`.
- A new pure-predicate module `lib/review/cardState.ts` holding the Confirm-enable rule and the
  Done-gate rule, unit-tested and imported by the review view.

### Out of scope

- Committing anything to `cropEvents`, `generalNotes`, or `CropType.lessons` (8e-5). The Done button
  is gated in this phase but performs no commit; its click handler is wired in 8e-5. Done when #6 of
  the build-plan entry requires that confirming or dismissing writes nothing to those stores.
- The Edit Event screen and Add missed event (8e-4). Cards remain read-only for content; the `edits`
  overlay and manually added (`extracted: null`) cards are 8e-4. In this phase every card has a
  non-null `extracted`, and the effective event type is `extracted.eventType`.
- The instance-resolution check and `resolvedInstanceId` (8e-3).
- The "Mark resolved" checkbox on confirmed Fix cards (8e-5, D-071).
- Re-run and staleness handling (8f-2, 8f-3) and the Keep acknowledgement (D-096).
- Any `lib/db.ts` schema change: `EventReview.status`, `EventReview.edits`, and
  `PendingExtraction.acknowledged` already exist from earlier phases. No DB wipe is needed.

## 3. Files

**lib/**
- `lib/review/cardState.ts` — new module. Pure predicates `canConfirm(review)` and
  `isReviewComplete(events)`. No DB or network access. (New `lib/` module → requires the
  `ARCHITECTURE.md` §2 row listed below.)

**app/**
- `app/(tabs)/journal/sync/SyncReview.tsx` — modified. Adds Confirm/Dismiss buttons per card, the
  Done button, local card-state management, and persistence through `savePendingExtraction`.

**tests/**
- `lib/__tests__/cardState.test.ts` — new. Unit tests for `canConfirm` and `isReviewComplete`.

**e2e/**
- `e2e/sync.spec.ts` — modified.
  - The test-helper `seedPendingExtraction` gains an optional parameter to seed an arbitrary array of
    `EventReview` cards (various event types and crop-resolution states), so the new tests can set up
    confirmable and non-confirmable cards. The existing `withCard` behaviour is preserved.
  - A new `describe` block, "Interactive review: card states and Done gate", holds the new e2e ACs.
  - The existing test "review view shows read-only cards resolved from stored IDs" is updated:
    cards now carry Confirm and Dismiss buttons, so its `card.getByRole('button')).toHaveCount(0)`
    assertion is replaced by asserting the Confirm and Dismiss buttons are present. The assertions
    that entry text stays read-only (no `input`/`textarea`/`contenteditable`, D-072), that the crop
    name and notes resolve from stored IDs, and that no raw roster name or problem label leaks, all
    remain unchanged. This is a deliberate behaviour change (cards are no longer read-only as of
    8e-2), not a weakening of coverage.

**docs/**
- `docs/ARCHITECTURE.md` — three updates:
  - Add a §2 `lib/` table row:
    `| `lib/review/cardState.ts` | Pure predicates for the review loop: `canConfirm` (Confirm-enable
    rule, D-094/D-095) and `isReviewComplete` (Done gate). No DB or network access. |`
  - §4 (review pipeline): mention `lib/review/cardState.ts` as the home of the Confirm-enable and
    Done-gate predicates, since a new `lib/` module that belongs to a named pipeline section is
    recorded there.
  - §4 (review view): the view is no longer read-only. §4 currently says the review view is
    read-only and that "Opening the view reads existing records without calling the provider or
    writing records." Update it to state the view is interactive: Confirm/Dismiss/Undo write the
    updated `EventReview.status` back to the `PendingExtraction` via `savePendingExtraction` on each
    action (still no provider call; entry content stays read-only, D-072).
- `docs/BUILD_PLAN.md` — modified on this branch. [STOP-ASK] The 8e-2 "Done when" entry's
  repeat-tap-to-undo bullet was replaced with the visible-Undo wording (see §6 and the human-review
  entry in §11). Build-plan edits are a stop-and-ask area; this one was made by the orchestrator
  under the human ruling recorded in §11. The plan-writer does not edit the build plan.
- `docs/DECISIONS.md` — add D-115 (see §11), documenting the card-state predicate module as a
  cross-phase contract extended by 8e-3 and 8e-4.

## 4. Acceptance criteria

| ID   | Observable behaviour | Level | Test file and name |
| ---- | -------------------- | ----- | ------------------ |
| AC-1 | Confirming one card and dismissing another, then reloading the review page, shows the first card still `confirmed` and the second still `dismissed` (status read back from the stored `PendingExtraction`); and confirming a card, undoing the confirmation to return it to `pending`, then reloading, shows that card still `pending`. | e2e | `e2e/sync.spec.ts` — "card status persists across reload" |
| AC-2 | `canConfirm` returns true for a `general` event, a `lesson` event with no resolved crop, a `lesson` event with a resolved crop, and a non-`general`/non-`lesson` event with a resolved crop; false for a non-`general`/non-`lesson` event with no resolved crop. | unit | `lib/__tests__/cardState.test.ts` — "canConfirm follows D-094/D-095 across event type and crop combinations" |
| AC-3 | `isReviewComplete` returns false when any card is `pending`, and true when every card is `confirmed` or `dismissed` (including a mix) and for an empty list. | unit | `lib/__tests__/cardState.test.ts` — "isReviewComplete is false with any pending card and true when all are decided" |
| AC-4 | In the review view, the Confirm button is disabled on a non-`general`/non-`lesson` card with no resolved crop and enabled on a card with a resolved crop; and, with a `general` card and a `lesson` card that has no resolved crop seeded, the Confirm button is enabled on both, verifying the component wires `canConfirm` for each no-crop enabled branch. | e2e | `e2e/sync.spec.ts` — "Confirm is disabled for an unconfirmable card and enabled for a confirmable one" |
| AC-5 | In the review view, the Dismiss button is enabled on every card, including one whose Confirm is disabled, and tapping it marks that card `dismissed`. | e2e | `e2e/sync.spec.ts` — "Dismiss is enabled on every card regardless of resolution" |
| AC-6 | A confirmed card shows a control with accessible name "Undo confirmation" and a dismissed card shows a control with accessible name "Undo dismissal" (and a `pending` card shows neither); activating either control returns that card to `pending`. With three cards all decided (Done enabled), undoing one card that is not the last decided one leaves the other two decided and re-disables the Done button, because a card is now `pending`. | e2e | `e2e/sync.spec.ts` — "Undo returns a decided card to pending and re-disables Done while others stay decided" |
| AC-7 | The Done button is disabled while any card is `pending` and becomes enabled once every card is `confirmed` or `dismissed`. | e2e | `e2e/sync.spec.ts` — "Done is gated on every card being decided" |
| AC-8 | After confirming and dismissing cards, the `cropEvents`, `generalNotes` stores and every `CropType.lessons` array hold no records beyond the seeded fixtures, and no request is issued to the AI or weather endpoints. | e2e | `e2e/sync.spec.ts` — "confirming and dismissing write nothing to the timeline and make no network call" |
| AC-9 | Opening the review view on a `PendingExtraction` seeded with an empty `events` array shows the Done button enabled on arrival, with no cards rendered. | e2e | `e2e/sync.spec.ts` — "Done is enabled on arrival for a zero-card extraction" |
| AC-10 | When an IndexedDB write fails during a card-status change, the review displays the retry message and the card retains its prior status. | e2e | `e2e/sync.spec.ts` — "failed card status save shows a retry message and retains the prior status" |

## 5. Invariant check (ARCHITECTURE §9)

| Invariant | Touched | How it is held | Test or check |
| --------- | ------- | -------------- | ------------- |
| 1. Dependencies run one way: `app/` → `components/` → `lib/`. `lib/` never imports from `components/` or `app/`, and `components/` never imports from `app/`. | yes | The new `lib/review/cardState.ts` imports only types from `lib/db.ts`; the `app/` review view imports it. No reverse import. | Code review; `lib/review/cardState.ts` imports nothing from `components/` or `app/`. |
| 2. Only `lib/db.ts` touches IndexedDB. | yes | `cardState.ts` is pure (no IDB). The review view persists card state only through `savePendingExtraction` in `lib/db.ts`. | Code review; AC-1 exercises the persisted path. |
| 5. All writes go to IndexedDB first. Save paths make no network calls. | yes | Confirm, Dismiss, and undo are the new write operations this phase adds; each persists the updated `EventReview.status` to IndexedDB via `savePendingExtraction` and makes no network call. | AC-1 (status persisted to IndexedDB), AC-8 (no AI/weather request on the write path). |
| 11. Every create, update, and delete function in `lib/db.ts` returns the affected record (D-036). | no | No `lib/db.ts` mutation function is added or changed; persistence reuses the existing `savePendingExtraction`, which already returns the record. | n/a |
| 13. Weather and AI calls happen only in the sync orchestrator, started by the user, never at save. | yes | Confirm, Dismiss, and undo persist to IndexedDB only and make no network call. | AC-8 (route interception asserts zero AI/weather requests). |
| 14. Nothing reaches `cropEvents`, `generalNotes`, or `CropType.lessons` until the user confirms that card. | yes | This phase adds Confirm but defers all commits to 8e-5: confirming or dismissing writes only `EventReview.status` into the `PendingExtraction` and nothing to the three timeline stores. | AC-8. |

Adds a field derived from another field: no. `canConfirm` and the Done-complete state are computed
on read, never stored, so no denormalized-field cascade tests are required.

## 6. Dependencies and stop-and-ask triggers

- New packages: none.
- `lib/db.ts` schema or store changes: none. `EventReview.status`, `EventReview.edits`, and
  `PendingExtraction.acknowledged` already exist. No new store or index, no change to any stored
  field's type, nullability, or shape. No DB wipe required.
- Service worker, manifest, or base path changes: none.
- AI provider behaviour or extraction spec changes: none.
- Build plan edits: `docs/BUILD_PLAN.md` is modified on this branch. [STOP-ASK] The 8e-2 "Done
  when" entry's "Tapping a confirmed or dismissed card's action again returns it to pending" bullet
  was replaced with the visible-Undo wording (accessible names "Undo confirmation" / "Undo
  dismissal", with a pending card showing no Undo control). This edit was made by the orchestrator
  under the human ruling recorded in §11 (2026-12-04 human review); the plan-writer does not edit
  the build plan.

## 7. Decisions needed before approval

None. (D-1, D-2, and the empty-review behaviour were resolved while writing; see §11, entries
D-115 and the two plan decisions.)

## 8. Open questions

None.

## 9. Progress

- 2026-12-07T11:59:56-08:00: Verified both predicate tests and all seven Chromium acceptance tests failed before implementation because the predicates and review controls were absent.

- 2026-12-07T12:03:25-08:00: Committed the review UI, predicates, and approved documentation changes in
  `72d6e8c`. Lint, typecheck, 175 unit tests, the static export and service worker build, and
  164 production Playwright tests passed locally.

- 2026-12-07T20:12:53Z: PR #122 opened with head sha `d0c0eaa76a3d04e99ea102e067c07394b7d50a7a`. The exec plan was not yet committed; the human flagged the omission and a corrective commit (`d0c0eaa`) added the plan to the PR diff.

- 2026-12-07: Reviewer A (round 1) reviewed sha `d0c0eaa76a3d04e99ea102e067c07394b7d50a7a`. No blocking findings. APPROVED.

- 2026-12-07: Reviewer B (round 1) reviewed sha `d0c0eaa76a3d04e99ea102e067c07394b7d50a7a`. No blocking findings. APPROVED.

- 2026-12-07: Human review comment: (a) requested AC-10 be promoted from a manual check to an e2e test for the failed card-status save case; (b) flagged two additional manual checks (Confirm-disabled state for a non-general/non-lesson card with no resolved crop; empty-review Done-enabled on arrival) as non-blocking; (c) confirmed completion of all manual on-device checks including those two additional cases.

- 2026-12-07T21:16:44Z: Committed fix docs — approved save-failure e2e coverage (`51ef45cc`).

- 2026-12-07T21:20:45Z: Committed fix — AC-10 e2e test added and D-115 status promoted from "Draft for review" to "Current" (`7ff2d2cb`). 70 e2e tests pass.

- 2026-12-07: Reviewer A (round 2) reviewed sha `7ff2d2cb844e6d377e704e4c2d38f808fd95914c`. No blocking findings. APPROVED. Non-blocking: AC-10 TDD ordering retrofitted (documented and human-approved); two defensive branches not directly asserted; manual checks completed by human rather than listed as pending.

- 2026-12-07: Reviewer B (round 2) reviewed sha `7ff2d2cb844e6d377e704e4c2d38f808fd95914c`. No blocking findings. APPROVED. Non-blocking: theoretical double-tap race on the `saving` guard.

- 2026-12-07: Human final verdict: APPROVED at sha `7ff2d2cb844e6d377e704e4c2d38f808fd95914c`.

## 10. Surprises & discoveries

- The initial lint run overlapped Playwright clearing `test-results` and failed with `ENOENT`. Resolved by rerunning lint after the directory stabilized.

- The first full Playwright run passed all new review cases in Chromium and WebKit, but the
  existing WebKit tab-navigation test exceeded its 30-second timeout. The full development
  server run reproduced this with two workers. The production static export passed all 164 tests
  with the CI test configuration, including WebKit navigation and service worker registration.

- 2026-12-07: During review, human requested that the card-status save failure (originally a manual iPhone check) be promoted to an e2e test (AC-10). A one-shot `IDBDatabase.prototype.transaction` prototype injection was used to simulate the write failure and restore the prototype before throwing, so subsequent read-only transactions were unaffected. Resolved: AC-10 test added in commit `7ff2d2cb`.

- 2026-12-07: D-115 `**Status:**` field was "Draft for review" in the initial PR; both reviewer A and reviewer B flagged the inconsistency with the "Current" status used by all other non-superseded entries. Resolved: status promoted to "Current" in commit `7ff2d2cb`.

## 11. Decision log

- 2026-12-04: Card-state predicates extracted into a new pure module `lib/review/cardState.ts`
  (`canConfirm`, `isReviewComplete`) rather than inlined in the component. Reason: pure predicates
  are unit-testable without a DOM and give one home for a rule that 8e-3 and 8e-4 extend.
  Alternatives: inline in `SyncReview.tsx` (not unit-testable; rule duplicated as later sub-phases
  add conditions). Recorded durably as D-115 below.
- 2026-12-04: Card-state changes persist by writing the whole `PendingExtraction` back through the
  existing `savePendingExtraction` from the review view's in-memory copy; no new `lib/db.ts`
  function. Reason: the review view already holds the full extraction in state; the app is
  single-tab and the sync in-flight guard prevents a concurrent orchestrator write, so
  read-modify-write races are not a concern. Alternatives: a targeted `updateEventReviewStatus`
  function in `lib/db.ts` (adds data-layer surface for no benefit here).
- 2026-12-04: With zero cards, Done is enabled (`isReviewComplete([])` is vacuously true). Reason:
  there is nothing to review. 8d-5 can save a `PendingExtraction` with an empty `events` array, so
  the empty case is reachable.
- 2026-12-04 (plan review): Added AC-9, an e2e boundary case that seeds a zero-card
  `PendingExtraction` and asserts the Done button is enabled on arrival. Reason: the empty-review
  case (above) is reachable and the build-plan "enabled once every card is confirmed or dismissed"
  criterion implies it, but only AC-3 covered it, at unit level. Not a scope change: the case was
  already in scope and resolved; this adds the missing e2e coverage. Alternatives: rely on AC-3
  alone (leaves the on-arrival UI behaviour unverified end to end).
- 2026-12-04 (plan review): Added invariant I-5 ("All writes go to IndexedDB first. Save paths make
  no network calls.") to the §5 table. Reason: Confirm and Dismiss are new write operations the
  phase introduces, so I-5 is an invariant the phase touches and must list. No behaviour change —
  the plan already held I-5 via `savePendingExtraction` (AC-1) and AC-8's no-network assertion.
- 2026-12-04 (human review): Human ruled that repeat-tap-to-undo (tapping a decided card's action
  again) is unintuitive and approved replacing it with a visible Undo control on each decided card:
  accessible name "Undo confirmation" on a confirmed card and "Undo dismissal" on a dismissed card.
  Activating the control returns the card to `pending`, which re-disables Done until the card is
  decided again. §2 (Undo bullet) and §4 (AC-6) are updated accordingly; `pending` cards expose no
  Undo control. This also changes the build-plan 8e-2 "Done when" entry: the orchestrator replaces
  the "Tapping a confirmed or dismissed card's action again returns it to pending" bullet with the
  visible-Undo wording quoted in this agent's output (the plan-writer does not edit the build plan).
  Reason: a dedicated, labelled Undo affordance is discoverable and unambiguous, whereas re-tapping
  the same action reads as a no-op. Alternatives considered: keep repeat-tap (rejected as
  unintuitive by the human); a single toggle control relabelled per state (rejected — distinct
  accessible names make the destination state explicit for assistive tech).

- 2026-12-04 (plan review): Tightened AC-6 to assert the any-pending Done rule rather than only the
  last-decided-card case. The AC now seeds three decided cards (Done enabled) and undoes one that is
  not the last decided one, requiring Done to re-disable because a card is now `pending`. Reason: the
  build-plan "Done when" #5 states Done is disabled while *any* card is pending; the prior "last
  decided card" wording could pass against a `decidedCount === 0` check that fails the mid-set rule.
  Not a scope change: the rule was already stated in §2 and the build plan; this strengthens the
  test. Alternatives: rely on AC-7's one-by-one deciding path (does not exercise the undo-induced
  re-disable).
- 2026-12-04 (plan review): Folded the "confirm → undo → pending → reload → still pending" round-trip
  into AC-1 as a third case rather than adding an AC. Reason: build-plan "Done when" #1 requires the
  status to survive reopening the app for all three statuses, and only `confirmed`/`dismissed`
  persistence was asserted; the undone-to-`pending` persisted state was untested. Not a scope change:
  the persistence path (`savePendingExtraction` on every state change) already covers it; this adds
  the missing assertion. Alternatives: a separate AC (rejected — same persistence path, no new
  behaviour to warrant its own row).
- 2026-12-04 (plan review): Added a third UI scenario to AC-4 that seeds a `general` card and a
  `lesson` card with no resolved crop and asserts Confirm is enabled on both, covering each no-crop
  enabled branch in the view. Reason: AC-4 previously exercised only the resolved-crop enabled branch
  in the UI; the `general` and `lesson`-no-crop branches (non-obvious because Confirm is enabled
  without crop resolution) were verified only by the AC-2 unit test, leaving the component wire-up for
  those branches unchecked end to end. Not a scope change: both branches are in scope (§2, D-094/
  D-095) and unit-tested; this adds the missing e2e coverage. Alternatives: rely on AC-2 alone
  (leaves the component wiring for the no-crop enabled branches unverified in the browser).

- 2026-12-07T11:59:56-08:00: Disable review actions during a save and render the returned extraction only after
  IndexedDB succeeds. On failure retain the last saved state and show a retry message.
  This prevents overlapping whole-record writes and avoids reverting optimistic state. A write
  queue would allow overlapping input but adds ordering and recovery logic for a short local write.

- 2026-12-07 (human review): [requires approval: approved by apoorva89 in the workflow
  conversation] Added AC-10 to verify the card-status save failure in an end-to-end test
  with a simulated IndexedDB write failure. This replaces the corresponding manual check.

- 2026-12-07 (review round 1): D-115 `**Status:**` promoted from `Draft for review` to `Current`
  after both reviewer A and reviewer B flagged the inconsistency with the "Current" status used by
  all other non-superseded entries in `docs/DECISIONS.md`. No behaviour change. Alternatives:
  leave as "Draft for review" (rejected — inconsistent with established convention). Resolved in
  fix commit `7ff2d2cb`.

Draft durable decision to add to `docs/DECISIONS.md` on merge:

> ### D-115 — Review card-state predicates live in `lib/review/cardState.ts`
> **Type:** Technical
> **Status:** Current
> **Date:** 2026-12-04
> **Phase:** 8e-2
> **Context:** Phase 8e-2 adds Confirm/Dismiss/undo and the Done gate. The Confirm-enable rule
> (D-094, D-095) and the Done gate are referenced again by 8e-3 (instance condition) and 8e-4
> (manual cards and the `edits` overlay), so the rule needs one home rather than being duplicated
> in the component across sub-phases.
> **Decision:** The rules are pure functions in `lib/review/cardState.ts`:
> - `canConfirm(review: EventReview): boolean` returns true when `review.extracted.eventType` is
>   `general` or `lesson`, or `review.resolvedCropTypeId` is non-null; false otherwise. It reads
>   only `review.extracted.eventType` and `review.resolvedCropTypeId`.
> - `isReviewComplete(events: EventReview[]): boolean` returns true when no event has status
>   `pending` (vacuously true for an empty array).
>
>   Later phases extend, never replace, these: 8e-3 adds the instance requirement for a non-`lesson`
>   event with a resolved crop; 8e-4 adds the manual-card requirement (event type and notes) and
>   reads the effective event type from `extracted` overlaid with `edits`.
> **Alternatives:** Inline the rule in `SyncReview.tsx` — rejected: not unit-testable without a DOM
> and duplicated as each sub-phase adds a condition.
> **Consequences:** The Confirm-enable and Done-gate rules have a single unit-tested source that
> successive 8e sub-phases build on.

## 12. Outcomes & retrospective

### What was delivered

Phase 8e-2 made the extraction review interactive. Confirm and Dismiss buttons appear on each review card; each action persists the updated `EventReview.status` to the `PendingExtraction` via `savePendingExtraction`. Decided cards show Undo controls ("Undo confirmation" / "Undo dismissal") that return the card to `pending`. A Done button is gated on `isReviewComplete(events)`, including vacuously for empty extractions. A save guard disables controls during the in-flight write and shows a retry message on failure. The pure-predicate module `lib/review/cardState.ts` (D-115) holds the Confirm-enable rule and Done-gate rule. 10 ACs (AC-1–AC-10) were written and pass. CI passed (test: 4m0s, deploy: 9s).

### What differed from the plan

- AC-10 (save-failure case) was originally a manual check; the human requested it be promoted to an e2e test during review. This extended the fix round and meant the AC-10 test was written after the feature source rather than before — a one-time TDD ordering exception documented and acknowledged by both round-2 reviewers.
- D-115 status needed a fix commit to change from "Draft for review" to "Current" to match the convention used by other entries.
- The PR was opened before the approved exec plan was committed, requiring a corrective commit (`d0c0eaa`) to include the plan in the PR diff.

### What went well

- AC-1 through AC-9 had clean TDD ordering: test commits (`34e27303`, Dec 4; `f16bd9a7`, Dec 7) both predate the feature commit (`72d6e8cc`, Dec 7).
- Both reviewer A and reviewer B APPROVED in round 1 with zero blocking findings.
- Round 2 (after fix) also cleared with zero blocking findings from both reviewers.
- Human performed and confirmed all manual on-device checks, including two additional cases flagged during review (Confirm-disabled state and empty-review).
- Pure predicate design made unit tests clean and reviewer verification straightforward: `canConfirm` and `isReviewComplete` are tested without a DOM, and both round-1 reviewers confirmed correctness against D-094/D-095.
- CI passed on the first qualifying run (test: 4m0s, deploy: 9s).

### What was harder than expected

- **AC-10 prototype injection**: The save-failure e2e required a one-shot `IDBDatabase.prototype.transaction` injection to simulate an IndexedDB write failure while leaving subsequent read-only transactions unaffected. The technique is non-obvious and needed careful restoration of the prototype before throwing.
- **Retrofitted TDD for AC-10**: The try/catch in `updateStatus` was written in the feature commit; the AC-10 test was written in the fix commit after the human requested it. Both round-2 reviewers noted this.
- **PR opened before exec plan committed**: The implementer opened PR #122 before committing the approved exec plan (`2026-12-07T20:13:36Z`), requiring a corrective commit.
- **Plan review marker in backticks**: During the planning loop, the reviewer wrapped the `PLAN-REVIEW: ISSUES` marker in Markdown backticks (`2026-12-05T00:54:35Z`), causing the automated check to fail and requiring human intervention to proceed.
- **No human plan feedback procedure in runbook**: When the human commented alongside the plan reviewer output at Step 2, the runbook had no documented procedure for recording and passing that comment forward (`2026-12-05T00:19:54Z`).

### Process changes

The following items are proposed edits to workflow documents. Items already applied before this retrospective are noted as such and require no further action.

1. **`tools/flow/prompts/plan-reviewer.md` — prohibit Markdown backticks around the terminal marker.** Add an instruction below the marker definitions: "Do not wrap the PLAN-REVIEW marker line in a Markdown code fence, backtick, or any other formatting. The marker must appear as a bare line."
   *(Source: break 2026-12-05T00:54:35Z — the reviewer wrapped the marker in backticks, causing the automated check to miss it.)*

2. **`docs/flow/RUNBOOK.md` Steps 2–3 — add human plan feedback procedure.** Between the Step 2 outcome check and the Step 3 invocation, add a note: "If the human provides comments alongside the plan review output, record them separately (e.g. `.flow/<phase>-human-plan-review.md`) and pass them to the plan-writer alongside the reviewer output in Step 3."
   *(Source: break 2026-12-05T00:19:54Z — no procedure existed for a human comment at Step 2.)*

3. **`docs/flow/RUNBOOK.md` Step 4.5 — verify exec plan committed before opening PR.** Add a checklist item before `gh pr create`: "Confirm the approved exec plan file is committed on this branch and will appear in the PR diff."
   *(Source: break 2026-12-07T20:13:36Z — PR opened before exec plan was committed.)*

4. **`docs/flow/RUNBOOK.md` Steps 5–6 — strengthen the concurrent-launch instruction.** Change the opening sentence from "Steps 5 and 6 are independent and can run simultaneously" to "Steps 5 and 6 must be launched concurrently — start both in the same step, do not wait for one to complete before starting the other."
   *(Source: break 2026-12-07T20:27:13Z — orchestrator started A alone despite the existing "can run simultaneously" note.)*

5. **`scripts/flow/providers.mjs` — grant Claude retro-writer access to both portfolio ledgers.** Keep the existing exec-plan permissions and add path-scoped `Edit` and `Write` permissions for `docs/portfolio-evidence.md` and `docs/portfolio-verified.md` to the Claude `retro-writer` role. Verify the generated allowlist so Step 8 can update the evidence ledger and create the verified ledger when needed.
   *(Source: the Step 8 portfolio update was denied because the Claude allowlist still scoped the retro-writer to the exec plan.)*

Already applied (no further action needed):
- `tools/flow/prompts/plan-writer.md` — NEEDS-HUMAN rule for unresolved §7 (confirmed present; breaks 2026-11-17 and 2026-11-20).
- `docs/exec-plans/TEMPLATE.md` — §9 must-not-prefill rule (confirmed present in §9 heading; break 2026-11-17).
- `tools/flow/prompts/implementer.md` — clarification that "three distinct fix attempts" means three different changes, not reruns (confirmed present; break 2026-12-02).
- `tools/flow/prompts/question-resolver.md` — issue title must be a concise question, not a proposal (confirmed present; break 2026-11-21).

### Workflow evidence

**Reviewer findings**
- Reviewer A and B (round 1, sha `d0c0eaa`): D-115 status "Draft for review" should be "Current" (non-blocking, both reviewers). Resolved in fix commit `7ff2d2cb`. Reviewer A also noted the pre-existing WebKit tab-navigation timeout against the dev server (#123). The test passed against the production static export in CI. The Done button's click handler is deferred to 8e-5. No blocking findings from either reviewer.
- Reviewer A (round 2, sha `7ff2d2c`): AC-10 TDD ordering retrofitted — documented and human-approved, non-blocking; two defensive branches (`saving` re-entrancy guard, `setSaveFailed(false)` on retry) not directly asserted, non-blocking; manual checks performed by human rather than listed as pending, non-blocking. APPROVED.
- Reviewer B (round 2, sha `7ff2d2c`): theoretical double-tap race on `saving` guard (`useRef` would be immune), non-blocking. APPROVED.

**Human calls**
- Human requested AC-10 be promoted from a manual iPhone check to an e2e test with a simulated IndexedDB write failure. This added a fix round and created a one-time TDD ordering exception. Human confirmed all manual checks before the fix round, including the two additional cases (Confirm-disabled state, empty review) flagged as non-blocking suggestions. **VERIFIED** (fix report item 3; fix commit `7ff2d2cb`).

**Pre-merge manual testing**
- Confirm-disabled state (non-general/non-lesson card with no resolved crop, Dismiss still tappable): human confirmed on-device (fix report item 3, 2026-12-07). **VERIFIED**
- Empty review (zero-card `PendingExtraction`, Done enabled on arrival): human confirmed on-device via Safari Web Inspector seed (fix report item 3, 2026-12-07). **VERIFIED**

**Verification coverage**
- CI test: **VERIFIED** passed (4m0s, job 146986898171).
- CI deploy: **VERIFIED** passed (9s, job 146989672892).
- WebKit dev-server tab-navigation test: times out against the dev server; passes in production static export with CI config. Pre-existing, not an AC for this phase. Tracked in issue #123. **INFERRED** not a gap for this phase's ACs.

**Improvements and follow-through**
1. `tools/flow/prompts/plan-reviewer.md` — no-backtick marker rule: **proposed**.
2. `docs/flow/RUNBOOK.md` Steps 2–3 — human plan feedback procedure: **proposed**.
3. `docs/flow/RUNBOOK.md` Step 4.5 — exec plan pre-PR check: **proposed**.
4. `docs/flow/RUNBOOK.md` Steps 5–6 — concurrent-launch instruction: **proposed**.
5. `scripts/flow/providers.mjs` — Claude retro-writer access to both portfolio ledgers: **proposed**.
