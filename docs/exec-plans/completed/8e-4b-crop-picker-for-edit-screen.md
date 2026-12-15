# Exec plan: Crop picker for the Edit Event screen

Build plan: docs/BUILD_PLAN.md, phase 8e-4b
Approved: apoorva89, 2026-12-14 (confirmed in the workflow conversation)

Rules for this file:

- Sections 1 to 8 are the approved contract. Do not change them without an approved plan change (section 11).
- Sections 9 to 11 are living. Update them as work proceeds.
- Write "None" for any section with nothing to record. Do not invent entries.
- Checklists appear only in section 9.

## 1. Purpose

Phase 8e-4b makes the resolved crop editable on the Edit Event screen that 8e-4a shipped. Until now
the crop on a review card is read-only: the user can change the event type, notes, and (for a Fix)
the linked problem, but not the crop the AI resolved — or failed to resolve. This phase replaces the
read-only crop line in `components/journal/EditEvent.tsx` with a searchable picker over existing crop
types, plus an inline "Create new crop" affordance, and hides the picker (clearing the crop) when the
event type is `general`. Choosing or creating a crop writes `EventReview.resolvedCropTypeId`; because
the crop drives instance resolution (8e-3), a crop change re-resolves the card's instance so no stale
`resolvedInstanceId` survives. It touches `ARCHITECTURE.md` §2 (the `EditEvent.tsx` note) and §4 (the
review view: the crop is now editable and a crop change re-resolves the instance). It realizes the
D-118 consequence "8e-4b adds crop editing that feeds the same overlay" and reuses `InstanceQuickCreate`
through the existing 8e-3 notice (D-116, D-051).

## 2. Scope

### In scope

- **Searchable crop picker in the Edit Event dialog** (`components/journal/EditEvent.tsx`), replacing
  the 8e-4a read-only crop line. It searches **existing crop types only** (via `getAllCropTypes`,
  sourced directly or passed from `SyncReview`), filtering by a case-insensitive substring match on
  the crop name, matching the existing `CropTagSheet`/`NewCropForm` search behaviour. On open it shows
  the card's current resolved crop as the selection (or an empty/unselected state when the card has no
  resolved crop).
- **Picker visibility follows the event type, in real time.** The picker is shown when the Edit
  dialog's current event-type value is `observation`, `problem`, `fix`, `nursery_pickup`, `harvest`,
  or `lesson`, and hidden when it is `general`. Visibility reacts to the type picker's current value
  within the open dialog (the same in-modal reactivity the 8e-4a problem-linkage and lesson-filing
  controls already use): switching the type to `general` hides the picker and clears the in-session
  crop selection; switching away from `general` shows the picker again (with no crop selected until the
  user picks one).
- **Inline crop creation.** The picker offers a "Create new crop" affordance that creates a new
  `CropType` (via `createCropType({ name, lessons: [] })`, as `CropTagSheet` does) and returns to the
  Edit dialog with that crop selected. It creates a **crop type only**; the first instance for the
  entry's year is handled by the existing 8e-3 instance-resolution notice (`InstanceQuickCreate`),
  which appears on the card once the new crop is selected and has no instance for that year. An
  inline-created crop type is a real crop and persists whether the Edit is saved or cancelled; only the
  card's `resolvedCropTypeId` is subject to Save/Cancel (see §11).
- **Crop selection is stored in `EventReview.resolvedCropTypeId`** on Save (null when the effective
  type is `general`), mirroring how 8e-4a stores the resolved problem in `resolvedLinkedProblemId`
  rather than in `edits` (a resolved database id, not a model value — I-15, D-118). `extracted`
  (including the AI's `matchedRosterName`) is left unchanged.
- **Crop change re-resolves the instance.** On Save, when the card's resolved crop differs from the
  crop it opened with (including cleared to null on a `general` type), `resolvedInstanceId` is reset
  and re-resolved for the new crop against the entry's year: it is set to the new crop's matching
  instance if one exists, otherwise left null so the 8e-3 missing-instance notice appears and Confirm
  stays disabled. A stale instance id from the previous crop never survives a crop change. This extends
  the existing `resolveInstances` wiring in `SyncReview`, which currently only *sets* an instance and
  never *clears* a stale one.
- **Save enables on a crop change.** The 8e-4a rule (Save disabled until an editable value changes) is
  extended so that selecting a different crop — or clearing it via a `general` type — enables Save, and
  reverting the crop to its opened value disables Save again (alongside the existing event-type, notes,
  and problem-linkage change detection).
- **Lesson-filing indicator reflects the picker.** The 8e-4a read-only lesson-filing destination
  ("Filed under <crop>" vs. "Filed as a general lesson") now reflects the picker's current crop
  selection within the open dialog.
- **Review-view wiring** (`app/(tabs)/journal/sync/SyncReview.tsx`): on save, update the card's
  `resolvedCropTypeId` and (re-resolved) `resolvedInstanceId`, persist via `savePendingExtraction`, and
  display the newly selected or inline-created crop's name on the main review card and in the
  instance-resolution notice — which requires the selected/created `CropType` to be present in the
  view's crop-type state (the implementer chooses whether `onSave` carries the chosen `CropType` or the
  view re-reads `getAllCropTypes`).
