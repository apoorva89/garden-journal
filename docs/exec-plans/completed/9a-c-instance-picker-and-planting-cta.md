# Exec plan: Review instance picker and planting CTA

Build plan: docs/BUILD_PLAN.md, phase 9a-c
Approved: 2026-12-28, apoorva89 (proceed to Step 4a with Codex)

Rules for this file:

- Sections 1 to 8 are the approved contract. Do not change them without an approved plan change (section 11).
- Sections 9 to 11 are living. Update them as work proceeds.
- Write "None" for any section with nothing to record. Do not invent entries.
- Checklists appear only in section 9.

## 1. Purpose

Close the two remaining 9a gaps from issue #159 and the display half of issue #166. First, in the
sync review flow, stop silently auto-selecting an instance when a matched crop type has more than
one instance for the entry's year: surface a picker that lists each instance by variety, year and
source so the gardener can choose the right one. When exactly one instance matches, it is still
auto-selected with no picker, but the card now shows that resolved instance's variety and year so
the gardener can see which instance will receive the event (issue #166 display half — today an
auto-resolved instance is shown nowhere on the card). The instance `source` is shown only as
selection context — the review never suggests, overrides or warns about the event type based on
source. Second, in the Crop Timeline,
let the gardener add a planting date when the season summary is visible and no planting event
exists. Choose one of two types supported by the source layout (D-130) and set the date
through a custom date picker that keeps changes provisional until an explicit
confirm (issue #171), writing a `CropEvent` that has no journal entry. This phase touches
`ARCHITECTURE.md` §2 (a new `lib/` module and a new shared `components/` date picker), §3
(`CropEvent.entryId` becomes nullable) and §9 (invariants 1, 2, 5, 6, 11, 14, 15, 21, 22). It adds three
decisions to `docs/DECISIONS.md`: D-131 (review instance picker, source shown as context only),
D-132 (manual planting-date events with a nullable `entryId` and a planting-type selector) and
D-133 (shared provisional date-picker component). The broader #171 fix for the existing New Entry
and Entry Detail native date inputs stays a separate follow-up (§11); that retrofit would reverse
D-044 and needs human approval.

## 2. Scope

### In scope

**Unit 1 — Review instance picker (source shown as context)**

- Extract the existing `resolveInstances` helper (today private in
  `app/(tabs)/journal/sync/SyncReview.tsx`) to a new pure module `lib/resolveInstances.ts`,
  together with its two private helpers `missingInstanceCrop` and `resolvedYear`, so the
  multi-instance path is unit-testable. `SyncReview.tsx` imports them from there. No behaviour of
  the extracted helpers changes except the multi-instance rule below.
- **Multi-instance rule:** `resolveInstances` sets `resolvedInstanceId` only when **exactly one**
  instance matches the card's resolved crop type and year. Today it auto-selects the earliest of
  several matches (sorted by `createdAt`); after this phase, two or more matches leave the card
  unresolved (`resolvedInstanceId` stays `null`). Zero matches already leave it unresolved. The
  one-match case is unchanged.
- **Picker UI** (`SyncReview.tsx`): a card whose resolved crop type has **two or more** instances
  for the card's year shows a picker listing each instance by variety, year and source, plus a
  "Create new instance" action that opens the existing `InstanceQuickCreate` path. Selecting an
  instance — or creating one through that `InstanceQuickCreate` path — sets `resolvedInstanceId` on
  the card and persists it via `savePendingExtraction`, so both paths resolve the card identically
  and the resolution survives a reload (the create callback must persist, not only the select
  branch). The picker stays accessible after a first selection (its condition is the crop type
  having two or more instances, independent of resolution state), so selecting a different instance
  replaces `resolvedInstanceId` with the newly chosen instance and persists that change via
  `savePendingExtraction`: the last-selected instance is the resolved one, and that resolution
  survives a reload. A card whose crop type has
  **zero** instances keeps the current single "Create instance" quick-create gate. Confirm stays
  blocked while the instance is unresolved — this is already enforced by `canConfirm`
  (`lib/review/cardState.ts`), which requires a resolved instance for non-`general`/non-`lesson`
  events, so no new gating logic is added. To distinguish the zero- and multi-instance cases the
  component keeps the fetched instances per crop type in component state.
- **Single-instance display (issue #166 display half)** (`SyncReview.tsx`): when **exactly one**
  instance matches the card's resolved crop type and year, it is auto-selected with no picker (as
  today), but the card now displays that resolved instance's variety and year (e.g. "variety · year")
  so the gardener can see which instance will receive the event. No picker affordance is offered in
  this case — once a single instance is auto-resolved there is nothing to change to — so the display
  alone is sufficient. The instances-per-crop-type state the picker already loads covers this case;
  no extra fetch is added. This closes the display half of #166; the change-it half (two or more
  instances) is the multi-instance picker above. `CropInstance.variety` is a required non-blank
  string: `createCropInstance` trims it and rejects a blank value, and both instance-creation flows
  (`NewCropForm` and `InstanceQuickCreate`) require a non-blank variety before submitting (PR #179,
  outside this phase). A matched instance therefore always has a variety to display, so the card
  shows `variety · year` and the plan adds no year-only fallback. A blank variety could exist only
  in pre-#179 development data, which is not a supported stored state and is not special-cased here.
- **Source shown as context only** (`SyncReview.tsx`): the picker displays each instance's variety,
  year and `source` purely so the gardener can tell the instances apart and pick the right one.
  Resolving, selecting, switching or creating an instance leaves the card's event type exactly as
  extracted (overlaid with any explicit Edit override); the review makes no type suggestion, no
  automatic edit, and shows no warning based on `source`. The committed type is the extracted type
  or whatever the user set in Edit. `source` is never sent to the AI (invariant 15) and stays in
  component state only.

**Unit 2 — "Add planting date" CTA and nullable `entryId`**

- **Schema change (`lib/db.ts`) [pre-approved]:** `CropEvent.entryId` becomes `string | null`.
  Manually-created planting events have no journal entry. `createCropEvent` already accepts
  `entryId` through its input type, so it accepts `null` once the field type widens. No new or
  removed store or index; the existing `by-entryId` index simply omits null-keyed records (see §6).
- **"Add planting date" CTA** (`app/crline/CropTimeline.tsx`): in the season summary, when the
  instance has **no** `sown`, `transplanted`, or `nursery_pickup` event, render an interactive
  "Add planting date" prompt in place of the omitted first stat box. Activating it opens a planting
  control with exactly two choices for the saved instance source and a date picker (below).
  Seed offers Sown (`sown`, default) and Transplanted (`transplanted`). Nursery offers
  Nursery pickup (`nursery_pickup`, default) and Transplanted (`transplanted`). Each choice
  has an origin box in the source's D-130 layout. On explicit confirm the control writes
  exactly one `CropEvent` to `cropEvents` via
  `createCropEvent` with `entryId: null`, the chosen date, the chosen type, the instance's id as
  `cropInstanceId`, empty notes, `linkedProblemId: null`, and empty `photos`. Cancel/dismiss writes
  nothing. After the write the timeline reloads so the new event appears and the CTA is replaced by
  the origin stat box. The CTA lives **inside the season summary**, which 9a-b renders only when the
  instance has at least one event; when the instance has **no events at all** the shipped 9a-b empty
  state ("No events yet…") renders unchanged and no "Add planting date" CTA appears anywhere on the
  screen (delegated empty-timeline decision, §11; the empty-timeline backfill is out of scope below).
