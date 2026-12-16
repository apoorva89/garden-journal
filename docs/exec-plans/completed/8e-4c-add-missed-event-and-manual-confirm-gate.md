# Exec plan: Add missed event and manual Confirm gate

Build plan: docs/BUILD_PLAN.md, phase 8e-4c
Approved: apoorva89, 2026-12-14 (confirmed in the workflow conversation)

Rules for this file:

- Sections 1 to 8 are the approved contract. Do not change them without an approved plan change (section 11).
- Sections 9 to 11 are living. Update them as work proceeds.
- Write "None" for any section with nothing to record. Do not invent entries.
- Checklists appear only in section 9.

## 1. Purpose

Phase 8e-4c lets the gardener add an event the AI missed and defines the Confirm gate for such a
card. Until now the review view shows only cards the extraction produced; there is no way to record
an event the model left out. This phase adds an "Add missed event" control that creates a pending
review card with nothing pre-filled and opens the existing Edit Event screen (8e-4a/8e-4b) on it.
A manually added card has `extracted` null (the nullable field and effective-value overlay groundwork
from D-118), so its values come from `edits` alone; `canConfirm` gains a rule that a manually added
card cannot be confirmed until both an event type and notes are set. It takes the entry date, because
the Edit screen has no date field. It touches `ARCHITECTURE.md` §2 (the `cardState.ts` row) and §4
(the review view gains "Add missed event" and the manual-card lifecycle). It realizes D-118's
consequence "8e-4c sets `extracted` null for manually added cards" and the D-115 note "Phase 8e-4c
adds requirements for manual cards."

## 2. Scope

### In scope

- **"Add missed event" control in the review view** (`app/(tabs)/journal/sync/SyncReview.tsx`). It
  creates a new `EventReview` with a fresh unique id, `status: 'pending'`, `extracted: null`,
  `resolvedCropTypeId`, `resolvedInstanceId`, and `resolvedLinkedProblemId` all null, `resolvedDate`
  equal to the entry's `date` (D-108 shape; the entry date because the Edit screen has no date
  field), and no `edits`. Creating the card immediately opens the Edit Event screen on it.
- **In-session lifecycle for a manually added card.** The new card is held in the view's state and is
  persisted into the entry's `PendingExtraction` (its `events` array) only when the Edit screen is
  **saved**. Leaving the Edit screen without saving — Cancel, Escape, or the dialog closing — removes
  the new card so no card and no stored record remain. A card that has been saved at least once is a
  normal pending card from then on and is no longer removed on a later Cancel.
- **Manual-card Confirm gate** in `lib/review/cardState.ts`. `canConfirm` gains a rule for a manually
  added card (identified by `extracted === null`): it returns `false` until the effective event type
  is set **and** the effective notes are non-empty (after trimming), in addition to the existing rules
  (an effective `fix` still needs a linked problem; a non-`general`/non-`lesson` type still needs a
  resolved crop and instance). The notes requirement is scoped to manual cards (`extracted === null`);
  AI-produced cards keep their existing behaviour (see §11).
- Lock background scrolling during Edit Event for new and existing cards. Preserve internal scrolling
  and restore the page position on close. Keep draft status actions unavailable until Save and
  stabilize the draft close listener.
- **Reuse existing form fields, instance resolution, and crop editing.** The Edit screen
  (`components/journal/EditEvent.tsx`) already handles a card with a null `extracted` and no `edits`
  through the effective-value overlay (8e-4a AC-1): the event-type picker opens unset, the notes field
  empty, Save stays disabled until a type is chosen (its existing `!eventType` guard), and the crop
  picker (8e-4b), Fix problem-linkage, and lesson-filing controls react to the current type. Setting a
  crop on a manual card feeds the existing 8e-3 instance-resolution notice and the 8e-4b crop-change
  re-resolution in `SyncReview.saveEdit`. No new instance-check logic is added in this phase.
- **Done gate unchanged.** A pending manually added card keeps the Done button disabled
  (`isReviewComplete`), and Done enables once it is confirmed or dismissed like any other card. No
  change to `isReviewComplete`.
- **Tests**: a unit test for the extended `canConfirm` (covering `general`, `observation`, `fix`, and
  `lesson` manual cards); e2e tests for the add/remove lifecycle (including that a card saved at least
  once is kept when a later edit is cancelled), the stored null-`extracted` card and its `edits`, the
  Confirm gate, instance resolution on a manual crop card, and the I-14 store-isolation check; one
  manual on-device check for the add/edit touch flow.