- **Tests**: e2e tests for the picker, inline creation, the type/visibility reactions, the stored
  `resolvedCropTypeId`, and the instance re-resolution, in `e2e/sync.spec.ts`; one manual on-device
  check for the search/keyboard/inline-create touch flow.
- **Doc updates**: `ARCHITECTURE.md` §2 (the `EditEvent.tsx` note gains the crop picker and inline
  creation) and §4 (the review card's crop is editable via a searchable picker with inline creation,
  and a crop change re-resolves the instance); a draft `docs/DECISIONS.md` D-119 recording the
  crop-editing model (crop stored in `resolvedCropTypeId` on edit, cleared on `general`, instance
  re-resolved on crop change, inline create = crop type only), as a cross-phase interface consumed by
  8e-4c and 8e-5 (see §11).

### Out of scope

- **"Add missed event" and the manual Confirm gate (8e-4c).** This phase edits the crop on
  AI-produced cards only; it adds no way to create a card with a null `extracted`.
- **Cross-card problem linkage (8e-4d).** The Fix problem-linkage control still lists committed open
  problems only; this phase does not change it.
- **Committing anything to `cropEvents`, `generalNotes`, or `CropType.lessons` (8e-5).** The
  lesson-filing indicator remains display-only; nothing is written to a timeline store, and
  `addLessonToCropType` is not called. Inline crop creation writes a `cropTypes` record (a crop type,
  not a committed event or a lesson), which does not touch any of the three I-14 stores — the same
  pre-commit crop creation that `CropTagSheet` already performs on the New Entry screen.
- **Inline *instance* creation inside the picker.** Creating the first instance stays with the existing
  8e-3 notice (`InstanceQuickCreate`); the picker creates only the crop type. (Alternative considered
  and rejected in §11.)
- **Filtering open problems by crop, or changing the problem-linkage control.** Problem linkage is
  independent of the crop (`getAllOpenProblems(year)` is year-scoped), so a crop change does not touch
  `resolvedLinkedProblemId`; that field is still only cleared when the effective type leaves `fix`
  (8e-4a / D-118).
- **Any `lib/db.ts` schema change.** `EventReview.resolvedCropTypeId` already exists;
  `getAllCropTypes`, `createCropType`, `getCropInstancesByType`, and `savePendingExtraction` already
  exist. No new store, index, or field, and no DB wipe.

## 3. Files

Single PR unit. The picker, inline creation, the type/visibility reactivity, and the instance
re-resolution are the one "crop picker for the Edit screen" feature and are reviewed together.