- **Date picker (issue #171):** the Add planting date control uses a custom, in-app date picker —
  not the native `<input type="date">` — so the user can adjust day, month and year in one
  interaction. Changing month or year keeps the picker open for day selection; the date stays
  provisional until an explicit Confirm applies the complete valid date; Dismiss discards the
  pending changes and writes nothing. When changing the month or year makes the currently selected
  day invalid for the destination month (e.g. day 31 then switch to February, or day 29 in a
  non-leap year), the picker automatically adjusts the provisional day to the last valid day of
  that month — February 28 or 29 as appropriate, 30 for April/June/September/November — so the
  provisional date is never invalid; it does not clear the day, block Confirm, or close. The picker
  stays open until the user explicitly confirms or dismisses. The picker uses no `autoFocus` and
  preserves the app's `interactiveWidget: resizes-visual` viewport behaviour. It is built as a reusable component so
  the #171 follow-up can retrofit it onto the existing surfaces (§11).
- The Crop Timeline event card must render a manually-created planting event (`entryId: null`)
  without error. There is no source-entry link on the timeline card today, so the "graceful
  fallback" the build plan names is that the card renders normally for a null `entryId`; this is a
  manual on-device check (AC-15) plus the automated render assertion in AC-12.

### Out of scope

- The Crop Timeline screen UI itself (9a-b, shipped). This phase only adds the CTA to it.
- Editing a saved instance's source is separate [#184](https://github.com/apoorva89/garden-journal/issues/184).
- Changing how existing events display. Under D-130, even a planting event outside the source
  layout stays in the event list and suppresses the CTA (AC-14). Its origin box remains omitted.
- Treatment link editing on the timeline (9a-1, D-121).
- The Issues tab / Problem–Treatment threading (9b).
- Any source-based event-type suggestion, warning, or automatic edit in the review. Removed by
  decision (§11, D-1); source is context only.
- Sending any `source` data to the AI or any extraction-spec change (issue #159 is explicit that
  source stays client-side).
- The broader #171 retrofit of the existing New Entry date pill and the Entry Detail date edit to
  the custom picker. Kept as a separate follow-up (existing issue [#171]); it reverses D-044 and
  needs human approval, and touches the Entry Detail date edit owned by phase 12a. This phase only
  builds the reusable picker and wires it to the new CTA so the new surface does not regress (§11).
- A real source-entry link on timeline cards. None exists today; see §2. This phase does not add one.
- Editing or deleting a manually-created planting event after creation. Not planned (build plan
  "Open to-dos": editing committed events beyond their dates is 12b only).
- Adding a planting date from a **completely empty** timeline (an instance with zero events). The CTA
  lives in the season summary, which 9a-b suppresses in the empty state; surfacing an add-planting
  action there would redesign the shipped 9a-b empty state and raise empty-state layout questions this
  phase does not cover. It is a possible future enhancement, to be designed with the 9a-b empty state,
  not part of this phase (delegated empty-timeline decision, §11).

## 3. Files

Two PR units. Unit 2's `lib/db.ts` field widening is independent of Unit 1, so the units can be
built and merged in either order.

### Unit 1 — Review instance picker

#### lib/

- `lib/resolveInstances.ts` [new] — pure module. Holds `resolveInstances` (moved from
  `SyncReview.tsx`, with the multi-instance rule) and its helpers `missingInstanceCrop` and
  `resolvedYear`. Imports only types from `lib/db.ts` and `effectiveEvent` from
  `lib/review/cardState.ts` as needed. No DB or network access. Requires a new row in
  `ARCHITECTURE.md §2` (listed below). No other new `lib/` file is in scope.

#### app/

- `app/(tabs)/journal/sync/SyncReview.tsx` — import the extracted helpers; keep fetched instances
  per crop type in state; render the multi-instance picker (showing variety, year and source as
  context) and the "Create new instance" action; and, for the single-instance case, render the
  resolved instance's variety and year on the card (issue #166 display half) with no picker. No
  source-based event-type logic is added. If the
  picker is a new dialog or sheet it must use the shared `<Modal>` (§5); if extracted to its own
  file the only permitted new file is `components/journal/InstancePicker.tsx` [new, optional].

#### tests/

- `lib/__tests__/resolveInstances.test.ts` [new] — unit tests for `resolveInstances` (one / two+ /
  zero matches).

#### e2e/

- `e2e/sync-review.spec.ts` [new] — Playwright spec seeding `pendingExtractions`, `cropInstances`,
  and `cropTypes` through `indexedDB` in `page.evaluate` (following the `seedReview`/`seedDb`
  pattern in `e2e/sync.spec.ts`). Covers the one-instance (auto-select, no picker), one-instance
  display (resolved variety and year shown on the card, #166), multi-instance, multi-instance
  selection persisting across a reload, switching from one instance to another (the later selection
  becomes the resolved one and persists across a reload), picker-dismissed-without-selecting (card
  stays unresolved, Confirm blocked), zero-instance, create-from-picker (including that the created
  instance's resolution persists across a reload), and "instance selection never changes the event
  type" flows.
- `e2e/sync.spec.ts` — update only the earliest-instance test near line 1481 (AC-5, AC-20).
  Rename it for explicit selection. With multiple matches, assert the picker is visible, the
  stored instance ID is null and Confirm is disabled. Select a later instance and verify its exact
  stored ID and enabled Confirm both before and after reload. Open a fresh extraction with the
  same matches and verify the picker returns, the stored ID is null and Confirm is disabled.

#### docs/

- `docs/ARCHITECTURE.md` — add a `lib/resolveInstances.ts` row to the §2 `lib/` table, and update
  the §4 sync-pipeline prose so it matches this phase: `resolveInstances` now lives in the named
  `lib/resolveInstances.ts` module (not inline in `SyncReview.tsx`), and the on-load sentence
  "cards with a resolved crop that would write a crop event use the crop instance for the year of
  their resolved date" is amended to reflect that an instance is auto-resolved only when exactly
  one matches, with two-or-more matches leaving the card unresolved and showing the picker. No
  invariant change.
- `docs/BUILD_PLAN.md` — edit the 9a-c "Done when" first item (line 843), which today reads "One
  instance for the entry year: auto-selected, no picker shown (no change from today)", to reflect
  the #166 display half: "One instance for the entry year: auto-selected, no picker shown, but the
  card displays the resolved instance (variety · year) so the user can see which instance will
  receive the event." Auto-selection and the absence of a picker are unchanged; only the display is
  added. Human-approved (apoorva89, 2026-12-28); see §6 and §11.
- `docs/DECISIONS.md` — add **D-131** (finalised in §11).

### Unit 2 — "Add planting date" CTA and nullable `entryId`

#### lib/

- `lib/db.ts` [STOP-ASK — pre-approved in the build plan] — `CropEvent.entryId: string | null`.

#### components/

- `components/DatePicker.tsx` [new] — the reusable provisional date picker (day/month/year in one
  interaction, provisional-until-Confirm, Dismiss discards, no `autoFocus`, preserves
  `interactiveWidget: resizes-visual`). If presented as an overlay or sheet it uses `<Modal>` (§5).
  Documented in `ARCHITECTURE.md §2` `components/` (below). The exact filename is at the
  implementer's discretion; this is the only permitted new `components/` file for Unit 2 besides
  the optional CTA file below.

#### app/

- `app/crline/CropTimeline.tsx` — render the "Add planting date" CTA in the season summary when no
  planting event exists. Offer exactly the two choices and default for the source (§2). Open the date
  picker; write the event via `createCropEvent`; reload. If extracted, the only permitted new file
  is `app/crline/AddPlantingDate.tsx` [new, optional].

#### tests/

- `lib/__tests__/db.test.ts` — update the existing test `createCropEvent stores entryId and photo
  references` (line 713) so it reflects `entryId` as `string | null`; add a test that a `CropEvent`
  with `entryId: null` can be written and read back; add a test that `getCropEventsByEntryId`
  (which reads the `by-entryId` index) returns only the events for the queried entry id and never
  returns a `CropEvent` whose `entryId` is `null`.

#### e2e/

- `e2e/crop-timeline.spec.ts` — **update** the existing 9a-b test `no Add planting date CTA when no
  planting event` (it seeds an instance with a harvest but no planting event; that CTA-absent
  assertion is reversed in this phase — the CTA now appears) and revise AC-11 to check the exact
  options and default for each source, including the absence of the excluded type. Cover CTA visibility,
  date-picker-behaviour, invalid-day-clamps-to-last-valid-day, write, no-CTA-when-planting-event-exists,
  and **zero-events empty-state no-CTA** cases. The write case (AC-12) asserts the stored `CropEvent`
  has `entryId: null`, the chosen date and type, `cropInstanceId`, empty `notes`, `linkedProblemId:
  null`, and empty `photos`. The zero-events case (AC-26) seeds an instance with no events, asserts the
  9a-b empty-state message renders, and asserts no "Add planting date" CTA appears **anywhere on the
  page** (not only inside the season summary), so a CTA rendered outside the season-summary conditional
  would fail.

#### docs/

- `docs/ARCHITECTURE.md` — add the `components/DatePicker.tsx` component to §2 `components/`, and
  update the §3 denormalized-fields `CropEvent.entryId` row to note it is `null` for
  manually-created planting events that have no source entry.
- `docs/DECISIONS.md` — add **D-132** and **D-133** (finalised in §11).
- `docs/BUILD_PLAN.md` [STOP-ASK — approved by apoorva89, 2026-12-29] — separate human edit
  to the 9a-c Add planting date scope and corresponding "Done when" item (§6, §11).

## 4. Acceptance criteria

Each criterion is a test case. Write and run tests first. AC-1, AC-3, AC-4 and AC-17 cover
unchanged behaviour. Keep full coverage and accept passing regression tests for these four
without manufacturing failures. For all other automated criteria, confirm the tests fail for
the right reason before implementation.

### Unit 1 — Review instance picker

| ID   | Observable behaviour | Level | Test file and name |
| ---- | -------------------- | ----- | ------------------ |
| AC-1 | `resolveInstances` with exactly one instance matching a card's resolved crop type and year sets that card's `resolvedInstanceId` to that instance's id. | unit | `resolveInstances.test.ts` › `one matching instance is auto-selected` |
| AC-2 | `resolveInstances` with two or more instances matching the same crop type and year leaves every such card's `resolvedInstanceId` as `null` (no auto-select); the returned events are otherwise unchanged. | unit | `resolveInstances.test.ts` › `multiple matching instances are not auto-selected` |
| AC-3 | `resolveInstances` with zero matching instances leaves `resolvedInstanceId` as `null`. | unit | `resolveInstances.test.ts` › `no matching instance leaves the card unresolved` |
| AC-4 | Opening a review whose card matches a crop type with exactly one instance for the entry year shows no picker; the card's instance is resolved and Confirm is not blocked for an instance reason (the resolve/no-picker behaviour is unchanged from today). | e2e | `sync-review.spec.ts` › `single instance auto-selects with no picker` |
| AC-5 | Opening a review whose card matches a crop type with two or more instances for the entry year shows a picker listing each instance by variety, year and source; Confirm is disabled until one is selected; selecting an instance resolves it and enables Confirm. | e2e | `sync-review.spec.ts` › `multiple instances show a picker that gates Confirm until one is chosen` |
| AC-6 | The multi-instance picker offers "Create new instance"; creating one through `InstanceQuickCreate` selects the new instance on the card and resolves it. | e2e | `sync-review.spec.ts` › `create new instance from the multi-instance picker` |
| AC-7 | Selecting, switching or creating an instance — for a `seed`-source and a `nursery`-source instance alike — leaves the card's effective event type unchanged, with no suggestion and no warning shown; completing Done writes a `CropEvent` whose `type` equals the extracted type (or, if the user changed it in Edit, the overridden value). | e2e | `sync-review.spec.ts` › `instance selection never changes or warns about the event type` |
| AC-17 | Opening a review whose card's resolved crop type has **zero** instances for the entry year shows the single "Create instance" quick-create gate — not the multi-instance picker — and Confirm stays blocked until an instance is created; creating one through `InstanceQuickCreate` resolves the card and enables Confirm. This asserts that `SyncReview.tsx` routes the zero-match result from the extracted `resolveInstances` to the existing single quick-create gate, not the multi-instance picker. | e2e | `sync-review.spec.ts` › `zero instances show the single quick-create gate, not the picker` |
| AC-19 | Opening a review whose card matches a crop type with exactly one instance for the entry year displays that resolved instance's variety and year on the card (issue #166 display half), so the gardener can see which instance will receive the event; no picker affordance is shown for this single-instance case. The seeded instance has a non-blank variety — the supported stored state after PR #179 (see §2) — so the display always shows `variety · year`; the plan adds no year-only fallback. | e2e | `sync-review.spec.ts` › `single resolved instance shows its variety and year on the card` |
| AC-20 | After selecting an instance in the multi-instance picker, closing and reopening the app (page reload) keeps that same instance resolved on the card and Confirm still enabled — the selection persists to `pendingExtractions` via `savePendingExtraction` and survives the reload. | e2e | `sync-review.spec.ts` › `multi-instance picker selection persists across a reload` |
| AC-21 | Dismissing the multi-instance picker without selecting or creating an instance leaves the card unresolved (`resolvedInstanceId` stays `null`) and Confirm blocked, with the picker still shown as the gate. | e2e | `sync-review.spec.ts` › `dismissing the multi-instance picker without selecting leaves the card unresolved and Confirm blocked` |
| AC-22 | After creating a new instance from the multi-instance picker through `InstanceQuickCreate`, closing and reopening the app (page reload) keeps that created instance resolved on the card and Confirm still enabled — the create path persists the resolution to `pendingExtractions` via `savePendingExtraction`, mirroring AC-20 for the select path, so a create callback that resolves the card without persisting would fail this. | e2e | `sync-review.spec.ts` › `instance created from the multi-instance picker persists across a reload` |
| AC-23 | In the multi-instance picker, selecting instance A and then selecting a different instance B leaves B as the card's `resolvedInstanceId` (not A); after a page reload the card is still resolved to B and Confirm stays enabled — the switch replaces and persists the resolution via `savePendingExtraction`, so a picker that ignored the second selection or failed to persist it would fail this. | e2e | `sync-review.spec.ts` › `switching from one instance to another leaves the later one resolved across a reload` |

### Unit 2 — "Add planting date" CTA and nullable `entryId`

| ID    | Observable behaviour | Level | Test file and name |
| ----- | -------------------- | ----- | ------------------ |
| AC-8  | A `CropEvent` created with `entryId: null` is written to `cropEvents` and read back with `entryId === null`. | unit | `db.test.ts` › `createCropEvent stores a null entryId` |
| AC-9  | `CropEvent.entryId` is typed `string \| null`, and `createCropEvent`'s input accepts `entryId: string \| null`; the existing `createCropEvent stores entryId and photo references` test reflects the nullable field. | unit | `db.test.ts` › `createCropEvent stores entryId and photo references` |
| AC-10 | For an instance that has events but no `sown`, `transplanted`, or `nursery_pickup` event, the season summary shows an interactive "Add planting date" control in place of the omitted first stat box. | e2e | `crop-timeline.spec.ts` › `shows Add planting date when no planting event exists` |
| AC-11 | With a visible summary and no planting event, open Add planting date for each source. Seed offers exactly Sown (`sown`, selected by default) and Transplanted (`transplanted`), with no Nursery pickup. Nursery offers exactly Nursery pickup (`nursery_pickup`, selected by default) and Transplanted, with no Sown. Verify Transplanted can be selected for both. | e2e | `crop-timeline.spec.ts` › `Add planting date offers exactly two types with the source default` |
| AC-12 | Activating "Add planting date", choosing a date and a planting type, and confirming writes exactly one `CropEvent` to `cropEvents` with `entryId: null`, the chosen date and type, the instance's id as `cropInstanceId`, empty `notes`, `linkedProblemId: null`, and empty `photos` (the full stored record §2 specifies); the new event then appears in the timeline event list and renders without error, and the CTA is replaced by the origin stat box. | e2e | `crop-timeline.spec.ts` › `Add planting date writes a planting event with a null entryId` |
| AC-13 | In Add planting date, changing month or year keeps the picker open for day selection; Confirm applies the complete valid date; Dismiss discards the pending changes and writes no `CropEvent`. Covered for a short month (February) and a leap-year date. | e2e | `crop-timeline.spec.ts` › `Add planting date keeps the picker open across month and year changes` |
| AC-24 | In Add planting date, selecting a day that does not exist in the destination month and then changing to that month or year adjusts the provisional day to the last valid day of that month, without clearing the day, blocking Confirm, or closing the picker: day 31 → February becomes the 28th in a non-leap year and the 29th in a leap year; day 29 in February of a non-leap year becomes the 28th; day 31 → April becomes the 30th. Confirming then writes a `CropEvent` with that adjusted (valid) date. | e2e | `crop-timeline.spec.ts` › `Add planting date clamps an invalid day to the last valid day of the destination month` |
| AC-14 | For an instance that already has a planting event (`sown`, `transplanted`, or `nursery_pickup`), no "Add planting date" control is shown. | e2e | `crop-timeline.spec.ts` › `no Add planting date when a planting event exists` |
| AC-15 | On the installed home-screen app, the event card for a manually-created planting event (`entryId: null`) renders a graceful fallback: it displays the type badge, date and notes normally with no broken or empty source-entry affordance. | manual | On-device (installed home-screen app): verify the `entryId: null` planting event card renders cleanly. |
| AC-16 | On iPhone in the installed PWA and separately in Safari (#171): in Add planting date, change the month, then the day, without the picker reopening; Confirm applies the date and Cancel discards it; the picker takes no autofocus and the keyboard/viewport behaviour (`interactiveWidget: resizes-visual`) is unchanged. | manual | On-device (installed PWA and Safari): verify month→day in one interaction, confirm/cancel, no autofocus, viewport preserved. |
| AC-18 | `getCropEventsByEntryId(entryId)` returns only the `cropEvents` whose `entryId` equals the queried id and never returns a manually-created `CropEvent` whose `entryId` is `null`, when the store holds both entry-linked and null-`entryId` events. | unit | `db.test.ts` › `getCropEventsByEntryId excludes events with a null entryId` |
| AC-25 | With "Add planting date" open, every date picker and planting-type selector form control renders at a computed `font-size` of at least 16px (invariant 22), asserted following the #181 `e2e/input-font-size.spec.ts` computed-font-size pattern. | e2e | `crop-timeline.spec.ts` › `Add planting date controls render at >= 16px font-size` |
| AC-26 | For an instance with **no events at all**, the Crop Timeline shows the 9a-b empty-state message ("No events yet…") and **no** "Add planting date" CTA appears anywhere on the page — the CTA renders only inside the season summary, which is suppressed in the empty state (delegated empty-timeline decision, §11). This asserts CTA absence anywhere on the page, not only inside the season summary, so a CTA rendered at the component's top level would fail. | e2e | `crop-timeline.spec.ts` › `no Add planting date CTA on an empty timeline` |

## 5. Invariant check (ARCHITECTURE §9)

| Invariant | Touched | How it is held | Test or check |
| --------- | ------- | -------------- | ------------- |
| 1. Dependencies run one way: `app/` → `components/` → `lib/`. `lib/` never imports from `components/` or `app/`, and `components/` never imports from `app/`. | yes | `lib/resolveInstances.ts` imports only `lib/db.ts` types and `effectiveEvent` from `lib/review/cardState.ts`; `components/DatePicker.tsx` imports only `lib/`/`components/`; `SyncReview.tsx` and `CropTimeline.tsx` (app) import from `lib/` and `components/`. | Lint + typecheck; code review. |
| 2. Only `lib/db.ts` touches IndexedDB. | yes | The picker reads instances via `getCropInstancesByType`, persists via `savePendingExtraction`/`createCropInstance`; the CTA writes via `createCropEvent`. No direct IDB access elsewhere. | Code review; unit tests pass plain values. |
| 5. All writes go to IndexedDB first. Save paths make no network calls. | yes | Unit 2's "Add planting date" confirm is a new user-initiated write path; it writes only through `createCropEvent` (a `lib/db.ts` function) and makes no network call. The review path persists only through the existing `savePendingExtraction`/`commitReview` DB functions. No network call is added on any save path in this phase. | AC-12 (the confirm write goes to `cropEvents` with no network call); AC-13 (Dismiss writes nothing); code review of the CTA confirm handler and the picker-selection persist path. |
| 6. No migration code. The `upgradeneeded` handler creates all stores from scratch, with no version checks. A startup `isSchemaValid` check detects when the local DB is missing a store or index; it is not a migration (D-101). If it fails, the app blocks on a wipe prompt before any data is read. | yes | Unit 2 widens `CropEvent.entryId` to `string \| null` but adds and removes no store and no index, so the `upgradeneeded` handler and `isSchemaValid` are unchanged and no version check or migration path is introduced. Every existing record keeps a valid string `entryId`, so `isSchemaValid` still passes and no wipe prompt is triggered (see §6 and §11). | Code review that `lib/db.ts` adds no store, index, or version logic; unit tests in `db.test.ts` read existing and new records back without a wipe. |
| 11. Every create, update, and delete function in `lib/db.ts` returns the affected record (D-036). | yes | `createCropEvent` already returns the created record; the field widening does not change its return. | AC-8 asserts the returned/stored record. |
| 14. Nothing reaches `cropEvents`, `generalNotes`, or `CropType.lessons` until the user confirms that card. | yes | The review path still commits only through `commitReview` on Done. The CTA is a separate, deliberate manual-create action, not an extraction card; it writes to `cropEvents` only after the user's explicit date-picker Confirm, so no unconfirmed extraction content is written. The invariant's intent (nothing committed without explicit user confirmation) holds. | AC-12 (write happens only after the user confirms the date); AC-13 (Dismiss writes nothing); code review of the write trigger. |
| 15. The model never sees database IDs. `matchedRosterName` is a name and `linkedProblemRef` is an ephemeral label; app code resolves both after parsing. | yes | The instance `source` is displayed in the picker as context only and is held in component state; no `source` value and no instance id is sent to the AI. No request-building code is touched. | Code review; no new network path; no extraction-spec change (§6). |
| 21. Every modal dialog and sheet uses the shared `<Modal>` in `components/Modal.tsx`. It locks background scrolling while open and restores the original page position on close. SchemaGuard replaces the page and is exempt (D-123). | yes | The multi-instance picker and the custom date picker, if implemented as a dialog or sheet, use `<Modal>`; `InstanceQuickCreate` (reused) already uses `<Modal>`. An inline non-overlay control is not a modal and is exempt. | Code review of both new controls. |
| 22. All `<input>`, `<select>`, and `<textarea>` elements must render at ≥ 16 px (1 rem). Never apply `text-sm`, `text-xs`, or any arbitrary size below `1rem` directly to these elements — iOS Safari auto-zooms the viewport on focus and does not restore it on blur. Use `text-base` or larger. `app/globals.css` sets a `@layer base` fallback for elements without an explicit size class, but explicit Tailwind utilities override it, so the rule must be followed in source. | yes | Unit 2's `components/DatePicker.tsx` and the "Add planting date" planting-type selector render form controls at `text-base`/≥1rem, applying no `text-sm`/`text-xs`/sub-`1rem` class to any `<input>`/`<select>`/`<textarea>` and relying on the `app/globals.css` `@layer base` fallback only where no explicit size class is set. No file scope change: the controls live in `components/DatePicker.tsx` and `app/crline/CropTimeline.tsx` (or the optional `app/crline/AddPlantingDate.tsx`) already listed in §3. | Code review of the date picker and planting-type selector controls, plus a computed font-size check following the #181 `e2e/input-font-size.spec.ts` pattern — asserting computed `font-size` ≥ 16px on the date picker and planting-type selector controls — added to the existing Unit 2 `e2e/crop-timeline.spec.ts` suite (no new file), covered by AC-25. AC-16 exercises the viewport behaviour on-device. |

Adds a field derived from another field: no. `CropEvent.entryId` is set directly (to a real entry
id on commit, or `null` on manual create); it is not derived from another field, so the
denormalized two-test rule does not apply. The §3 denormalized-fields table row for
`CropEvent.entryId` is updated for the nullability note only.

No invariant in §9 is changed by this phase.

## 6. Dependencies and stop-and-ask triggers

- New packages: none. The date picker is built in-house (no third-party date-picker dependency).
- `lib/db.ts` schema or store changes: **`CropEvent.entryId: string | null`** [STOP-ASK —
  pre-approved in the build plan 9a-c entry]. This widens the allowed values of one existing
  field. It adds and removes **no** store and **no** index. The `by-entryId` index keyPath is
  unchanged; IndexedDB simply omits records whose `entryId` is `null` from that index (correct —
  manual planting events have no entry to list by). Every existing stored `CropEvent` keeps a
  string `entryId` and stays valid, and `isSchemaValid` checks only stores and indexes (D-101), so
  no schema-version bump, no re-index, and **no database wipe** is required. This matches the 9a-a
  precedent (the `sown`/`transplanted` string-union widening needed no wipe) and the build plan's
  9a-c "Done when" list, which does not call for a wipe. The §4 manual-wipe AC that template §6
  **mandatorily** requires for a change to what a stored field can hold is proposed for omission on
  this reasoning. Because that omission departs from a mandatory template rule, it is marked
  `[requires approval]` in §11 and the approver must explicitly accept the no-wipe judgment or
  require the manual DB-wipe AC be added here; the plan is not ready for implementation until that
  is resolved.
- Service worker, manifest, or base path changes: none. `/crline` and the review route already
  exist in the static export.
- AI provider behaviour or extraction spec changes: none. The instance source is client-side only;
  no `source` reaches the AI, and no suggestion logic touches the request builder.
- Build plan edits: **Unit 1** [STOP-ASK — human-approved apoorva89, 2026-12-28]. Edit the
  9a-c "Done when" first item (`docs/BUILD_PLAN.md` line 843) from "One instance for the entry year:
  auto-selected, no picker shown (no change from today)" to "One instance for the entry year:
  auto-selected, no picker shown, but the card displays the resolved instance (variety · year) so
  the user can see which instance will receive the event." This records the #166 display half added
  to Unit 1; auto-selection and the absence of a picker are unchanged, only the display is added.
  The edit is listed in §3 (Unit 1 `docs/`) and the decision is in §11.
- Build plan edits: **Unit 2** [STOP-ASK — human-approved apoorva89, 2026-12-29]. The human
  updates only the 9a-c manual CTA scope and matching "Done when" item in `docs/BUILD_PLAN.md`
  to match §2 and AC-11. Unit 1 review still preserves all three types for either source.

## 7. Decisions needed before approval

None. The two prior decision points (source-based event-type suggestion; the planting type the CTA
writes) are resolved in §11, and the #171 PR-split decision delegated to the plan-writer is
recorded there.

## 8. Open questions

None.

## 9. Progress

- 2026-12-29 — PR #180 non-blocking review. Both stale-ID cases read the instance index
  once instead of zero times in Chromium (e3563c3). Shared the effective event type check
  between loading and rendering (de3af84). Added picker write failure and retry coverage
  (de53c59). All 36 sync-review checks passed across Chromium and WebKit, along with
  lint, typecheck and 220 unit tests.

- 2026-12-28 21:10 PST — Verified the baseline from test commit 9767518. AC-2 failed
  because the resolver picked a match. Chromium failed 13 review cases, including enabled
  Confirm on ambiguous cards and missing single-instance text. AC-1, AC-3, AC-4 and AC-17 passed.
- 2026-12-28 21:12 PST — Extracted the resolver, added the picker and single-match display,
  and updated the architecture and approved build-plan item. All 32 focused browser checks
  and 220 unit tests passed. Lint, typecheck, static export and service worker build passed.
- 2026-12-28 21:14 PST — Committed Unit 1 as c77f345. Playwright passed 412 tests
  against the development server and all six production-only tests separately against the
  static export. All Unit 1 ACs passed locally. CI and installed-device checks remain pending.

- 2026-12-29 — Reviewer A round 1 (SHA 0be7957): APPROVED. Two non-blocking findings:
  (NB1) the picker-select write-failure `catch` branch had no test; (NB2) `general`/`lesson`
  cards with a stale non-null `resolvedInstanceId` could trigger an extra instance fetch —
  harmless, but noted.

- 2026-12-29 — Reviewer B round 1 (SHA 0be7957): APPROVED. No findings.

- 2026-12-29 — Manual on-device checks (SHA 0be7957): all five Unit 1 checks completed on
  the installed iPhone PWA and in Safari. No device issues reported.

- 2026-12-29 — Fix round: (1) NB1 addressed — picker write-failure test added covering the
  error message, blocked Confirm, unchanged persisted selection, and successful retry
  (de53c59). (2) NB2 addressed — clean-database Chromium repro tests written for both
  stale-ID cases (e3563c3), failing with Expected: 0 / Received: 1 before the fix; instance
  loading and rendering routed through `instanceCrop`, which excludes general/lesson card
  types regardless of `resolvedInstanceId` state; the old loader included already resolved
  (stale `resolvedInstanceId`) general/lesson records (de3af84). Progress recorded in 13221a6. All 220
  unit tests and 36 sync-review tests passed; full E2E suite and production build not rerun
  (noted in fix report).

- 2026-12-29 — Reviewer A round 2 (SHA 13221a6): triggered by HEAD change (new commits
  de53c59/e3563c3/de3af84), not deferred tests. APPROVED. One non-blocking note: (NB1-R2)
  create-path save failure after `InstanceQuickCreate` creates an instance is a pre-existing
  concern; answered by the existing child handler and zero-match path browser test, not a
  verified defect.

- 2026-12-29 — Reviewer B round 2 (SHA 13221a6): APPROVED. One non-blocking finding:
  (NB1-B2) `onCreated` callback `selectInstance` failure handling — concern answered by
  existing child handler in `InstanceQuickCreate.tsx:39–55`; not a verified defect.

- 2026-12-29 — Codex verification (SHA 13221a6, before re-review): production build and all
  426 browser tests passed locally against the static export; results reported via PR comment
  https://github.com/apoorva89/garden-journal/pull/180#issuecomment-8198801518. CI passed both
  jobs on 13221a6. `InstanceQuickCreate.tsx:39–55` awaits `onCreated`, catches failure, and
  retains the created instance for Retry; existing `e2e/sync.spec.ts:1406` covers the error,
  retry, original ID, and unchanged instance list.

- 2026-12-29 — Human (SHA 13221a6): manual checks completed; chose to address optional
  findings. APPROVED.

- 2026-12-29 16:31 PST — Verified Unit 2 test HEAD f85d356 and recorded the approved
  baseline exception. Paused before implementation for the D-130 conflict in §10.

- 2026-12-29 16:45 PST — Resumed from 86b92d4 and 538258b. Both revised AC-11
  cases failed in Chromium at the missing button. TypeScript rejected null in db.test.ts.
  Implemented the manual write, summary action and provisional picker. All 222 unit tests passed.

- 2026-12-29 16:48 PST — Committed Unit 2 as ea4db6a. Lint, typecheck, 222 unit tests,
  static export and service worker build passed. All 456 production Playwright cases
  passed across Chromium and WebKit. AC-15 and AC-16 await device checks. CI and review pending.

- 2026-12-29 — Unit 2 non-blocking review follow-up added write and refresh failure
  coverage, documented the two-option fallback and scoped small text to date captions.
  Lint, typecheck and 32 planting-date cases passed across Chromium and WebKit.

- 2026-12-29 — Unit 2 Reviewer A round 1 (SHA 026e3e9): APPROVED. Two non-blocking findings:
  (NB1) write-failure `catch` path (`CropTimeline.tsx:134-138`) and post-write refresh-failure
  `catch` (`:147-148`) had no automated test; (NB2) planting-type `onChange` collapses any
  non-`transplanted` value to `defaultType`, silently depending on exactly two options in the select.

- 2026-12-29 — Unit 2 Reviewer B round 1 (SHA 026e3e9): APPROVED. Also flagged the two-option fallback described by Reviewer A and raised one additional finding:
  (NB1-B) `DatePicker.tsx:38` outer div carries `text-sm text-muted` inherited by the enclosed
  `<select>` elements; `field`'s `text-base` overrides it and AC-25 covers it, but removing
  `text-base` from `field` while leaving `text-sm` on the parent would silently break invariant 22.

- 2026-12-29 — Unit 2 manual on-device checks (SHA 026e3e9): all listed checks completed on the
  installed iPhone PWA and in Safari. CTA visibility, modal choices, DatePicker interactions,
  confirm/cancel, and layout/viewport all passed. AC-15 and AC-16 verified on-device.

- 2026-12-29 — Unit 2 Reviewer A round 2 (SHA 988431b): APPROVED. One non-blocking note:
  (NB1-R2) AC-15 and AC-16 are marked `[x]` complete in the PR body rather than listed as pending;
  human marking them done is within their prerogative — no action needed.

- 2026-12-29 — Unit 2 Reviewer B round 2 (SHA 988431b): APPROVED. Two non-blocking findings:
  (NB1-B2) `daysInMonth` uses 1-based months but no comment explains the convention; (NB2-B2)
  Modal `onCancel` and `×` button `disabled={saving}` are redundant but consistent — no action needed.

- 2026-12-29 — Unit 2 human (SHA 988431b): step 6.5 follow-up confirmed AC-15 event cards and
  AC-16 picker and viewport on the installed iPhone PWA and in Safari. APPROVED.

## 10. Surprises & discoveries

- 2026-12-29 (Unit 2 review against current code, e5670d7) — Three deltas landed after this plan
  was approved (2026-12-28) and after Unit 1 merged (PR #180):
  - **New invariant 22 (iOS viewport), added by PR #181 (323c210):** every `<input>`, `<select>`,
    and `<textarea>` must render at ≥ 16 px (1 rem); `text-sm`, `text-xs`, or any size below
    `1rem` is forbidden on these elements because iOS Safari auto-zooms on focus. Unit 2's
    `components/DatePicker.tsx` and the "Add planting date" planting-type selector render form
    controls, so the phase now touches this invariant, which did not exist at approval. The
    contract change adding invariant 22 to §1 and §5 was approved by the human (apoorva89,
    2026-12-29) and is now applied — §1 and §5 list invariants 1, 2, 5, 6, 11, 14, 15, 21, 22; the
    approval is recorded in §11. #181 also added `text-base` to the
    existing CropTimeline filter `<select>` and a `@layer base input/select/textarea { font-size:
    1rem }` fallback in `app/globals.css` — the fallback helps but explicit utilities override it,
    so the ≥1rem rule must still be followed in Unit 2's source.
  - **`lib/resolveInstances.ts` now exists** (created by Unit 1), as §3 Unit 1 anticipated. No
    effect on Unit 2; the units remain independently buildable per §3.
  - **Line-number drift (informational; §3/§4 reference these by test name):** in
    `lib/__tests__/db.test.ts`, `createCropEvent stores entryId and photo references` (named in §3
    and AC-9) is now at line 745 (plan text says 713), and the existing `getCropEventsByEntryId
    returns events for the entry and excludes others` is at line 757. In `e2e/crop-timeline.spec.ts`
    the test `no Add planting date CTA when no planting event` that §3 says to reverse is at line
    179. `CropEvent.entryId` is at `lib/db.ts:77`; `createCropEvent` at `lib/db.ts:470` and still
    takes `Omit<CropEvent, 'id' | 'year' | 'resolved'>`, so it accepts `null` once the field widens
    exactly as §2 states. Season-summary logic (`lib/timeline/seasonSummary.ts`) is unchanged, so
    the §2/§3 "CTA in place of the omitted first stat box" placement still holds.

- 2026-12-29 16:31 PST — Open blocker. §2 and AC-12 require an origin box after
  confirmation. D-130 and `seasonSummary` omit pickup for seed and sowing for nursery.
  Both choices are required by AC-11 and both suppress the CTA under AC-14. Request
  clarification that the event card always appears and the box follows D-130, or explicit
  approval to revise D-130 and the plan for these two combinations.

- 2026-12-29 — **Resolved the 16:31 PST blocker.** apoorva89 approved option B (§11).
  Restricting manual choices to the two types in each D-130 layout guarantees that every
  permitted save replaces the CTA with an origin box (AC-12). AC-14 still covers all three
  existing planting types regardless of source.

## 11. Decision log

- 2026-12-28 (schema widening, no wipe): `CropEvent.entryId` widens to `string | null` to support
  manually-created planting events. No store or index is added or removed; the `by-entryId` index
  omits null-keyed records automatically; every existing record keeps a valid string `entryId`;
  `isSchemaValid` checks only stores and indexes (D-101). Therefore no schema-version bump and no
  database wipe are required, and the §6 manual-wipe AC that a nullability change normally triggers
  is omitted. Reason: the change invalidates no stored data and needs no migration (D-034/D-081
  intent satisfied), consistent with the 9a-a event-type widening and the build plan's 9a-c "Done
  when" list, which does not require a wipe. Alternatives: add a manual DB-wipe AC anyway —
  rejected as contradicting the no-migration reality and the build plan; defer the field change —
  rejected, the CTA depends on it. The *field widening itself* is pre-approved in the build plan
  9a-c entry; what requires explicit approval here is the **omission of the manual DB-wipe AC** that
  template §6 makes mandatory for any change to what a stored field can hold. Approver decision:
  on 2026-12-28 the approver (apoorva89) accepted the no-wipe judgment and did not require a manual
  DB-wipe AC be added to §4 (workflow session: "Agree" to the manual DB-wipe waiver).
  [requires approval: approved by apoorva89, 2026-12-28]

- 2026-12-28 (`resolveInstances` extracted to `lib/`): the pure helper is consumed by
  `SyncReview.tsx` now and is a candidate for reuse in 9a-1 (saved-Treatment link editing reuses
  the review pickers). Its contract is recorded in D-131 (finalised below) rather than in §11
  alone, per the plan-writer cross-phase-interface rule. `resolveInstances` returns the extraction
  with `resolvedInstanceId` set only when exactly one instance matches a card's crop type and year;
  its inputs contain everything it needs. Reason: downstream consumption makes this a durable
  interface decision. Alternatives: keep it private in `SyncReview.tsx` — rejected, the build plan
  requires the extraction to make the multi-instance path unit-testable.

- 2026-12-28 (D-1 resolved — source is context only): the former open decision on how a
  source-based event-type suggestion is applied to the card is resolved by **removing all
  source-based suggestions, warnings and automatic edits from the review**. The picker shows each
  instance's variety, year and source only as selection context; resolving, selecting, switching or
  creating an instance never changes the card's event type and shows no mismatch warning. The
  extracted type — or an explicit Edit override — is what commits. Reason (human-directed): keeps
  the review's behaviour predictable, avoids the `confirmed_after_edit` outcome side effect that a
  silent `edits.eventType` write would cause, and matches the build plan's explicit "never suggest
  or override a type or warn about mismatches based on source." Alternatives considered and
  rejected: (a) write the suggested type into `edits.eventType` silently; (b) prefill only the Edit
  type field; (c) a one-tap accept/dismiss prompt on the card — all rejected because any suggestion
  reintroduces the behaviour the human removed. This drops the former `suggestPlantingType` helper,
  its unit AC, and the source-suggestion e2e flow from the plan.

- 2026-12-28 (D-2 resolved — option b): the "Add planting date" CTA offers a planting-type selector
  among all three applicable types (`sown`, `transplanted`, `nursery_pickup`), defaulted from the
  instance `source` (`seed` → `sown`, `nursery` → `nursery_pickup`). Reason: the build plan names
  all three types and says to offer them for either source with a source default; only a selector
  reaches `transplanted`. Alternatives: derive the type solely from source with no user choice —
  rejected, `transplanted` would be unreachable and it contradicts the build plan.

- 2026-12-28 (#171 PR-split — delegated to the plan-writer): decision is **(a) keep #171 as a
  separate follow-up (existing issue [#171])**, while building the reusable date-picker component in
  this phase and wiring it only to the new Add planting date CTA. Options compared: (a) separate
  follow-up; (b) a separate PR within this phase that also retrofits New Entry and Entry Detail;
  (c) fold the New Entry / Entry Detail retrofit into the planting-date PR. The new CTA must not
  regress regardless, so the custom picker is in scope here either way; that satisfies the #171
  mechanism on the new surface. Retrofitting the *existing* New Entry pill and Entry Detail date
  edit — which is what #171 fundamentally reports — (i) reverses D-044 (the New Entry pill opens the
  native date picker) and so needs human approval, and (ii) reaches into the Entry Detail date edit
  owned by phase 12a. Bundling that into 9a-c (options b or c) would exceed issue #159's two gaps
  and couple a settled-decision reversal and another phase's surface to this review. Option (a)
  lets the reusable component land now and the broader retrofit be reviewed on its own once D-044 is
  ruled on. Justification stands in the response as well.

- 2026-12-28 (D-044 flag): this phase does **not** change D-044. It adds a new CTA with the custom
  picker and does not touch the New Entry date pill that D-044 governs, so no reversal occurs here
  and no `[requires approval]` entry blocks this plan. Flag for the record: the #171 follow-up that
  retrofits the custom picker onto the New Entry pill (and the Entry Detail date edit) **would**
  reverse D-044 ("Tapping it opens the native date picker") and requires explicit human approval
  before it is implemented. No approval is assumed here; the follow-up is out of scope (§2).

- 2026-12-28 (#166 display half folded into Unit 1 — human-directed): issue #166 has two halves.
  The change-it half (two or more instances, user has no way to pick) is already Unit 1's
  multi-instance picker. The display half (when a single instance is auto-resolved the card shows
  nothing about which instance will receive the event) is added to Unit 1 here: in the
  single-instance case the card displays the resolved instance's variety and year, with no picker
  affordance (nothing to change to). Reason (human-directed): the single-instance display is
  sufficient on its own, and Unit 1 already loads all instances per crop type into component state
  to drive the picker, so the display reuses that state with no extra fetch and no new file. Scope
  impact: §1 and §2 Unit 1 gain the display behaviour, §3 notes it on `SyncReview.tsx`, and §4 adds
  AC-19 (e2e). AC-4's parenthetical is narrowed to "the resolve/no-picker behaviour is unchanged
  from today" because the display itself is new. D-131 is extended to record it. Build-plan note:
  the 9a-c "Done when" list's first item reads "One instance for the entry year: auto-selected, no
  picker shown (no change from today)". This display change supersedes that wording **for display
  only** — auto-selection and the absence of a picker are unchanged; only the card now shows the
  resolved instance's variety and year. The human directed this for #166 and approved it on
  2026-12-28 (apoorva89), so "no change from today" is superseded for display only. Otherwise it
  adds no file, store, index or dependency and stays on the #159 review surface.
  [requires approval: approved by apoorva89, 2026-12-28] Alternatives: keep the display as a
  separate follow-up (PR #176) — rejected, PR #176 was closed to avoid overlap with 9a-c and the
  state it needs already lands in Unit 1; add a picker affordance in the single-instance case too —
  rejected, there is only one instance so there is nothing to change to.

- 2026-12-28 (PR-split re-evaluation after the #166 display addition — human-requested): the phase
  stays **two PR units**. The #166 display half adds no new file and no new data fetch — it renders
  variety and year from the instances-per-crop-type state Unit 1 already loads, in the same
  `SyncReview.tsx` and the same `e2e/sync-review.spec.ts` as the picker, and is tightly coupled to
  the same instance-resolution change — so it belongs in Unit 1 and does not warrant a third PR.
  Unit 2 (nullable `entryId`, the CTA, and the date picker) remains independent and coherent: the
  CTA depends on both the field widening and the picker, so splitting them would create
  cross-PR dependencies with no review benefit. Reason: each unit is still a single coherent,
  independently reviewable change. Alternatives: split the #166 display into its own PR — rejected,
  it is coupled to Unit 1's state and files; split the date picker from the CTA — rejected, the CTA
  cannot be reviewed meaningfully without it.

- 2026-12-28 (#166 closure handoff — human-directed): both halves of issue #166 land in Unit 1 —
  the single-instance display (AC-19) and the multi-instance selection (AC-5/AC-6). PR #176, which
  implemented the display half alone, was closed to avoid overlap with 9a-c. When Unit 1's
  single-instance display and multi-instance selection are both covered and passing, the completing
  Unit 1 PR body must include **"Closes #166"**. Before merge, verify GitHub shows #166 linked for
  closure by that PR; after merge, check #166's state has moved to closed. Issue #171 stays open as
  the separate journal follow-up (the New Entry pill / Entry Detail date-edit retrofit that reverses
  D-044, §2 out of scope) and is **not** closed by this phase.

- 2026-12-28 (plan review responses): two review findings addressed. (1) Invariant 6 ("No
  migration code") was added to the §5 table (and to §1's invariant list) because Unit 2 changes
  what `CropEvent.entryId` can hold, which touches the no-migration invariant; the row records that
  no store, index, or version logic changes and `isSchemaValid` still passes, so the invariant is
  held, not violated. (2) AC-20 was added to Unit 1 to cover persistence of the multi-instance
  picker selection across app close and reopen — §2 already states the selection "persists," and the
  8e-2 precedent has its own close-and-reopen AC for the same surface; the selection persists via
  `savePendingExtraction` to `pendingExtractions`. Neither addition departs from §1–8 scope (no new
  file, store, index, or dependency); both close gaps in the invariant and AC coverage of work
  already in scope.

- 2026-12-28 (plan review responses, round 2): three further findings addressed. (2) Invariant 5
  ("All writes go to IndexedDB first. Save paths make no network calls.") was added to the §5 table
  and to §1's invariant list, because Unit 2's "Add planting date" confirm is a new user-initiated
  write path; the row records that the write goes only through `createCropEvent` with no network
  call, so the invariant is held. (3) AC-21 was added to Unit 1 to cover dismissing the
  multi-instance picker without selecting or creating an instance — the card stays unresolved
  (`resolvedInstanceId` null) and Confirm stays blocked; §2's picker bullet already requires Confirm
  to stay blocked while unresolved, and the §3 e2e list now names the dismiss flow. (4) On the
  null/empty matched-variety boundary flagged for AC-19: since PR #179 (commit c78672e, issue #178)
  `CropInstance.variety` is a required non-blank string — `createCropInstance` trims it and rejects
  a blank value, and both instance-creation flows (`NewCropForm`, `InstanceQuickCreate`) require a
  non-blank variety before submitting — so a matched instance always has a variety to display and
  the null/empty case cannot arise for records created going forward. A blank variety could exist
  only in pre-#179 development data, which is not a supported stored state and is distinguished from
  real user records; no year-only fallback was approved, so AC-19 asserts `variety · year` with a
  guaranteed non-blank variety and the plan adds no year-only fallback AC. The #178/#179
  mandatory-variety change stays outside 9a-c. None of these three additions departs from §1–8 scope
  (no new file, store, index, or dependency).

- 2026-12-28 (plan review responses, round 3): one finding addressed. AC completeness — AC-6 (the
  create-from-picker path) had no persistence-across-reload check analogous to AC-20 (the
  select-path persistence), and §2 described the create path only as resolving the card ("resolves
  it") while describing the select path as persisting it. An implementer wiring
  `savePendingExtraction` only in the select branch and not in the `InstanceQuickCreate` `onCreated`
  callback would leave AC-6 green yet the created resolution lost on reload. Fixed by: (a) tightening
  §2's picker bullet to state that creating an instance through `InstanceQuickCreate` sets and
  persists `resolvedInstanceId` via `savePendingExtraction` identically to selecting one; (b) adding
  a reload step to the create-from-picker e2e flow named in §3; and (c) adding AC-22, a parallel of
  AC-20 asserting the created instance's resolution persists across a reload and keeps Confirm
  enabled. This covers work already in §2 Unit 1 scope (the picker's "Create new instance" action)
  and adds no new file, store, index, or dependency, so it does not depart from §1–8.

- 2026-12-28 (plan review responses, round 4): three findings addressed, all human-approved
  (apoorva89, 2026-12-28, latest review 042657-wGnmyP — "Yes" to the build-plan update, the date
  adjustment, and addressing all three findings).
  - **Finding 1 — build plan edit for #166.** §11 already records the human approval of the #166
    display half, but §6 said "Build plan edits: none" and `docs/BUILD_PLAN.md` was not in §3, so
    the implementer was not directed to update the build plan. Fixed: `docs/BUILD_PLAN.md` is now
    listed in §3 (Unit 1 `docs/`) and §6 now describes the one edit — the 9a-c "Done when" first
    item (line 843) changes from "One instance for the entry year: auto-selected, no picker shown
    (no change from today)" to "…no picker shown, but the card displays the resolved instance
    (variety · year) so the user can see which instance will receive the event." Auto-selection and
    the absence of a picker are unchanged; only the display is added. Because this adds a file to §3
    and changes §6 from "none" to a build-plan edit, it departs from the previously-approved §1–8
    and is marked [requires approval] below. Reason: AGENTS.md requires scope changes that go
    through the human to be reflected in the build plan; the #166 display was approved but the build
    plan edit was not yet directed. Alternatives: leave the build plan wording and rely on the §11
    note alone — rejected, it leaves line 843 contradicting the shipped behaviour.
    [requires approval: approved by apoorva89, 2026-12-28]
  - **Finding 2 — date picker invalid-day handling.** AC-13 tested a short month and a leap-year
    date but did not specify or test what the picker does to the day when a month/year change makes
    the current day invalid (the core edge case the build plan's "Confirm applies the complete valid
    date" and "Cover shorter months and leap years" imply). Human decision: when a month or year
    change makes the selected day invalid, the picker **automatically adjusts the provisional day to
    the last valid day of the destination month** (February 28 or 29 as appropriate, 30 for
    April/June/September/November) rather than clearing it, blocking Confirm, or closing, and stays
    open until the user explicitly confirms or dismisses. Recorded in §2's date-picker bullet and in
    D-133; AC-24 added to Unit 2 to test the clamp (day 31 → February 28/29 by leap year, day 29
    non-leap-February → 28, day 31 → April 30, then Confirm writes the adjusted valid date), and the
    §3 crop-timeline e2e list names the case. This specifies behaviour within the date-picker scope
    already approved (§2, §6); the clamp rule itself is the human-directed decision. Alternatives:
    clear the day and block Confirm, or disable invalid days — rejected, the human chose automatic
    last-valid-day adjustment.
  - **Finding 3 — switching path AC.** §2 named "switching" as a distinct instance action but no AC
    verified that after selecting instance A then instance B, B (not A) is the resolved one and
    persists. Fixed: §2's picker bullet now states the picker stays accessible after a first
    selection and that selecting a different instance replaces and persists `resolvedInstanceId`
    (last-selected wins); AC-23 added to Unit 1 asserting A→B leaves B resolved and persisted across
    a reload; the §3 sync-review e2e list names the switch flow. This covers the switching behaviour
    already in §2 Unit 1 scope and adds no new file, store, index, or dependency.

- **D-131 — Review instance picker; instance source shown as context only** (the build plan 9a-c
  entry requires this decision to be committed to `docs/DECISIONS.md` **before this plan is
  approved**, not on merge; this requirement is satisfied — D-131 was committed to
  `docs/DECISIONS.md` in commit 5b463d0. The finalised text below is retained here as the record of
  what was added):

  > ### D-131 — Review instance picker; instance source shown as context only
  > **Type:** Product
  > **Status:** Current
  > **Date:** 2026-12-28
  > **Phase:** 9a-c
  > **Context:** When the AI matched an event to a crop type, `resolveInstances` auto-selected the
  > earliest instance for that crop type and year, silently picking the wrong one when a crop type
  > has several instances in a year (issue #159).
  > **Decision:** `resolveInstances` sets `resolvedInstanceId` only when exactly one instance
  > matches the card's crop type and year. Two or more matches leave the card unresolved and the
  > review shows a picker listing each instance by variety, year and source, with a "Create new
  > instance" action; zero matches keep the existing single quick-create gate. When exactly one
  > instance matches it is auto-selected with no picker, but the card displays that resolved
  > instance's variety and year so the gardener can see which instance will receive the event (issue
  > #166 display half); no picker affordance is shown in the single-instance case because there is
  > nothing to change to. Confirm stays
  > blocked while the instance is unresolved (existing `canConfirm` rule). The instance `source` is
  > shown only as selection context to help the user tell instances apart; the review never
  > suggests, overrides or warns about the event type based on source. Resolving, selecting,
  > switching or creating an instance preserves the extracted type and any explicit Edit override,
  > which is what commits. No `source` value and no instance id is ever sent to the AI (invariant
  > 15).
  > **Alternatives:** Keep auto-selecting the earliest instance — rejected, it silently
  > mis-associates events. Suggest a planting type from the instance source (silent edit, Edit
  > prefill, or an accept/dismiss prompt) — rejected, source is context only with no suggestions,
  > warnings or automatic edits. Send `source` to the AI to disambiguate — rejected, source stays
  > client-side (issue #159).
  > **Consequences:** `resolveInstances` moves to a pure `lib/` module (`lib/resolveInstances.ts`)
  > and gains unit tests. `ARCHITECTURE.md §2` gains a row.

- **D-132 — Manual planting-date events with a nullable `entryId` and a planting-type selector**
  (to add to `docs/DECISIONS.md` on merge):

  > ### D-132 — Manual planting-date events with a nullable `entryId` and a planting-type selector
  > **Type:** Product + Data
  > **Status:** Current
  > **Date:** 2026-12-28
  > **Phase:** 9a-c
  > **Context:** The Crop Timeline season summary has no action when an instance has no planting
  > event (issue #159). Recording one needs a `CropEvent` that did not come from a journal entry.
  > **Decision:** `CropEvent.entryId` becomes `string | null`. When the summary is visible and
  > no `sown`, `transplanted`, or `nursery_pickup` event exists, its first stat box offers
  > "Add planting date". Manual choices follow D-130 exactly. Seed offers Sown (`sown`, default)
  > and Transplanted (`transplanted`). Nursery offers Nursery pickup (`nursery_pickup`, default)
  > and Transplanted (`transplanted`). This restriction applies only to manual creation.
  > Existing event display and sync review (D-131) are unchanged. On explicit confirm it writes one `CropEvent` directly to
  > `cropEvents` with `entryId: null`, the chosen date and type, the instance id, empty notes, a
  > null problem link and empty photos. Cancel/dismiss writes nothing. A manually-created event's
  > timeline card renders normally with no source-entry link (none exists on the card today). This
  > write bypasses the extraction review path but is a deliberate, explicitly-confirmed user create
  > action, consistent with invariant 14's intent.
  > **Alternatives:** Offering all three types for either source would allow saves with no
  > corresponding D-130 origin box. A fixed source default would prevent recording Transplanted.
  > Keep `entryId` required
  > and synthesise a placeholder entry — rejected, it pollutes the journal. Defer the CTA — rejected,
  > it is the 9a-c deliverable.
  > **Consequences:** No store or index change and no wipe (see §6). The `by-entryId` index omits
  > null-keyed records. `ARCHITECTURE.md §3` `CropEvent.entryId` row notes the nullability.

- **D-133 — Shared provisional date-picker component (issue #171)** (to add to
  `docs/DECISIONS.md` on merge):

  > ### D-133 — Shared provisional date-picker component (issue #171)
  > **Type:** Technical + Product
  > **Status:** Current
  > **Date:** 2026-12-28
  > **Phase:** 9a-c
  > **Context:** The iOS native `<input type="date">` dismisses after a month change, forcing the
  > user to reopen it to pick the day (issue #171). The new "Add planting date" CTA must not inherit
  > this regression.
  > **Decision:** A reusable in-app date-picker component lets the user set day, month and year in
  > one interaction, keeps changes provisional until an explicit Confirm, discards them on Dismiss,
  > uses no `autoFocus`, and preserves the `interactiveWidget: resizes-visual` viewport behaviour.
  > When changing the month or year makes the currently selected day invalid for the destination
  > month, the picker adjusts the provisional day to the last valid day of that month (February 28
  > or 29 as appropriate) rather than clearing it, blocking Confirm, or closing; it stays open until
  > the user explicitly confirms or dismisses. If presented as an overlay or sheet it uses the shared
  > `<Modal>` (invariant 21). 9a-c wires it to the Add planting date CTA only.
  > **Alternatives:** Reuse the native date input for the CTA — rejected, it reproduces #171 on a
  > new surface. Add a third-party date-picker dependency — rejected, no new dependency is
  > warranted.
  > **Consequences:** The component is built now and reused by the #171 follow-up, which will
  > retrofit the existing New Entry date pill and the Entry Detail date edit. That retrofit replaces
  > the native picker those surfaces use today and therefore reverses D-044 ("Tapping it opens the
  > native date picker"); it requires human approval and is out of scope here. This phase does not
  > change D-044, because it adds a new CTA and does not touch the New Entry pill.

- **Pre-approval D-131 requirement — satisfied:** the build plan 9a-c entry requires D-131 to be
  committed to `docs/DECISIONS.md` before this plan is approved (not on merge). This is done:
  D-131 was committed to `docs/DECISIONS.md` in commit 5b463d0 (the finalised text above is the
  record of what was added). D-132 and D-133 follow the normal "copied into `docs/DECISIONS.md` at
  merge" convention (template §11); only D-131 was required earlier, per the build plan.

- 2026-12-28 (Step 4a, §4): Accept initially passing regression tests for AC-1, AC-3, AC-4
  and AC-17 because the existing behaviour must continue. Forcing failures would misrepresent
  the baseline, and dropping the tests would lose coverage.
  [requires approval: approved by apoorva89, 2026-12-28]

- 2026-12-28 (Step 4a, §3): Add only the earliest-instance test in `e2e/sync.spec.ts` to
  Unit 1. Its automatic choice contradicts D-131. Replace that expectation with explicit
  selection while retaining reload and fresh-extraction checks. Keeping the old assertion
  would reject correct behaviour, and removing the test would lose persistence coverage.
  [requires approval: approved by apoorva89, 2026-12-28]

- 2026-12-28 (Unit 1 implementation) — Use the shared Modal inside SyncReview so the
  picker can be dismissed and hand off to quick-create without stacking dialogs. An inline
  list would need separate dismissal controls. Keep instances by crop for already resolved
  cards too, since fetching only unresolved crops loses the display and switch action on
  reload. Use the selected instance's year when present to preserve the existing entry-year
  crop edit rule. On creation, pass the full crop list to the resolver before assigning the
  new ID to the initiating card. Passing only the new instance would silently select it for
  other cards with multiple matches.

- 2026-12-29 (Unit 2 review — invariant 22 newly relevant): PR #181 (323c210), merged after this
  plan was approved on 2026-12-28, added ARCHITECTURE §9 invariant 22 — every `<input>`,
  `<select>`, and `<textarea>` must render at ≥ 16 px (1 rem), never `text-sm`/`text-xs`/any size
  below `1rem`, because iOS Safari auto-zooms the viewport on focus and does not restore it on
  blur. Unit 2's `components/DatePicker.tsx` and the "Add planting date" planting-type selector
  render form controls, so the phase now touches this invariant. **Contract change (applied):** add
  invariant 22 to the §5 table — Touched: yes; How held: the date picker and planting-type selector
  render all form controls at `text-base`/≥1rem, relying on the `app/globals.css` `@layer base`
  fallback only where no explicit size class is set; Test or check: code review of the new controls
  plus a computed font-size check following the #181 `e2e/input-font-size.spec.ts` pattern, added to
  the existing Unit 2 `e2e/crop-timeline.spec.ts` suite with no new file — and add invariant 22 to
  §1's invariant list. Reason: the invariant did not exist at approval and is directly relevant to
  the new form controls; AC-16 already exercises the viewport behaviour this invariant protects, but
  §5 must list every invariant the phase touches and a code-review/font-size check is cheaper than
  relying on the manual check alone. This departs from the approved §1–8 (it changes the §5/§1
  invariant set), so it was marked [requires approval]; the human approved it on 2026-12-29 and the
  §1 and §5 edits are now applied, adding no file beyond §3's list. Alternatives: leave §5/§1
  unchanged and rely on AC-16's manual viewport check only — rejected, §5 must enumerate every
  touched invariant and a regression-catching check is warranted. [requires approval: approved by
  apoorva89, 2026-12-29]

- 2026-12-29 (Unit 2, plan review — AC-25 added for invariant 22): the plan review found that §5's
  invariant 22 row commits to an automated e2e computed-font-size check in
  `e2e/crop-timeline.spec.ts`, but §4 had no AC anchoring it, leaving the test-writer with no
  criterion and Reviewer A with a test and no criterion to verify against. Fixed: AC-25 added to §4
  Unit 2 — an e2e criterion asserting that every date picker and planting-type selector form
  control, with "Add planting date" open, renders at a computed `font-size` ≥ 16px, following the
  #181 `e2e/input-font-size.spec.ts` pattern, in the existing `e2e/crop-timeline.spec.ts` suite (no
  new file). §5's invariant 22 "Test or check" cell now cross-references AC-25. Reason: the template
  requires every planned test to have a matching §4 criterion; this test was already committed in §5
  but unanchored. This adds an acceptance criterion to §4, so it departs from the approved §1–8 and
  requires approval; the human approved it on 2026-12-29. It adds no new file, store, index, or
  dependency — the check lives in the `e2e/crop-timeline.spec.ts` suite already listed in §3.
  Alternatives: drop the font-size e2e check from §5 and rely on code review plus AC-16's manual
  viewport check only — rejected, a regression-catching automated check is warranted and §5 already
  commits to it. [requires approval: approved by apoorva89, 2026-12-29]

- 2026-12-29 (Unit 2, plan review MgY5Ew — two AC-completeness findings; empty-timeline decision
  delegated to the plan-writer):
  - **Delegation recorded.** The human reviewed the plan and ruled "Let the plan writer decide. Pass
    on the findings," delegating to the plan-writer the decision on whether "Add planting date" is
    available when an instance has **zero events** (an empty timeline), and directing that both
    findings be addressed in the plan with AC-12's stored fields asserted and explicit test coverage
    for the chosen empty-timeline behaviour. Implementation and commit were explicitly excluded.
  - **Finding 1 — AC-12 stored fields (addressed).** AC-12 asserted only `entryId: null`, the chosen
    date and type, and `cropInstanceId`, but §2 also specifies the write stores empty `notes`,
    `linkedProblemId: null`, and empty `photos`. AC-12's observable behaviour now asserts those three
    additional fields on the stored `CropEvent`, and the §3 Unit 2 e2e bullet names the field
    assertions, so an implementation that populated `notes` or `linkedProblemId` would fail. This adds
    assertions for outputs already specified in the approved §2, aligning the AC to the contract.
  - **Finding 2 / delegated decision — empty-timeline behaviour (Option A chosen).** Decision: "Add
    planting date" is available **only when the season summary renders** — i.e. when the instance has
    at least one event but no `sown`/`transplanted`/`nursery_pickup` event. When the instance has **no
    events at all**, the shipped 9a-b empty state ("No events yet…") renders unchanged and no CTA
    appears anywhere on the screen. Both options were evaluated independently:
    - *Option A (CTA not shown on an empty timeline) — chosen.* The approved §2 anchors the CTA "in the
      season summary… in place of the omitted first stat box," and the build plan 9a-c entry places it
      "in the first stat box" of the season summary. 9a-b (shipped) renders the season summary only
      when the instance has ≥1 event (`seasonSummary` returns no boxes and the component shows the
      empty state when `events.length === 0`) and deliberately directs the gardener to the
      journal→sync→review pipeline ("Events appear after you sync and review a journal entry"). Keeping
      the CTA inside the season summary honours the approved scope and the build-plan placement and
      leaves the shipped 9a-b empty-state design untouched. The CTA's purpose — backfilling the missing
      planting anchor on an already-active timeline — is fully served.
    - *Option B (CTA shown on an empty timeline) — rejected.* It reads the product goal ("add a
      planting date when no planting event exists") to include the zero-event case, which is
      defensible, but it requires rendering the CTA outside the season-summary conditional, in the 9a-b
      empty-state branch. That changes a shipped phase's empty-state design (where the CTA sits relative
      to "No events yet," whether the message still shows), raises empty-state layout questions this
      plan does not cover, and exceeds the approved §2 scope. The zero-event backfill is recorded in §2
      Out of scope as a possible future enhancement, to be designed with the 9a-b empty state rather
      than folded into this review-fix phase.
    Coverage: AC-26 (e2e) added to §4 Unit 2 — for a zero-event instance the empty-state message renders
    and no "Add planting date" CTA appears **anywhere on the page** (not only inside the season summary),
    so a CTA rendered at the component's top level would fail; the §3 Unit 2 e2e bullet names this case,
    and §2's CTA bullet and Out of scope now state the empty-timeline behaviour explicitly so the
    implementer keeps the CTA inside the season-summary conditional. Reason: resolves the ambiguity the
    reviewer flagged and gives the test-writer a criterion for the boundary — the empty-state test at
    line 151 only asserted `summary(page).toHaveCount(0)` and did not check the CTA, and the reversed
    line-179 test (now CTA-shown) no longer provides CTA-absence coverage.
  Adding AC-26 to §4 and clarifying §2 depart from the approved §1–8, so this entry is marked requiring
  approval; the human delegated the decision in this review session and directed the coverage, which is
  the approval basis recorded here. No new file, store, index, dependency, or invariant: AC-26 lives in
  the existing `e2e/crop-timeline.spec.ts` already listed in §3, and AC-12's strengthening adds only
  assertions for §2-specified outputs. Unit 1 history, the retrospective, the Approved line, and all
  prior approvals are preserved.
  [requires approval: approved by apoorva89, 2026-12-29]

- 2026-12-29 — apoorva89 approved the revised Unit 2 plan including AC-12, AC-25 and AC-26
  and directed the workflow to proceed without another plan review.

- 2026-12-29 — Human approved Unit 2 tests at
  `f85d35610901c4ef3576b51f786433d30a49abeb`, including initially passing AC-14 and
  AC-26. Keep these regressions because they protect existing CTA absence for planted
  and empty timelines. Forcing failures would misrepresent the baseline.

- 2026-12-29 (Unit 2, D-130 blocker) — apoorva89 approved **option B**, superseding the
  2026-12-28 D-2 decision only for manual choices. Align both the 9a-c build plan and this
  exec plan (§§1–4, 6 and draft D-132), update the approved AC-11 test in
  `e2e/crop-timeline.spec.ts`, run the revised test, then resume implementation. The human
  handles the build-plan scope and "Done when" edit separately. Seed offers Sown (default)
  and Transplanted. Nursery offers Nursery pickup (default) and Transplanted. These exact
  pairs preserve AC-12's origin box after every manual save. Keeping all three choices
  would require weakening AC-12 or changing D-130. Neither was approved. Preserve AC-14,
  existing event display and Unit 1 sync behaviour. Source editing (#184) and the journal
  picker retrofit (#171) remain separate.
  [requires approval: approved by apoorva89, 2026-12-29]

- 2026-12-29 (Unit 2 implementation) — Start with the local month and day in the
  instance year so older seasons open in context. Use a rolling year list with ten years
  either side (four-digit years) to avoid a long fixed menu. Mount the picker inside the
  shared dialog so dismissal drops its draft. Put Close first to keep initial dialog focus
  off the selects. Clear the event filter on save so it cannot hide the new card.
  Handle refresh failures separately from write failures to avoid offering a duplicate save.

## 12. Outcomes & retrospective

### What was delivered

Unit 1 of phase 9a-c: the review instance picker and issue #166 single-instance display.
`resolveInstances` was extracted to `lib/resolveInstances.ts` as a pure, unit-tested module
with the multi-instance rule (two or more matches leaves the card unresolved; one match
auto-selects; zero matches unchanged). `SyncReview.tsx` gained an instance picker for
multi-match cards (variety, year, source listed; "Create new instance" action; selection and
creation both persist via `savePendingExtraction`; picker stays accessible after a first
selection for switching). Single-match cards now display the resolved instance's variety and
year with no picker affordance. D-131 was committed to `docs/DECISIONS.md`; D-132 and D-133 are drafted in §11 and
committed on Unit 2 merge.
`ARCHITECTURE.md` and `BUILD_PLAN.md` were updated per plan. All 13 Unit 1 ACs (AC-1 through
AC-7, AC-17, AC-19 through AC-23) passed. CI `test` and `deploy` gates passed on the head SHA
(13221a6). Both reviewers approved with no blocking findings across two review rounds.

Unit 2 (Add planting date CTA, `CropEvent.entryId` nullable, custom date picker) is a
separate PR, per the approved two-unit split (§3).

### What differed from the plan

A post-review fix round was required because two round-1 non-blocking findings (NB1 and NB2)
were addressed, changing HEAD. Reviewer A NB2 (general/lesson cards with a stale
`resolvedInstanceId` could trigger an extra instance fetch) was treated as a defect: a repro
test was written and the fix routed both instance loading and rendering through `instanceCrop`,
which excludes general/lesson card types entirely — the old loader had included already
resolved (stale `resolvedInstanceId`) general/lesson records. The fix report deferred the
full E2E suite and production build; Codex ran both before re-review and reported results via
PR comment (SHA 13221a6); CI also passed both jobs on 13221a6.

### What went well

- TDD ordering was clean: test commit `9767518` precedes source `c77f345`; repro `e3563c3`
  precedes fix `de3af84`. §9 records each baseline failure before the passing commit.
- Both reviewer rounds found no blocking items. The fix round was focused and contained.
- Extracting `resolveInstances` to a pure `lib/` module achieved its goal: AC-1/2/3
  exercised the multi-instance rule in full isolation without a browser.
- Reusing `savePendingExtraction` for both select and create paths kept persistence unified
  and prevented the create-path persistence gap that AC-22 was designed to catch.
- CI passed both `test` and `deploy` jobs on the head SHA (13221a6).

### What was harder than expected

- The `instanceCrop` vs `missingInstanceCrop` gate for instance loading was subtle.
  `instanceCrop` (no `resolvedInstanceId` check) is correct for loading because
  already-resolved cards still need their instances in state for the picker and display, but
  it also loaded instances for general/lesson cards with a stale `resolvedInstanceId`.
  Reviewer A caught this in NB2; the repro confirmed it in Chromium.
- Two review rounds were required because the round-1 fixes changed HEAD (commits de53c59,
  e3563c3, de3af84), not because tests were deferred. Codex ran the full E2E suite and
  production build before re-review and reported results via PR comment; CI also passed on
  13221a6.

### Process changes

None. No `PROCESS IMPROVEMENT` entries appear in the orchestration-breaks log for this
phase's run (2026-12-28T21:53:21Z).

### Follow-up issues

- Issue #171 stays open: retrofitting the custom date picker onto the existing New Entry date
  pill and Entry Detail date edit reverses D-044 and requires human approval (§2 out of scope).

### Workflow evidence

**Reviewer findings**

- NB1 (Reviewer A round 1): picker-select write-failure `catch` branch untested — resolved in `de53c59` (added test covering error message, blocked Confirm, unchanged selection, retry).
- NB2 (Reviewer A round 1): general/lesson cards with stale `resolvedInstanceId` trigger extra instance fetch — resolved in `e3563c3` (repro) + `de3af84` (fix); both repro cases failed `Expected: 0 / Received: 1` before the fix.
- NB1-B2 (Reviewer B round 2): `onCreated` callback `selectInstance` failure handling — concern answered by existing child handler in `InstanceQuickCreate.tsx:39–55`; Codex verification comment confirmed the await and catch with Retry. Not a verified defect.
- NB1-R2 (Reviewer A round 2): create-path save failure after `InstanceQuickCreate` creates an instance — concern answered by existing child handler and zero-match path browser test; `e2e/sync.spec.ts:1406` covers the create-path error, retry, and unchanged instance list. Not a verified defect.

**Human calls**

- Codex ran 426 browser tests and production build locally after the fix report deferred them, before re-review; results reported via PR comment https://github.com/apoorva89/garden-journal/pull/180#issuecomment-8198801518. CI also passed both jobs on 13221a6.

**Pre-merge manual testing**

- AC-15 and AC-16 are Unit 2 manual checks; deferred to Unit 2 PR (correctly absent from this PR).
- Five Unit 1 manual checks completed on the installed iPhone PWA and in Safari for 0be7957 (human comment). No issues. **VERIFIED**

**Verification coverage**

- Full E2E suite and production build were not rerun by the fix agent after `de3af84`/`de53c59` — **INFERRED** low risk; the `instanceCrop` refactor narrows which cards read instances and non-general/lesson paths in `sync.spec.ts` are unaffected. Codex ran 426 browser tests and production build before re-review (PR comment SHA 13221a6); CI `test` and `deploy` gates passed on 13221a6.

**Improvements and follow-through**

None proposed this phase.

---

## Unit 2 — Add planting date CTA

### What was delivered

Unit 2 of phase 9a-c: the "Add planting date" CTA in the Crop Timeline, the `CropEvent.entryId`
nullability change, and the custom provisional date picker. `lib/db.ts` widens `CropEvent.entryId`
to `string | null`. `components/DatePicker.tsx` is new: a provisional date picker that keeps day,
month and year changes in-draft until an explicit Confirm, clamps the provisional day to the last
valid day on month or year change, uses no `autoFocus`, and preserves the
`interactiveWidget: resizes-visual` viewport behaviour. `app/crline/CropTimeline.tsx` renders
"Add planting date" inside the season summary when no planting event exists; it offers exactly two
choices per source (seed → Sown default + Transplanted; nursery → Nursery pickup default +
Transplanted), writes one `CropEvent` with `entryId: null` on confirm, and reloads the timeline so
the new event appears and the CTA is replaced by the origin stat box. D-132 and D-133 were added to
`docs/DECISIONS.md`. `ARCHITECTURE.md` was updated to list `components/DatePicker.tsx` and note
`CropEvent.entryId` nullability. All 11 automated Unit 2 ACs (AC-8 through AC-14, AC-18, AC-24
through AC-26) passed. AC-15 and AC-16 (manual) were verified on the installed iPhone PWA and in
Safari. Both CI tests and deployment passed on 988431b.

### What differed from the plan

A mid-TDD D-130 alignment blocker (§10) required a plan revision before tests could be finalised.
The original test commit (f85d356) used all three planting types per source, matching the original
D-2 decision; after option B approval, the plan was revised (86b92d4) and the tests rewritten
(538258b), adding an extra loop between the first test-write step and implementation. D-2 was
superseded for manual choices only: the two-type restriction (option B) limits the CTA to the two
D-130-aligned types per source and guarantees every permitted save replaces the CTA with an origin
box. A fix round was required after the round-1 reviews: Reviewer A found two untested `catch`
paths (NB1) and an implicit two-option assumption in the `onChange` handler (NB2); Reviewer B found
a preventive `text-sm` inheritance risk on date-picker selects (NB1-B). All three were addressed
in `36181a0` and `988431b`; none were defects.

### What went well

- The D-130 blocker was identified before implementation began, containing the rework to two test
  commits and a plan revision before any source was written.
- Both reviewer rounds found no blocking items. The fix round was focused and contained to two
  commits.
- The write/reload separation — closing the modal and clearing error state before reloading, so a
  failed reload cannot re-offer a succeeded write — was implemented correctly from the start; the
  fix round added tests for existing correct behaviour, not a code correction.
- AC-26 (empty-timeline no-CTA) and AC-14 (planted-timeline no-CTA) confirmed the CTA's
  containment inside the season-summary conditional, the key scope boundary.
- The two-type restriction made AC-12's origin-box assertion unconditionally satisfiable: every
  permitted save type has a D-130 origin box, so the assertion never needed a conditional.
- TDD ordering was clean: test commits (f85d356, 538258b) precede implementation commit (ea4db6a);
  §9 records the baseline failures before those commits.

### What was harder than expected

- The D-130 blocker was unanticipated. The original D-2 decision (all three types for either
  source) was made before the season-summary layout dependency was considered. Option B resolved it
  cleanly but required a plan revision loop that added latency to the implementation start.
- The post-save refresh failure path required isolation from the write failure path to avoid
  offering a duplicate save — a subtle sequencing requirement (Reviewer A NB1) that was untested
  before the fix round. The original implementation was correct; only the tests were missing.

### Process changes

None. No `PROCESS IMPROVEMENT` entries appear in the orchestration-breaks log for Unit 2 of this
run (2026-12-28T21:53:21Z).

### Follow-up issues

- Issue #171 stays open: the broader retrofit of the custom date picker onto the existing New Entry
  date pill and Entry Detail date edit reverses D-044 and requires human approval (§2 out of scope).
- Issue #184 stays open: source editing (changing an instance's source after creation) is separate.

### Workflow evidence

**Reviewer findings**

- NB1-A (Reviewer A round 1): write-failure `catch` path (`CropTimeline.tsx:134-138`) and
  post-write refresh-failure `catch` (`:147-148`) untested — resolved in `36181a0` (added tests for
  both failure branches: error state, blocked Confirm, and modal-closes/clears respectively).
- NB2-A/NB2-B (Reviewer A round 1 + Reviewer B round 2): planting-type `onChange` implicitly
  assumes exactly two options; any non-`transplanted` value falls back to `defaultType` —
  resolved in `988431b` (comment added documenting the two-option assumption).
- NB1-B (Reviewer B round 1): `text-sm text-muted` on the outer DatePicker div inherited by
  enclosed `<select>` elements — resolved in `988431b` (scoped `text-sm` to caption `<span>`
  elements, eliminating the inheritance path).
- NB1-R2 (Reviewer A round 2): AC-15 and AC-16 marked `[x]` complete in the PR body — noted as a
  DoD wording observation, no action required.
- NB1-B2 (Reviewer B round 2): missing comment on `daysInMonth`'s 1-based month convention —
  noted, no action taken.
- NB2-B2 (Reviewer B round 2): Modal `onCancel` and `×` button `disabled={saving}` redundancy —
  noted, consistent design, no action taken.

**Human calls**

- Human on-device testing (SHA 026e3e9): all listed manual checks passed on the installed iPhone
  PWA and in Safari — CTA visibility, modal choices, DatePicker interactions, confirm/cancel,
  layout/viewport. No issues reported.
- Step 6.5 follow-up confirmed AC-15 (event cards render without broken source-entry affordance)
  and AC-16 (picker and viewport) separately on the installed iPhone PWA and in Safari. No issues.
- Human APPROVED at SHA 988431b.

**Pre-merge manual testing**

- AC-15 (event card renders without error for `entryId: null`): verified and checked on installed
  iPhone PWA (step 6.5 PR comment). **VERIFIED**
- AC-16 (DatePicker: month→day interaction, confirm/cancel, no autoFocus, viewport unchanged):
  verified on installed iPhone PWA and in Safari (step 6.5 PR comment). **VERIFIED**
- Device testing was at SHA 026e3e9; fix commits `36181a0` and `988431b` landed after on-device
  testing. The fix commits added tests and scoped a CSS class — no behavioral change to the picker
  or CTA. **INFERRED** low risk; re-testing on device was not performed for the fix commits.

**Verification coverage**

- [CI tests and deployment](https://github.com/apoorva89/garden-journal/actions/runs/52677527710) passed on 988431b.
- Local verification on 988431b passed lint, typecheck, 222 unit tests, 460 production browser
  tests, static export and the service worker build.
- Manual iPhone checks covered 026e3e9. No repeat device results were recorded for 988431b.

**Improvements and follow-through**

None proposed this phase.