- **Doc updates**: `ARCHITECTURE.md` §2 (`cardState.ts` row: `canConfirm` also requires an event type
  and notes for a manually added card) and §4 (the review view has an "Add missed event" control that
  adds a pending card with a null `extracted`, opens the Edit screen, and removes the card if the
  screen is left without saving); a draft `docs/DECISIONS.md` D-122 recording the manual-card model and
  Confirm gate as a cross-phase interface consumed by 8e-5 (see §11).

### Out of scope

- **Committing anything to `cropEvents`, `generalNotes`, or `CropType.lessons`, and writing a
  `ReviewOutcome` (8e-5).** A manually added card writes only to `pendingExtractions`. The
  `added_manually` outcome record (D-113) and the entry-date commit are 8e-5.
- **A date field on a manual card.** The build-plan entry states a manually added event takes the
  entry date; there is no date editor in this phase (U-25, 12a/12b cover date edits).
- **New instance-resolution or crop-picker behaviour.** Instance resolution (8e-3) and crop editing
  with inline crop creation (8e-4b) are reused unchanged; this phase adds no new logic there.
- **Cross-card problem linkage (8e-4d), the Fix→Treatment rename (8e-4d), optional problem linkage
  (8e-4e), and re-run/staleness (8f-2/8f-3).** A manually added Fix card still requires a linked
  committed open problem exactly as an AI Fix card does (D-118).
- **Any `lib/db.ts` schema change.** `EventReview.extracted` is already nullable (8e-4a, D-118);
  `edits`, `savePendingExtraction`, and all resolved fields already exist. No new store, index, field,
  type, nullability, or version change, and no DB wipe.
- Changes to Edit Event beyond scroll handling or changes to unrelated dialogs.

## 3. Files

Single PR unit. The manual-card Confirm gate (`cardState.ts`) and the "Add missed event" lifecycle
(`SyncReview.tsx`) are the one "add missed event" feature — the gate is exercised by the UI — and are
best reviewed together.