**lib/**

- None. No `lib/db.ts` change (the fields and functions used already exist); no new `lib/` module.

**components/**

- `components/journal/EditEvent.tsx` — modified. Replace the read-only crop line (`<p>{cropName}</p>`)
  with a searchable crop picker (existing crops only) plus an inline "Create new crop" affordance;
  show/hide it by the current event-type value and clear the crop when the type is `general`; hold the
  selected crop in local state seeded from the card's `resolvedCropTypeId`; include a crop change in
  the Save-enable (`changed`) condition; make the lesson-filing indicator reflect the selected crop; on
  Save, carry the chosen `resolvedCropTypeId` (null for `general`) to `onSave`. Reads the crop list via
  `getAllCropTypes` (or a prop from `SyncReview`) and creates crops via `createCropType` from `lib/db`.

**app/**

- `app/(tabs)/journal/sync/SyncReview.tsx` — modified. In the edit-save path (`saveEdit`): apply the
  new `resolvedCropTypeId`, reset and re-resolve `resolvedInstanceId` when the resolved crop changed
  (extending `resolveInstances` so a stale instance is cleared, fetching the new crop's instances via
  `getCropInstancesByType`), persist via `savePendingExtraction`, and ensure the selected/created
  `CropType` is in the view's crop-type state so the main card and the instance notice show the right
  crop name. No change to the Confirm/Dismiss/Undo/Done controls.

**tests/**

- None (no new unit-level pure logic; see §4).

**e2e/**

- `e2e/sync.spec.ts` — modified. A new `describe` block "Interactive review: crop picker" holds the
  e2e ACs. The seed helpers are extended to seed more than one existing crop type (so the search can
  filter and a crop change can target a different crop) and to seed a second crop's instance for the
  entry's year (so a crop change can re-resolve to an existing instance, and a change to a crop without
  one can be shown). Existing seeding behaviour is preserved.

**docs/**

- `docs/ARCHITECTURE.md` — two updates:
  - §2 `components/` note for `EditEvent.tsx`: it now includes a searchable crop picker (existing crops
    only) with inline crop creation, shown for every event type except `general`.
  - §4 (review view): the review card's crop is editable through the Edit screen's searchable picker
    with inline crop creation; selecting or creating a crop sets `resolvedCropTypeId` (cleared to null
    for a `general` type), and a crop change re-resolves the card's `resolvedInstanceId`.
- `docs/DECISIONS.md` — add draft D-119 (see §11). No existing entry is renumbered. D-118's
  consequence "8e-4b adds crop editing that feeds the same overlay" is realized here; D-118 stays
  Current.

## 4. Acceptance criteria

Each criterion is a test case. Write the test first and confirm it fails for the right reason. This
phase is UI behaviour layered on the existing resolved fields (`resolvedCropTypeId`,
`resolvedInstanceId`); it adds no new pure function, so the automatable criteria are e2e (crop
selection, visibility, and the stored result are observable through the DOM and IndexedDB) plus one
manual on-device check.

| ID   | Observable behaviour | Level | Test file and name |
| ---- | -------------------- | ----- | ------------------ |
| AC-1 | In one Edit session, the crop picker is present when the type picker is set to each of `observation`, `problem`, `fix`, `nursery_pickup`, `harvest`, and `lesson`, and absent when it is `general`. | e2e | `e2e/sync.spec.ts` — "crop picker is shown for every event type except general" |
| AC-2 | Within one Edit session, switching the type picker to `general` hides the crop picker and clears the in-session crop selection; switching back to a non-`general` type shows the picker again with no crop selected. | e2e | `e2e/sync.spec.ts` — "changing the type to general clears and hides the crop picker; changing away shows it" |
| AC-3 | Saving a card whose effective type was changed to `general` stores `resolvedCropTypeId` null and `resolvedInstanceId` null, and the main review card no longer shows the previous crop. | e2e | `e2e/sync.spec.ts` — "saving a card changed to general clears the stored crop and instance" |
| AC-4 | Typing a query in the crop picker filters the listed crops to existing crop types whose name matches (case-insensitive substring); a non-matching existing crop is not listed, and no crop outside the stored crop types appears. | e2e | `e2e/sync.spec.ts` — "crop picker search filters existing crops only" |
| AC-5 | Selecting an existing crop in the picker and saving stores that crop's id in `resolvedCropTypeId`, and the main review card then shows that crop's name. | e2e | `e2e/sync.spec.ts` — "choosing an existing crop stores resolvedCropTypeId and shows the crop name" |
| AC-6 | Using "Create new crop" with a new name creates one `cropTypes` record, returns to the Edit dialog with that crop selected, and on save stores the new crop's id in `resolvedCropTypeId`; the main review card shows the new crop's name. | e2e | `e2e/sync.spec.ts` — "inline create adds a crop type, selects it, and stores its id on save" |
| AC-7 | Changing a card from a crop with an instance for the entry's year to a **different** crop that also has an instance for that year, then saving, sets `resolvedInstanceId` to the **new** crop's instance (not the old one); changing instead to a crop with **no** instance for that year sets `resolvedInstanceId` null, shows the missing-instance notice, and leaves Confirm disabled. | e2e | `e2e/sync.spec.ts` — "changing the crop re-resolves the instance and never keeps a stale one" |
| AC-8 | Opening Edit on a card with a resolved crop shows that crop as the picker's current selection (not empty), and the 8e-4a read-only crop line is no longer present. | e2e | `e2e/sync.spec.ts` — "Edit opens with the resolved crop selected in the picker" |
| AC-9 | On opening Edit, Save is disabled; selecting a different crop enables Save; reverting the picker to the originally resolved crop disables Save again. | e2e | `e2e/sync.spec.ts` — "a crop change enables Save and reverting it disables Save" |
| AC-10 | For an effective `lesson` event, the lesson-filing indicator shows "Filed under <crop>" when a crop is selected in the picker and "Filed as a general lesson" when no crop is selected, reacting within the open dialog. | e2e | `e2e/sync.spec.ts` — "lesson-filing indicator follows the selected crop" |
| AC-11 | An edit that selects an existing crop and an edit that creates a crop inline both leave `cropEvents`, `generalNotes`, and every `CropType.lessons` unchanged (I-14); only `pendingExtractions` (and, for the inline case, a new `cropTypes` record) is written. | e2e | `e2e/sync.spec.ts` — "editing the crop leaves cropEvents, generalNotes, and lessons unchanged" |
| AC-12 | Using "Create new crop" with a new name and then **cancelling** the Edit dialog leaves the new `cropTypes` record in the database (the crop persists) and leaves the card's `resolvedCropTypeId` unchanged from its pre-edit value — the inline-created crop survives but the card's crop selection does not (§11). | e2e | `e2e/sync.spec.ts` — "cancelling after inline create keeps the new crop but not the card's selection" |
| AC-13 | Opening Edit on a card with **no** resolved crop (`resolvedCropTypeId` null, non-`general` type) shows the picker in an empty/unselected state with no crop pre-selected — it does not default to the first crop in the list or seed stale data. | e2e | `e2e/sync.spec.ts` — "Edit opens with no crop selected when the card has no resolved crop" |
| AC-15 | Starting from a card with **no** resolved crop (`resolvedCropTypeId` null, non-`general` type), selecting an existing crop that **has** an instance for the entry's year, then saving, sets `resolvedInstanceId` to that crop's instance and enables Confirm; selecting instead a crop with **no** instance for that year sets `resolvedInstanceId` null, shows the missing-instance notice, and leaves Confirm disabled. | e2e | `e2e/sync.spec.ts` — "selecting a crop on a card that had none resolves (or fails to resolve) the instance" |
| AC-14 | On the installed app, the crop picker search accepts keyboard input and filters, "Create new crop" creates and selects a crop, and the selection returns to the Edit screen with the crop shown. | manual | On-device check (installed home-screen app); listed as pending in the PR. |

## 5. Invariant check (ARCHITECTURE §9)

| Invariant | Touched | How it is held | Test or check |
| --------- | ------- | -------------- | ------------- |
| 1. Dependencies run one way: `app/` → `components/` → `lib/`. `lib/` never imports from `components/` or `app/`, and `components/` never imports from `app/`. | yes | `EditEvent.tsx` (in `components/`) imports only from `lib/` (`lib/db`, `lib/ai/extractionSpec`, `lib/review/cardState`); `SyncReview` (in `app/`) imports the component and `lib/`. No reverse import. | Code review; the component imports nothing from `app/`. |
| 2. Only `lib/db.ts` touches IndexedDB. | yes | Crop list via `getAllCropTypes`, crop creation via `createCropType`, instance lookup via `getCropInstancesByType`, and persistence via `savePendingExtraction` all go through existing `lib/db.ts` functions. Neither the component nor the view touches IndexedDB directly. | Code review; AC-5/AC-6/AC-7 exercise the stored path. |
| 5. All writes go to IndexedDB first. Save paths make no network calls. | yes | Searching, selecting, creating a crop, and saving write to IndexedDB and make no network call. | AC-5/AC-6 assert stored results; e2e asserts no AI/weather request during the edit flow. |
| 11. Every create, update, and delete function in `lib/db.ts` returns the affected record (D-036). | no | No `lib/db.ts` mutation function is added or changed; `createCropType` and `savePendingExtraction` already return their records. | n/a |
| 13. Weather and AI calls happen only in the sync orchestrator, started by the user, never at save. | yes | Editing the crop, creating a crop, and saving make no provider or weather call. | e2e route interception asserts no AI/weather request during the edit/save flow (per AC-11's save). |
| 14. Nothing reaches `cropEvents`, `generalNotes`, or `CropType.lessons` until the user confirms that card. | yes | This phase writes only to `pendingExtractions` and (for inline create) a new `cropTypes` record — a crop type, not a committed event or a lesson. No `cropEvents`, `generalNotes`, or `CropType.lessons` write occurs. The Done commit is 8e-5. | **AC-11** asserts `cropEvents`, `generalNotes`, and `lessons` are unchanged by an edit that selects a crop and by one that creates a crop inline. |
| 15. The model never sees database IDs. `matchedRosterName` is a name and `linkedProblemRef` is an ephemeral label; app code resolves both after parsing. | yes | The chosen crop is resolved to `resolvedCropTypeId` (a database id) app-side; `extracted.matchedRosterName` is left unchanged, and no id is placed in `extracted` or `edits`. | Code review; AC-5/AC-6 store the id in `resolvedCropTypeId`, not in `extracted`/`edits`. |
| 17. `ExtractedEventSchema` is the single source for extraction types. Derive the tool schema and the TypeScript type from it; never write a second one. | yes | `resolvedCropTypeId` is an existing resolved field; no schema or extraction type is added or duplicated. | Code review; typecheck. |

Adds a field derived from another field: no. `resolvedInstanceId` is re-resolved from
`resolvedCropTypeId` and the entry year on Save, but it is an existing stored resolution field
populated by the same `resolveInstances` logic already in `SyncReview` — not a new denormalized field
with a cascade requirement. No cascade tests are required.

## 6. Dependencies and stop-and-ask triggers

- New packages: none.
- `lib/db.ts` schema or store changes: none. `EventReview.resolvedCropTypeId` and the functions used
  (`getAllCropTypes`, `createCropType`, `getCropInstancesByType`, `savePendingExtraction`) already
  exist. No store, index, field, type, nullability, or version change; no DB wipe (D-034).
- Service worker, manifest, or base path changes: none. The crop picker is a control inside the
  existing in-review Edit dialog, not a new route, so the service-worker navigation denylist (D-082) is
  untouched — consistent with D-118's modal decision.
- AI provider behaviour or extraction spec changes: none. The extraction prompt, tool schema,
  `ExtractedEventSchema`, and provider behaviour are unchanged.
- Build plan edits: none.

## 7. Decisions needed before approval

None. The design decisions (crop picker inside the Edit dialog rather than a route; crop stored in
`resolvedCropTypeId` rather than `edits`; inline creation producing a crop type only with the instance
handled by the existing 8e-3 notice; resetting and re-resolving `resolvedInstanceId` on a crop change;
inline-created crops persisting regardless of Save/Cancel) were resolved while writing and are recorded
in §11. None departs from the build-plan scope for 8e-4b.

## 8. Open questions

None.

## 9. Progress

Checklist, mandatory. Timestamped in UTC. Record the failing-test step as well as the passing step, so
the order of work is visible. (Implementer adds entries starting at step 3; empty until then.)

- [x] 2026-12-14T20:45:25Z — Ran the committed crop-picker tests against the baseline. Confirmed
  all 28 cases failed across Chromium and WebKit. The picker controls were absent, and saving a
  General event retained the crop and instance IDs.

- [x] 2026-12-14T20:49:26Z — Committed the picker, review save wiring, architecture updates and
  D-119 in `0644bcb`. All 28 crop-picker browser cases passed on the final code. The full local
  browser suite passed 252 cases with two existing production-only service-worker skips. Lint,
  typecheck, all 178 unit tests, and the static export and service-worker build passed.
- [x] AC-14 verified by the owner in PR #134 before the selection label change.
- [x] 2026-12-14T23:59:23Z — Three fresh browser contexts reproduced enabled Save on a legacy
  General edit, a missing selection label during filtering, and a lesson storing cherry-instance.
  Committed the failing tests in 79397a3 before editing source.
- [x] 2026-12-15T00:00:21Z — All 38 picker cases passed in Chromium and WebKit, including
  failed creation recovery and the entry-year override. Lint, typecheck and 178 unit tests passed.
- [x] 2026-12-15T00:02:30Z — Static export and service worker build passed. Full browser suite passed
  262 cases with two existing production-only skips.
- [x] AC-14 follow-up — The owner confirmed on-device in PR #134 that the updated selected-crop
  display works at `737ba5f`.
- [x] 2026-12-15T00:15:02Z — Added coverage for a missing lesson crop record and a second form submit
  during inline creation. All 42 picker cases passed across Chromium and WebKit. Typecheck and
  lint passed.
- [x] Review round 1 on `0af0d97`: Reviewer A — APPROVED; non-blocking: A1 inline-create failure
  path and "Back to crops" button, A2 `entryYear`/`resolvedYear` divergence observation.
  Reviewer B — APPROVED; non-blocking: B1 opened-crop sort order intentional (§11), B2 Save
  enabled on legacy `general` cards with stale `resolvedCropTypeId` (defect), B3 lesson events
  setting `resolvedInstanceId` via `changedCrop` branch (defect); human comment: lessons belong
  at the crop type level.
- [x] Review round 2 on `737ba5f`: Reviewer A — APPROVED; non-blocking: A1 `"Unknown crop"`
  lesson-filing fallback unreachable by design, A2 `addCrop` re-entrancy guard untested.
  Reviewer B — APPROVED; non-blocking: B1 `missingInstanceCrop === null` branch in `saveEdit`
  allegedly unreachable (confirmed reachable in §10), B2 AC-14 on-device check pending.
  Human on-device: updated selected-crop display works at `737ba5f`.
- [x] Review round 3 on `f437840`: Reviewer A — APPROVED; non-blocking: A1 year-divergence
  observation intentional per §11 and D-119, A2 two gap tests added alongside source fix
  acceptable. Reviewer B — APPROVED; no non-blocking items. Human — FLOW-VERDICT APPROVED.
- [x] CI passed on `f437840`: test job (6 m) and deploy (12 s) both passed.

## 10. Surprises & discoveries

- PR #134 review B1 at `737ba5f` — Keep the previous-card eligibility check in `saveEdit`.
  A lesson with a crop has no instance and returns null from `missingInstanceCrop`. Changing
  only its type to observation makes the same crop eligible. The existing “lesson edits keep
  only the crop type with or without a crop change” test verifies that Save resolves the
  Cherry Tomato instance on this transition. Checking only `cropChanged` would skip that lookup.

- 2026-12-14T20:47:30Z — Resolved. ESLint reported `ENOENT` while Playwright was recreating
  `test-results`. Running lint after the test directory was recreated passed.

## 11. Decision log

- 2026-12-10: **The crop picker lives inside the Edit Event dialog, not a new route.** Reason: a route
  under `/journal/sync/` would interact with the service-worker navigation denylist and base path
  (D-082); keeping the picker inside the already-precached Edit dialog matches D-118's modal decision
  and the "returns to the Edit screen with the new crop selected" build-plan wording. Alternative: a
  nested route or a separate full-screen picker (rejected — touches the SW denylist and adds navigation
  for no product gain). Within the build-plan scope for 8e-4b.
- 2026-12-10: **Crop selection is stored in `EventReview.resolvedCropTypeId`, not in `edits`.** Reason:
  `edits` is a `Partial<ExtractedEvent>` holding model-shaped values; a resolved crop is a database id,
  which already has a home in `resolvedCropTypeId` (the same field the AI resolver and the read-only
  card use), exactly mirroring 8e-4a's treatment of `resolvedLinkedProblemId` (D-118, I-15).
  `extracted.matchedRosterName` (the AI's name) is left unchanged. Alternative: put the crop in `edits`
  (rejected — places a resolved id where a model value belongs and duplicates state). Within scope.
- 2026-12-10: **Inline "Create new crop" creates a crop type only; the first instance is created by the
  existing 8e-3 missing-instance notice (`InstanceQuickCreate`).** Reason: the build-plan Done-when for
  8e-4b requires only that inline creation "returns to the Edit screen with that crop selected"; once a
  new crop is selected it has no instance for the entry's year, so the already-wired 8e-3 notice appears
  and creates the instance through `InstanceQuickCreate` — satisfying D-116's expectation that 8e-4
  reuses that component, without duplicating instance creation inside the picker. Alternative: create
  the crop type and its first instance together inside the picker (rejected — duplicates the 8e-3 flow
  and exceeds the build-plan Done-when). Within scope.
- 2026-12-10: **On Save, a crop change resets and re-resolves `resolvedInstanceId`.** Reason: the crop
  drives instance resolution (8e-3); the existing `resolveInstances` in `SyncReview` only *sets* an
  instance and never *clears* a stale one, so changing from crop A (with instance A) to crop B would
  otherwise leave A's instance id on a B card and feed a wrong instance to the 8e-5 commit. Clearing it
  and re-resolving for the new crop keeps `resolvedInstanceId` consistent with `resolvedCropTypeId` and
  lets the 8e-3 notice appear when the new crop has no instance. Alternative: defer re-resolution to a
  page reload (rejected — a stale notice/Confirm state would persist within the session, and the save
  path already re-resolves). Covered by AC-7 (crop → different crop) and AC-15 (null → crop). Within
  scope.
- 2026-12-10: **An inline-created crop type persists whether the Edit is saved or cancelled; only the
  card's `resolvedCropTypeId` is subject to Save/Cancel.** Reason: creating a crop type is a real,
  immediate action that may be wanted elsewhere, matching `CropTagSheet`'s existing behaviour on the New
  Entry screen; the card's crop selection, like its other edits, changes only on Save. Alternative: roll
  back the created crop on Cancel (rejected — inconsistent with existing crop creation and would discard
  a crop the user may reuse). Within scope.
- 2026-12-10: **The phase ships as a single PR (no PR-unit split) with e2e + one manual AC and no new
  unit tests.** Reason: the crop picker, inline creation, visibility reactivity, and instance
  re-resolution are one tightly coupled feature exercised through the Edit dialog and the review card;
  the phase adds no new pure function (it layers UI on existing resolved fields and extends the existing
  `SyncReview` `resolveInstances` wiring), so the automatable criteria are e2e, with a single on-device
  manual check for the keyboard/touch search-and-create flow. Alternative: force a unit-test extraction
  of the instance-clearing logic (rejected — `resolveInstances` is already a local `SyncReview`
  function, and extracting it is an unrequested refactor outside this phase's scope). Within scope.

- 2026-12-14: **Added AC-15 for the null → crop instance re-resolution transition** (review comment,
  Finding 1). AC-7 exercised only crop → different-crop transitions; the realistic null → crop case —
  the AI resolved no crop and the user picks one for the first time in Edit — exercises the save path's
  instance-set branch (and the missing-instance branch) with no prior test. AC-15 covers both the
  "null → crop with instance" (sets `resolvedInstanceId`, enables Confirm) and "null → crop without
  instance" (leaves it null, shows the notice, Confirm stays disabled) transitions. This closes the
  coverage gap the reviewer identified in the §2 re-resolution rule ("when the card's resolved crop
  differs from the crop it opened with", which includes null → non-null). No scope, file-list, or
  invariant change — the §3 e2e seed helpers already seed crops with and without an instance for the
  entry's year, so no new seeding is required; it adds one e2e case to the existing
  `e2e/sync.spec.ts` block. Within the approved §1–8 contract (an added test case, not a scope change).

- 2026-12-14: **Pass the review’s loaded crop list to Edit and add newly created crops to review
  state immediately.** This keeps the crop available when reopening Edit after cancellation and
  avoids a second IndexedDB read after creation. The alternative was reloading the list from the
  database whenever Edit opened or a crop was created.
- 2026-12-14: **Put the opened crop first in the matching list.** This keeps the initial selection
  visible when the crop list scrolls. The alternative was automatically scrolling to the selected
  crop, which could hide the first results on open.
- 2026-12-14: **Pass the changed card and entry year to the existing resolver on a crop change.**
  This lets a selected lesson crop resolve an instance while preserving the existing lesson Confirm
  and notice behavior. The alternative was using the notice predicate for all lookups, which would
  skip the approved crop-change lookup for lessons.

- 2026-12-15: The owner clarified in PR #134 that lessons belong to crop types. This supersedes
  the earlier lesson lookup choice. Both edit and resolution use the existing eligibility check.
  Crop changes still use the entry year for eligible events. The notice and quick creation retain
  the resolved year. A separate live label keeps the selection visible while filtering without
  changing the opened crop’s position.

Draft durable decision to add to `docs/DECISIONS.md` on merge:

> ### D-119 — Crop editing on the Edit Event screen
> **Type:** Technical
> **Status:** Current
> **Date:** 2026-12-10
> **Phase:** 8e-4b
> **Context:** 8e-4a shipped the Edit Event screen with a read-only crop. D-118 anticipated that
> "8e-4b adds crop editing that feeds the same overlay." The crop drives instance resolution (8e-3) and
> the 8e-5 commit, so it must be editable without leaving a stale instance behind.
> **Decision:** The Edit Event dialog shows a searchable picker over existing crop types for every
> event type except `general`, with an inline "Create new crop" affordance that creates a `CropType`
> only (the first instance is created by the existing 8e-3 `InstanceQuickCreate` notice, D-116). The
> chosen crop is stored in `EventReview.resolvedCropTypeId` on Save (null when the effective type is
> `general`), never in `edits`, mirroring `resolvedLinkedProblemId` (D-118). When the resolved crop
> changes, Save clears the instance and resolves it for the entry year only for crop events, so a
> stale instance id never survives a crop change. An inline-created crop type persists regardless of
> Save/Cancel. The picker is a control inside the Edit dialog, not a route (D-082, D-118).
> **Alternatives:** Store the crop in `edits` (rejected — a resolved id belongs beside the other
> resolved fields, I-15); create the first instance inside the picker (rejected — duplicates the 8e-3
> flow); leave `resolvedInstanceId` untouched on a crop change (rejected — feeds a stale instance to the
> 8e-5 commit).
> **Consequences:** 8e-4c's manually added cards and 8e-5's commit read `resolvedCropTypeId` and
> `resolvedInstanceId` set through this picker; the crop-change instance reset guarantees the two stay
> consistent.

## 12. Outcomes & retrospective

### What was delivered

The crop picker for the Edit Event screen shipped in PR #134. All approved §2 scope items were
completed: searchable picker over existing crop types in `EditEvent.tsx` with inline crop creation,
real-time picker visibility by event type, instance re-resolution on crop change (entry year for
crop events; lessons and general always clear), Save enable/disable on crop change, lesson-filing
indicator updated to follow the picker, and architecture doc (§2, §4) plus D-119 updated.

Additions beyond the plan: AC-15 (null → crop instance re-resolution, identified by reviewer A
round 1) and a persistent "Selected crop: X" label (from the human's round-1 visibility comment).
Both stayed within the §1–8 contract.

Three review rounds; two fix commits (`737ba5f`, `f437840`). CI (test + deploy) passed on
`f437840`.

### What went well

- TDD order clean and verifiable: `5ef7137` (tests) preceded `0644bcb` (source); repro commits
  (`79397a3`) preceded the fix (`737ba5f`); reviewer A round 3 confirmed this evidence.
- AC coverage complete before the first review: all 15 ACs map to named e2e tests or one manual
  check; no AC relied on code-runs assertions.
- Existing `resolveInstances` and `missingInstanceCrop()` wiring absorbed the owner's lesson
  clarification with no architectural rework.
- Human on-device verification completed before the second fix commit.
- All defects were caught in round 1; rounds 2 and 3 had no blocking items.
- CI passed on the head SHA on both gates.

### What was harder than expected

- Round 1 found three defects (B2 stale General edits, B3 lesson instance resolution,
  selected-crop visibility) alongside two gaps, requiring a repro-then-fix cycle.
- The lesson instance resolution design was settled twice: §11 (2026-12-14) initially recorded
  "pass the changed card and entry year to the resolver"; the owner's round-1 comment clarified
  that `missingInstanceCrop()` should be used in both paths. The initial design did not account
  for the lesson→crop-event type-change without a crop change.
- Round 2 produced four non-blocking items (all addressed in `f437840`) despite no source
  defects, adding a third review cycle.

### Process changes

1. **`docs/exec-plans/TEMPLATE.md`** — The 2026-11-17 orchestration-breaks run recorded a TODO
   to add an explicit rule that §9 must not be pre-filled by plan-writers or plan-reviewers. The
   rule is now present in the template. Status: already applied — no further action needed.

2. **Plan-reviewer role prompt** (`.flow/` — exact file not surfaced in this phase) — The
   plan-reviewer wrapped `PLAN-REVIEW: ISSUES` in Markdown backticks in both Step 2 runs in this
   orchestration cycle, causing the runbook marker check to fail twice. Add to the plan-reviewer
   prompt's output format: "Terminal markers must appear as plain text — do not wrap them in
   Markdown backticks, inline code, or fenced code blocks."

### Workflow evidence

**Reviewer findings**

- A1 round 1 (`0af0d97`): Inline-create failure and "Back to crops" paths had no e2e coverage. Resolution: added recovery and retry coverage in `737ba5f`.
- A2 round 1 (`0af0d97`): `entryYear`/`resolvedYear` divergence noted; could leave `resolvedInstanceId` inconsistent. Resolution: added cross-year test in `737ba5f`; documented as intentional in §11 and D-119.
- B1 round 1 (`0af0d97`): Opened-crop stays at top after selection changes — intentional per §11. Noted by reviewer A round 3 for future readers.
- B2 round 1 (`0af0d97`): Save enabled on open for `general` cards with stale `resolvedCropTypeId` (defect). Resolution: normalized `cropId` from `openedCropId` in `737ba5f`. REPRO `79397a3`, FIX `737ba5f`.
- B3 / Human round 1 (`0af0d97`): Lesson events setting `resolvedInstanceId`; human clarified lessons belong to the crop type. Resolution: reused `missingInstanceCrop()` in both paths. REPRO `79397a3`, FIX `737ba5f`.
- Human round 1 (`0af0d97`): Selected crop not visually distinct from filtered list. Resolution: added persistent "Selected crop: X" label in `737ba5f`. REPRO `79397a3`, FIX `737ba5f`.
- A1 round 2 (`737ba5f`): `"Unknown crop"` lesson-filing fallback unreachable by design. Resolution: added missing-crop and subsequent-valid-selection test in `f437840`.
- A2 round 2 (`737ba5f`): `addCrop` re-entrancy guard untested. Resolution: added double-submit test in `f437840`.
- B1 round 2 (`737ba5f`): `missingInstanceCrop === null` branch allegedly unreachable — confirmed reachable in §10. No source change needed.
- B2 round 2 (`737ba5f`): AC-14 on-device check pending. Resolution: recorded human verification in §9.
- A1 round 3 (`f437840`): Year-divergence observation intentional per D-119; exercised by cross-year test.
- A2 round 3 (`f437840`): Two gap tests added alongside source fix — reviewer accepted as appropriate for gap coverage.

**Human calls**

- Lesson behavior (round 1): Human directed that lessons belong to the crop type and must not resolve to a crop instance, superseding the initial "pass changed card and entry year to the resolver" §11 decision. Required reusing `missingInstanceCrop()` in both paths. Outcome: B3 fix and both resolution paths are now consistent with D-119.

**Pre-merge manual testing**

- AC-14 (on-device crop picker search / inline-create): First verified before the selection-label fix (`0af0d97`). Re-verified on `737ba5f` after the label was added. Both recorded in §9 as resolved.

**Verification coverage**

CI passed on `f437840` (test: 6 m; deploy: 12 s). Separately, the local follow-up ran 42 focused crop-picker cases across Chromium and WebKit.

**Improvements and follow-through**

1. TEMPLATE.md §9 no-pre-fill rule (process change 1): **applied** — rule is in the current template.
2. Plan-reviewer terminal markers (process change 2): **applied**. The reviewer prompt now requires plain-text verdict markers.