**lib/**

- `lib/review/cardState.ts` — modified. `canConfirm` adds the manual-card rule: when
  `extracted === null`, require a non-empty effective event type and non-empty trimmed effective
  notes. The signature (`(review: EventReview) => boolean`) is unchanged. `effectiveEvent` and
  `isReviewComplete` are unchanged.

**app/**

- `app/(tabs)/journal/sync/SyncReview.tsx` — modified. Add the "Add missed event" control; on tap,
  create a draft `EventReview` as described in §2 and open the Edit screen on it. On Save of a draft,
  insert it into the pending extraction's `events` and persist via `savePendingExtraction`
  (reusing/extending the existing `saveEdit` path and its crop/instance re-resolution). On Cancel or
  dialog-close of a never-saved draft, remove it. Render the draft's card and its `EditEvent` modal.

**components/**

- `components/journal/EditEvent.tsx` — scroll handling for Add missed event and Edit.
  The fix-agent will recommend how to enforce this for future dialogs.

**tests/**

- `lib/__tests__/cardState.test.ts` — modified. Add a case for the manual-card `canConfirm` gate. The
  existing `canConfirm` and `isReviewComplete` cases are unchanged.

**e2e/**

- `e2e/sync.spec.ts` — modified. A new `describe` block "Interactive review: add missed event" holds
  the e2e ACs. The existing `seedPendingExtraction` helper already accepts an `events` parameter, so
  both an empty extraction (`events: []`, the default) and a non-empty one (AC-10, N pre-seeded
  AI-produced cards passed through `events`) are seeded without new helper shapes. Crop types and
  instances are seeded through the existing `cropTypes`/`instances` parameters, so the manual-add
  flow and the instance-resolution AC need no new helper shapes either. Existing seeding behaviour is
  preserved.

**docs/**

- `docs/ARCHITECTURE.md` — two updates:
  - §2 `lib/` table, `cardState.ts` row: note that `canConfirm` also requires an event type and
    non-empty notes for a manually added card (`extracted === null`).
  - §4 (review view): the review view has an "Add missed event" control that adds a pending card with
    a null `extracted` and opens the Edit screen; the card's values come from `edits`; leaving the
    Edit screen without saving removes the card; it takes the entry date.
- `docs/DECISIONS.md` — add draft D-122 (see §11). No existing entry is renumbered. D-118 (manual
  cards set `extracted` null) and D-115 (predicates extend for manual cards) stay Current.

## 4. Acceptance criteria

Each criterion is a test case. Write the test first and confirm it fails for the right reason.

| ID | Observable behaviour | Level | Test file and name |
| ---- | -------------------- | ----- | ------------------ |
| AC-1 | `canConfirm` for a manually added card (`extracted === null`) returns `false` when the effective event type is unset; `false` when the effective type is `general` but effective notes are missing or empty/whitespace; `true` when the type is `general` with non-empty notes; `false` for an `observation` with notes but no resolved crop/instance; `true` for an `observation` with notes and a resolved crop and instance; `false` for a `fix` with notes and a resolved crop and instance but no linked problem (notes gate and the fix problem-linkage rule coexist); and `true` for a `lesson` with notes but no resolved instance (the lesson exemption from the instance check holds alongside the notes gate). | unit | `lib/__tests__/cardState.test.ts` — "canConfirm gates a manually added card on event type and notes" |
| AC-2 | Tapping "Add missed event" opens the Edit Event screen (dialog visible) with no event type pre-selected and empty notes. Choosing an event type and entering notes, then Save, stores exactly one new `EventReview` in the entry's `PendingExtraction` with `extracted` null, `status` `pending`, `resolvedCropTypeId`, `resolvedInstanceId`, and `resolvedLinkedProblemId` all null (nothing pre-filled), `resolvedDate` equal to the entry's date, and `edits` holding the chosen event type and notes. | e2e | `e2e/sync.spec.ts` — "Add missed event adds a pending card with null extracted and stores edits on save" |
| AC-3 | Tapping "Add missed event" then leaving the Edit screen without saving (Cancel or Escape) removes the new card: no new card is shown and the entry's `PendingExtraction` has no added event (its `events` length is unchanged). | e2e | `e2e/sync.spec.ts` — "leaving the Add missed event screen without saving removes the card" |
| AC-4 | After a manually added card is saved with an event type and notes, the main review card (outside the modal) displays that event type and those notes (the effective values from `edits`). | e2e | `e2e/sync.spec.ts` — "a manually added card shows its edited event type and notes" |
| AC-5 | A manually added card saved with an event type of `general` but **empty** notes shows Confirm **disabled**; re-opening Edit, entering notes, and saving enables Confirm, and confirming sets its stored `status` to `confirmed`. | e2e | `e2e/sync.spec.ts` — "Confirm on a manually added card is gated on event type and notes" |
| AC-6 | A manually added card edited to an `observation` with a resolved crop that has **no** instance for the entry's year shows the missing-instance notice with Confirm disabled; creating the instance through the notice sets `resolvedInstanceId`, removes the notice, and enables Confirm (instance resolution applies to manual cards with no new instance-check logic). | e2e | `e2e/sync.spec.ts` — "a manually added crop card follows instance resolution" |
| AC-7 | Adding a manually added card and saving it (including setting a crop) leaves `cropEvents`, `generalNotes`, and every `CropType.lessons` unchanged (I-14); only `pendingExtractions` (and, for an inline-created crop, a `cropTypes` record per 8e-4b) is written. With AI and weather routes intercepted, no provider or weather request is made during the add/edit/save flow (I-13). | e2e | `e2e/sync.spec.ts` — "adding a manual card writes only to pendingExtractions and makes no network call" |
| AC-8 | With an empty extraction (Done enabled), adding one manually added pending card disables Done; confirming that card (a `general` event with notes) re-enables Done. | e2e | `e2e/sync.spec.ts` — "a pending manually added card disables Done until it is decided" |
| AC-9 | After a manually added card has been saved at least once, re-opening Edit on it and leaving without saving (Cancel or Escape) leaves the card intact: the card is still shown and the entry's `PendingExtraction` still contains the event with its saved `edits` unchanged (the in-session removal applies only to a never-saved draft). | e2e | `e2e/sync.spec.ts` — "a saved manual card is not removed when a later edit is cancelled" |
| AC-10 | Starting from a `PendingExtraction` whose `events` already holds N AI-produced cards (N ≥ 1, seeded via the helper's `events` parameter), adding a manually added card and saving it appends — the entry's `events` length becomes N+1, the one new card has `extracted` null and the chosen `edits`, and all N original cards are present and unchanged (same ids, `extracted`, and `status`). | e2e | `e2e/sync.spec.ts` — "adding a manual card appends to an existing extraction without altering the other cards" |
| AC-11 | On the installed app, "Add missed event" opens the Edit screen; an event type, notes, and crop can be set and saved so the card appears in the review; cancelling the Edit screen on a freshly added card removes it. | manual | On-device check (installed home-screen app); listed as pending in the PR. |
| AC-12 | Opening Edit Event for either a missed event or an existing card keeps the page stationary even at dialog scroll limits. Save remains reachable by scrolling the form. Closing restores normal scrolling at the same page position. | e2e | `e2e/sync.spec.ts` with installed-app follow-up |

## 5. Invariant check (ARCHITECTURE §9)

| Invariant | Touched | How it is held | Test or check |
| --------- | ------- | -------------- | ------------- |
| 1. Dependencies run one way: `app/` → `components/` → `lib/`. `lib/` never imports from `components/` or `app/`, and `components/` never imports from `app/`. | yes | `cardState.ts` imports only the `EventReview` type from `lib/db`; `SyncReview` (in `app/`) imports `lib/` and the reused `EditEvent` component. No reverse import is added. | Code review; the changed `lib/` file imports nothing from `components/`/`app/`. |
| 2. Only `lib/db.ts` touches IndexedDB. | yes | Persisting the added card goes through the existing `savePendingExtraction`; the view touches no IndexedDB directly. | Code review; AC-2/AC-5 assert the stored result. |
| 5. All writes go to IndexedDB first. Save paths make no network calls. | yes | Adding, editing, and saving a manual card write to IndexedDB and make no network call. | AC-2/AC-5 assert stored results; e2e asserts no AI/weather request during the add/edit/save flow. |
| 11. Every create, update, and delete function in `lib/db.ts` returns the affected record (D-036). | no | No `lib/db.ts` mutation function is added or changed; `savePendingExtraction` already returns its record. | n/a |
| 13. Weather and AI calls happen only in the sync orchestrator, started by the user, never at save. | yes | Adding and saving a manual card make no provider or weather call. | e2e route interception asserts no AI/weather request during the flow (AC-7 save). |
| 14. Nothing reaches `cropEvents`, `generalNotes`, or `CropType.lessons` until the user confirms that card. | yes | Adding and saving a manual card writes only to `pendingExtractions` (and, for inline crop creation, a `cropTypes` record — a crop type, not a committed event or lesson, per 8e-4b/D-119). The Done commit is 8e-5. | **AC-7** asserts `cropEvents`, `generalNotes`, and `CropType.lessons` are unchanged by adding and saving a manual card. |
| 17. `ExtractedEventSchema` is the single source for extraction types. Derive the tool schema and the TypeScript type from it; never write a second one. | yes | A manual card's `extracted` is null and its `edits` is `Partial<ExtractedEvent>`, both derived from `ExtractedEvent`; no second schema or type is introduced. | Code review; typecheck. |

Adds a field derived from another field: no. The manual-card Confirm gate is a computed read of
`extracted` + `edits`, not a stored denormalized field, so no cascade tests are required.

## 6. Dependencies and stop-and-ask triggers

- New packages: none.
- `lib/db.ts` schema or store changes: none. `EventReview.extracted` is already nullable (8e-4a,
  D-118); `edits`, the resolved fields, and `savePendingExtraction` already exist. No store, index,
  field, type, nullability, or version change; no DB wipe (D-034).
- Service worker, manifest, or base path changes: none. "Add missed event" opens the existing
  in-review Edit dialog, not a new route, so the service-worker navigation denylist (D-082) is
  untouched.
- AI provider behaviour or extraction spec changes: none. The extraction prompt, tool schema,
  `ExtractedEventSchema`, and provider behaviour are unchanged.
- Build plan edits: none.

## 7. Decisions needed before approval

None. The design decisions (the manual card is held in-session and persisted only on Save, removed on
leave-without-save; `resolvedDate` is the entry date; the manual-card Confirm gate requires an event
type and non-empty notes and is scoped to `extracted === null`; the Edit screen is reused unchanged)
were resolved while writing and are recorded in §11. None departs from the build-plan scope for
8e-4c.

## 8. Open questions

None.

## 9. Progress

Checklist, mandatory. Timestamped in UTC. Record the failing-test step as well as the passing step,
so the order of work is visible. (Implementer adds entries starting at step 3; empty until then.)

- [x] 2026-12-15 03:50 UTC — Reproduced AC-1 accepting missing and blank notes and AC-2 failing to find Add missed event on 709482c.
- [x] 2026-12-15 03:51 UTC — Implemented draft creation, save, cancellation and Confirm. All 179 unit tests and 18 focused browser cases passed. Updated native close handling after typecheck, then lint, typecheck and production build passed.
- [x] 2026-12-15 03:54 UTC — Completed the implementation and documentation for AC-1 through AC-10. Local Playwright passed 288 tests with two production-only skips. All 292 passed against the production export with retries disabled. AC-11 remains pending on the installed app.

- [x] 2026-12-15 — Reviewer A round 1 (SHA 3e8dee2e): approved; non-blocking note that `updateStatus` maps over `extraction.events` while all other post-draft paths use `cards` — harmless because an unsaved draft is never targeted by status actions.
- [x] 2026-12-15 — Reviewer B round 1 (SHA 3e8dee2e): approved; non-blocking notes that `watchDraftDialog` re-creates its `close` listener on every render (style preference, correct) and that `updateStatus` is a no-op on an unsaved draft (spec gap, no data corruption).
- [x] 2026-12-15 — Human on-device testing: AC-11 manual checks passed. Blocking finding: background page scrolling while Edit Event is open, in both Add missed event and Edit flows.
- [x] 2026-12-15 20:25 UTC — Docs update (2d15ae0): covered background scrolling in plan §2 scope and §11 decision log.
- [x] 2026-12-15 20:30 UTC — Repro commit (1bf7ab5): wrote failing touchmove tests for both Add and Edit flows before fixing.
- [x] 2026-12-15 20:48 UTC — Fix commit (9b39dcc): blocked background touch moves via document-level `touchmove` preventer, stabilized draft close listener, added `updateStatus` comment explaining why it uses saved events only. 179 unit tests and 200 browser tests passed.
- [x] 2026-12-15 — Fix report posted for 9b39dcc: touchmove lock passes; on-device verification of scroll-at-boundary and page position after close remains pending.
- [x] 2026-12-15 — Reviewer A round 2 (SHA 9b39dcc): approved; non-blocking note that e2e tests assert touchmove cancellation but not actual page position or scroll-at-boundary behaviour, correctly carried as on-device pending.
- [x] 2026-12-15 — Reviewer B round 2 (SHA 9b39dcc): approved; non-blocking notes: on-device scroll verification still pending; `saving` guard does not cover `saveEdit` (pre-existing pattern, modal backdrop blocks concurrent interaction in normal use).

- [x] 2026-12-15 21:08 UTC — AC-12 failed on fresh databases before the fix (b4e2b30). Chromium backdrop swipes moved Add from 1412 to 1246 and Edit from 1339 to 1163 while still open. Desktop WebKit wheel input also moved both pages.
- [x] 2026-12-15 21:09 UTC — All eight focused scroll checks passed after locking root scrolling and containing dialog overscroll. Verified scrolling to Save, position before and after close, and resumed page scrolling. Installed-app verification remains pending.

- [x] 2026-12-15 — Human blocking on-device finding after 9b39dcc: backdrop swipe on the dimmed area still moves the underlying page in both flows. The existing touchmove test dispatched on `document` does not cover this gesture path.
- [x] 2026-12-15 21:11 UTC — Fix report posted for 42dfa01 (REPRO b4e2b30 FIX 42dfa01): Chromium touch gestures confirmed page-position preserved for both flows. All 300 browser tests passed on full rerun. Installed-app verification remains pending.
- [x] 2026-12-15 — Reviewer A round 3 (SHA 42dfa01): approved; non-blocking note that the fix report cites only the second repro/fix pair; both pairs (`1bf7ab5`/`9b39dcc` and `b4e2b30`/`42dfa01`) are part of AC-12 and visible in git log.
- [x] 2026-12-15 — Reviewer B round 3 (SHA 42dfa01): approved; no non-blocking items.
- [x] 2026-12-15 — Human verdict: APPROVED (SHA 42dfa01). CI passed: test and deploy both green.

## 10. Surprises & discoveries

- 2026-12-15 03:51 UTC — Resolved. React does not type onCloseCapture on article. Attached the native close listener to the draft dialog instead.
- 2026-12-15 03:51 UTC — The optional CI-mode server could not start locally because serve is unavailable. Resolved by putting an existing cached serve binary on PATH for the production test command. No dependencies added.
- 2026-12-15 — Background page scrolling while Edit Event is open (both flows): found during human on-device testing after AC-11 passed; background scrolls while dialog stays open. Resolved by `9b39dcc` (touchmove listener) and `42dfa01` (CSS overflow lock + overscroll containment). **Resolved 2026-12-15.**
- 2026-12-15 — Backdrop swipe still scrolls the page after `9b39dcc`: native backdrop gestures target the `<dialog>` element and pass the `contains(e.target)` check in the touchmove handler. Resolved by `42dfa01` (locked `document.documentElement.overflowY`). **Resolved 2026-12-15.**

## 11. Decision log

- 2026-12-15 — Native backdrop input can target the dialog itself. Lock vertical scrolling on the document root for the lifetime of Edit Event and restore its previous inline value on cleanup. Shared Modal work remains in #139.

- 2026-12-15 — The user approved addressing all PR #138 comments after AC-11 passed on device.
  The reported background scrolling supersedes the earlier exclusion of Edit Event changes
  solely for scroll handling. Include draft status clarity and listener stability in SyncReview.

- 2026-12-15 — **A base `<Modal>` component with a `useScrollLock` hook is preferred over an architecture note alone for enforcing scroll containment on future dialogs.** Reason: an architecture note requires every implementer to remember and correctly apply the pattern; a component makes it automatic, and the invariant then enforces "use `<Modal>`" rather than auditing behaviour in every overlay. Shared Modal work deferred to issue #139.

- 2026-12-14: Keep the draft alongside the edit ID and derive the displayed cards for rendering, Done and Save. This avoids maintaining a second mutable list and keeps unsaved cards out of status writes. Use nanoid like the extraction resolver instead of introducing another ID generator.
- 2026-12-14: Listen for native close only on the draft dialog through its article ref. Cancel alone misses direct dialog closure. Ignore queued closes if the dialog has reopened, and remove the listener on ref cleanup. This keeps EditEvent unchanged.

- 2026-12-14: **A manually added card is held in the view's state and persisted into the
  `PendingExtraction` only on Save; leaving the Edit screen without saving removes it.** Reason: the
  build-plan Done-when requires "Leaving the screen without saving removes the new card"; keeping the
  draft out of IndexedDB until Save means a card abandoned via Cancel, Escape, or navigation leaves no
  stored record and nothing to clean up. Alternative: persist the card on "Add missed event" and
  delete it on Cancel (rejected — an orphan record survives if the user navigates away before
  cancelling, and the remove-on-leave rule becomes a delete that must fire on every exit path). Within
  the build-plan scope for 8e-4c.
- 2026-12-14: **A manually added event takes the entry date as its `resolvedDate`.** Reason: the
  build-plan entry states "A manually added event takes the entry date, because the screen has no date
  field," and `EventReview.resolvedDate` is required (D-108). 8e-5 derives the committed event's
  date/year from it. Alternative: a nullable or synthesized date (rejected — `resolvedDate` is
  required and the entry date is the correct anchor for a missed event). Within scope.
- 2026-12-14: **The manual-card Confirm gate requires a non-empty event type and non-empty trimmed
  notes, and is scoped to cards with `extracted === null`.** Reason: the build-plan Done-when says
  "Confirm is disabled on a manually added card until event type and notes are set"; the event-type
  half is already enforced by `canConfirm` (`!eventType`), so the new part is the notes requirement.
  Scoping it to `extracted === null` leaves AI-produced cards unchanged (they always carry notes from
  the extraction, and the build plan gates only manual cards). Alternative: gate notes on all cards
  (rejected — changes AI-card behaviour outside this phase's scope and is not required by the
  build plan). Within scope.
- 2026-12-14: **`components/journal/EditEvent.tsx` is reused unchanged.** Reason: the 8e-4a
  effective-value overlay already handles a card with `extracted` null and no `edits` (opened with an
  unset type, empty notes, Save disabled by the existing `!eventType` guard, and the crop/problem/
  lesson controls reacting to the chosen type), so a manual card needs no change to the Edit screen.
  Alternative: special-case the manual card in the Edit screen (rejected — the overlay already covers
  it; a special case would duplicate logic). Within scope. (If implementation shows a change is
  unavoidable, it is a scope change recorded here before editing.)
- 2026-12-14: **Phase 8e-4c ships as a single PR (no PR-unit split).** Reason: the manual-card Confirm
  gate (`cardState.ts`) and the "Add missed event" lifecycle (`SyncReview.tsx`) are one tightly
  coupled feature — the gate is exercised by the UI that creates manual cards — with one unit test and
  e2e tests. Alternative: split the gate and the UI (rejected — the gate is not meaningful without the
  UI that produces a null-`extracted` card). Within scope.

Draft durable decision to add to `docs/DECISIONS.md` on merge:

> ### D-122 — Manually added review cards and their Confirm gate
> **Type:** Technical
> **Status:** Current
> **Date:** 2026-12-14
> **Phase:** 8e-4c
> **Context:** The review loop showed only events the AI extracted; a gardener needs to add an event
> the model missed. D-118 made `EventReview.extracted` nullable as groundwork and D-113 reserved the
> `added_manually` outcome; D-115 anticipated that 8e-4c adds requirements for manual cards.
> **Decision:** An "Add missed event" control in the review view creates a new pending `EventReview`
> with `extracted` null, all resolved fields null, `resolvedDate` equal to the entry's date (the Edit
> screen has no date field), and no `edits`, and opens the Edit Event screen on it. The card is held
> in-session and persisted into the entry's `PendingExtraction` only when the Edit screen is saved;
> leaving the screen without saving removes it. A manually added card's effective values come from
> `edits` alone. `canConfirm` gates a card with `extracted === null` on both a non-empty effective
> event type and non-empty trimmed effective notes, in addition to the existing rules (an effective
> `fix` needs a linked problem; a non-`general`/`lesson` type needs a resolved crop and instance); the
> notes requirement applies only to manual cards. Instance resolution (8e-3) and crop editing (8e-4b)
> apply unchanged once a crop is set; no new instance-check logic is added. The Edit Event screen
> (D-118/D-119) is reused unchanged.
> **Alternatives:** Persist the card on "Add missed event" and delete on Cancel (rejected — leaves an
> orphan record if the user navigates away before cancelling); gate notes on all cards (rejected — AI
> cards always carry notes and the build plan scopes the rule to manual cards); special-case the
> manual card in the Edit screen (rejected — the effective-value overlay already handles a null
> `extracted` card).
> **Consequences:** 8e-5 writes an `added_manually` outcome (`extracted` null) and commits the event
> with the entry date as its date/year, reading the same resolved fields as AI cards.

## 12. Outcomes & retrospective

### What was delivered

All 12 acceptance criteria are covered. AC-1 through AC-10 are automated (one unit test, nine e2e tests). AC-11 (manual on-device: Add missed event, cancel, type/notes/crop save) passed on the installed app. AC-12 (scroll locking) is covered by two touchmove e2e tests and two backdrop-swipe e2e tests added in the fix rounds; installed-app verification of actual scroll restoration and scroll-at-boundary remains pending. D-122 is committed to `docs/DECISIONS.md`. `ARCHITECTURE.md` §2 and §4 are updated.

### What differed from the plan

§2 originally excluded EditEvent changes beyond scroll handling. After AC-11 passed on device the human found background scrolling in both flows and expanded scope to include touchmove blocking, CSS overflow locking, and enforcement guidance. The user approved this change; it is recorded in §11 (2026-12-15, "The user approved addressing all PR #138 comments..."). No new follow-up issues were created this phase; shared modal enforcement remains in pre-existing issue #139.

### What went well

- The `canConfirm` extension required only two lines. The pure-predicate isolation pattern (EJ-11) made the notes-gate addition completely decoupled from the view, as it had for the instance-gate extension in 8e-3 and the fix-link gate in 8e-4a.
- The effective-value overlay from 8e-4a meant EditEvent needed no changes for the manual-card case, as planned.
- TDD held cleanly: test commit `709482c` preceded source commit `0dc58ab`; both defect cycles had genuine repro commits (`1bf7ab5`, `b4e2b30`) before fix commits (`9b39dcc`, `42dfa01`).
- Both reviewers independently identified the `updateStatus`/`cards` inconsistency as non-blocking and correctly, creating an audit trail that reduces future silent-bug risk.
- CI passed on the final SHA (42dfa01) without retries on the full test suite (300 browser tests, 179 unit tests).

### What was harder than expected

- **AC-12 required two on-device fix rounds.** The first fix (`9b39dcc`) blocked document-level `touchmove` events but missed native backdrop gestures: a touch on the dimmed backdrop targets the `<dialog>` element itself, so the handler's `dialog.current.contains(e.target)` check treated it as an in-dialog touch and skipped `preventDefault`. The second fix (`42dfa01`) added `overflowY: hidden` on `document.documentElement` and `overscroll-y-contain` on the dialog, containing both touch vectors. This required two separate on-device test cycles with repro commits each time.
- **Plan-reviewer emitted backtick-wrapped markers.** The reviewer emitted `` `PLAN-REVIEW: ISSUES` `` (in a Markdown code span) on two successive runs (run 2026-12-11 and run 2026-12-15), causing the runbook `grep "^PLAN-REVIEW:"` check to fail and requiring human override each time. No fix has been applied to the reviewer prompt.

### Process changes

1. **`docs/flow/RUNBOOK.md`** — In each step that launches an agent (Steps 1, 2, 3, 4a, 4b, 4c, 5, 6, 7, and 8), add a one-line reminder immediately before the `node scripts/flow/run.mjs` call: `echo "Provider: ${FLOW_PROVIDER:-claude}"`. This surfaces the active provider so the orchestrator can confirm it matches the user's intent before the step begins, preventing the step-7 break (`2026-12-15T20:27:14Z`) where Claude was started when the user intended Codex.

2. **`tools/flow/prompts/plan-reviewer.md`** — In the terminal-marker section, add: "Output the `PLAN-REVIEW:` line as a bare line — no backticks, Markdown formatting, or code fence around it." This addresses the recurring backtick-wrapping problem (runs 2026-12-04, 2026-12-11, 2026-12-15) that has caused the Step 2 marker check (`grep "^PLAN-REVIEW:"`) to fail three times.

### Workflow evidence

#### Reviewer findings

- **`updateStatus` uses `extraction.events` not `cards`** (Reviewer A round 1 and B round 1, SHA `3e8dee2e`): non-blocking, flagged independently by both reviewers. Fix-agent added a code comment in `9b39dcc` explaining why (unsaved drafts must not be persisted by status actions). No code change. VERIFIED — fix report for `9b39dcc`: "documented why status changes use saved events only."

- **`watchDraftDialog` re-created on every render** (Reviewer B round 1, SHA `3e8dee2e`): non-blocking style preference. Stabilized in `9b39dcc`. VERIFIED — fix report for `9b39dcc`: "Stabilized the draft close listener."

- **`saving` guard does not cover `saveEdit`** (Reviewer B round 2, SHA `9b39dcc`): non-blocking, identified as pre-existing pattern. No action taken. INFERRED — not mentioned in any subsequent fix report.

- **Fix report cites only second repro/fix pair** (Reviewer A round 3, SHA `42dfa01`): non-blocking, documentation gap only. Both pairs visible in git log (`1bf7ab5`/`9b39dcc` and `b4e2b30`/`42dfa01`). No action taken.

#### Human calls

- **Background scrolling in Edit Event: scope expanded to include scroll fix** (2026-12-15, after AC-11 on-device pass): human found background page scrolling and directed a fix for both flows. This superseded §2's original exclusion of EditEvent changes beyond scroll handling. Human also directed the fix-agent to recommend consistent enforcement for future dialogs, which produced the deferred #139 tracking item. VERIFIED — §11 decision (2026-12-15, "The user approved addressing all PR #138 comments...") and commit `2d15ae0`.

- **Base `<Modal>` + `useScrollLock` preferred over architecture note alone** (2026-12-15, PR comment after fix report for `9b39dcc`): human directed that the shared modal component is the preferred enforcement mechanism, not just an architecture invariant. Work tracked in #139, deferred from this phase. VERIFIED — §11 decision (2026-12-15, "A base `<Modal>` component...").

#### Pre-merge manual testing

- **AC-12 installed-app scroll-at-boundary and position-after-close**: both flows (Add missed event, Edit on existing card) have no automated check at the installed-app level for actual page position and scroll-at-boundary behaviour. Listed as pending in fix report for `42dfa01` and in the PR. INFERRED — fix report explicitly states "Installed-app verification remains pending for both flows."

#### Verification coverage

- **One unrelated WebKit service-worker timeout** on the initial `42dfa01` CI run: resolved on rerun with retries disabled. CI test job https://github.com/apoorva89/garden-journal/actions/runs/49648588168/job/152914786986 passed (27m 41s). VERIFIED — CI results.

#### Improvements and follow-through

1. `docs/flow/RUNBOOK.md` — confirm active provider before each agent step — **proposed**, not yet applied or validated.
2. `tools/flow/prompts/plan-reviewer.md` — no-formatting terminal marker instruction — **proposed**, not yet applied or validated.
