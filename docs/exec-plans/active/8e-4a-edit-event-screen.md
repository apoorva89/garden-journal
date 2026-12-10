# Exec plan: Edit Event screen

Build plan: docs/BUILD_PLAN.md, phase 8e-4a
Approved: ,    (blank until approved)

Rules for this file:

- Sections 1 to 8 are the approved contract. Do not change them without an approved plan change (section 11).
- Sections 9 to 11 are living. Update them as work proceeds.
- Write "None" for any section with nothing to record. Do not invent entries.
- Checklists appear only in section 9.

## 1. Purpose

Phase 8e-4a adds the Edit Event screen to the extraction review loop. Until now a review card is
read-only: the user can only Confirm or Dismiss what the AI extracted. This phase lets the user open
a card, change its event type and notes, link a Fix event to a committed open problem, and see the
lesson-filing destination for a Lesson event — storing those changes in `EventReview.edits` beside
the untouched `extracted` event so a confirmed-as-is card can be told apart from a
confirmed-after-edit one (D-041). To make room for manually added cards in 8e-4c,
`EventReview.extracted` becomes nullable and a card's effective values are defined as `extracted`
overlaid with `edits`. The phase also tightens the extraction system instruction so `general` is
reserved for content with no specific crop and crop-specific activity uses `observation` (D-117).
It touches `ARCHITECTURE.md` §2 (the `cardState.ts` row and a new review component), §4 (the review
view gains an Edit action and the Fix Confirm gate), and §5 (the tightened prompt rule). The crop
picker, inline crop creation, "Add missed event", and cross-card problem linkage are later
sub-phases (8e-4b/c/d).

## 2. Scope

### In scope

- **`EventReview.extracted` becomes nullable** in `lib/db.ts` (`ExtractedEvent | null`). This is a
  widening of a stored field; every existing `PendingExtraction` record (all with a non-null
  `extracted`) stays valid, so no store, index, version, or wipe is needed (D-034). In this phase
  every card still carries a non-null `extracted` from the AI; the null case is produced only by
  8e-4c. See §6 [STOP-ASK] and §11 (D-118 draft).
- **Effective-value overlay.** A pure helper in `lib/review/cardState.ts` computes a card's effective
  event values as `extracted` overlaid with `edits` (an edited field wins over the extracted one),
  handling a null `extracted` by using `edits` alone. All reads of a card's event type and notes that
  drive display, confirmability, or instance resolution use these effective values.
- **`canConfirm` reads the effective event type** and gains the Fix rule: a card whose effective type
  is `fix` cannot be confirmed until `resolvedLinkedProblemId !== null`, even when its crop and
  instance are resolved. The existing rules hold on the effective type: `general` and `lesson` stay
  confirmable; any other type needs a resolved crop and instance (D-094, D-095).
- **The Edit Event screen**, a modal (`role="dialog"`) opened from an Edit control on each review
  card (new component `components/journal/EditEvent.tsx`):
  - An **event type picker** over the seven `ExtractedEventSchema` types, pre-filled from the card's
    effective type.
  - An **editable notes** field, pre-filled from the card's effective notes.
  - The **resolved crop shown read-only** (no crop picker; changing the crop and clearing it on a
    `general` type are 8e-4b).
  - A **problem-linkage control shown only when the effective type is `fix`**: it lists the committed
    open problems for the entry's year (via `getAllOpenProblems`), and selecting one links the card.
    It shows an empty state when no open problems exist for that year. It lists committed problems
    only; in-session problem cards are 8e-4d. Its visibility reacts to the **type picker's current
    value within the open modal**, not only to the saved effective type: changing the picker to `fix`
    reveals the control immediately (before Save), and changing it away from `fix` hides it
    immediately. When Edit is re-opened on a Fix card that already has a `resolvedLinkedProblemId`, the
    control is pre-filled with that already-linked problem (shown as selected).
  - A **lesson-filing control shown only when the effective type is `lesson`**: a read-only indicator
    of where the lesson will be filed — under the resolved crop when one is resolved, otherwise as a
    general lesson (matching the 8e-5 commit rule). Choosing a different destination follows the crop,
    which is 8e-4b. Like the problem-linkage control, its visibility reacts to the type picker's
    current value within the open modal: changing the picker to `lesson` reveals it immediately and
    changing it away hides it immediately.
  - **Save is disabled until a value changes.** Opening the Edit screen and tapping Save without
    altering the event type, notes, or problem linkage is not possible — Save enables only once the
    user changes at least one editable value away from its opened (effective) value. This resolves the
    build-plan "returns the card to pending even if it was confirmed" rule for the no-change case: a
    no-change Save cannot occur, so a confirmed/dismissed card is never silently returned to pending
    by opening and closing Edit (see §11).
  - **Save** writes the changed event type/notes into `EventReview.edits` (a `Partial<ExtractedEvent>`
    that already exists on the type), writes the chosen problem into `EventReview.resolvedLinkedProblemId`,
    leaves `extracted` unchanged, and returns the card's `status` to `pending` (even if it was
    `confirmed` or `dismissed`), persisting through `savePendingExtraction`. When the card's effective
    event type after the edit is **not** `fix`, Save clears `resolvedLinkedProblemId` to null — a
    problem link applies only to a Fix event, so a type change away from `fix` must not leave a stale
    linked-problem id behind (relevant to the 8e-5 commit path). Conversely, when the effective type
    stays `fix` and the problem selection is unchanged from its pre-filled value, Save **preserves**
    `resolvedLinkedProblemId` unchanged — a notes-only edit on an already-linked Fix card neither
    clears nor alters the link. When the effective type stays `fix` and the user selects a
  **different** committed open problem, Save stores that newly selected problem's id in
  `resolvedLinkedProblemId`, replacing the previously linked one — the user can correct a wrongly
  linked problem. **Cancel** discards unsaved changes and leaves the card as it was.
- **Review view wiring** (`app/(tabs)/journal/sync/SyncReview.tsx`): render the Edit control and the
  Edit modal, display effective values on the card, display a newly linked problem's notes, and keep
  the existing instance-resolution notice and Confirm/Dismiss/Undo/Done controls working against the
  effective event type (so `extracted` may be null and an edited type is honoured).
- **Tightened extraction system instruction** in `lib/ai/requestBuilder.ts` (D-117): state the rule
  in both directions — `general` only for content with no specific crop; a crop-specific activity
  that fits no more specific type (`problem`, `fix`, `nursery_pickup`, `harvest`, `lesson`) uses
  `observation`. No change to `ExtractedEventSchema` (the enum already has both values).
- **Tests**: unit tests for the overlay helper and the extended `canConfirm`; a unit test for the
  tightened system instruction; e2e tests for the Edit screen behaviour in `e2e/sync.spec.ts`.
- **Doc updates**: `ARCHITECTURE.md` §2, §4, §5; a draft `docs/DECISIONS.md` D-118 recording the
  nullable `extracted`/edits-overlay model and the Fix Confirm gate as a cross-phase interface
  (consumed by 8e-4c and 8e-5). D-117 already exists in `docs/DECISIONS.md` (Current).

### Out of scope

- **The crop picker and inline crop creation (8e-4b).** The crop stays read-only; this phase adds no
  crop search, no crop creation, and does not clear the crop when the type becomes `general`.
- **"Add missed event" and the manual Confirm gate (8e-4c).** This phase makes `extracted` nullable
  as groundwork but produces no card with a null `extracted`; no "Add missed event" control is added.
- **Cross-card problem linkage (8e-4d).** The problem-linkage control lists committed open problems
  only, never pending/confirmed problem cards from the current session.
- **Committing anything to `cropEvents`, `generalNotes`, or `CropType.lessons` (8e-5).** The lesson
  filing shown here is an indicator only; nothing is written to a timeline store. `addLessonToCropType`
  is not called. The "Mark resolved" checkbox on confirmed Fix cards is 8e-5.
- **Outcome records (`ReviewOutcome`) and `extractionReviewedAt` (8e-5).** Edits are stored on the
  card; deriving the outcome value from `extracted` + `edits` is 8e-5.
- **Re-run and staleness handling (8f-2, 8f-3) and photo attachment (8e-6).**
- **Any `lib/db.ts` change other than making `EventReview.extracted` nullable.** `EventReview.edits`
  and `ReviewOutcome.edits` already exist (8b/8e-1); `getAllOpenProblems` and `savePendingExtraction`
  already exist. No new store, index, or field.

## 3. Files

Single PR unit. The schema-type change, the review predicates, the Edit UI, and the one-line prompt
refinement are all the "Edit Event screen" phase and are best reviewed together; the prompt change
is the only loosely coupled piece and is isolated to `lib/ai/requestBuilder.ts` plus its test.

**lib/**
- `lib/db.ts` — modified [STOP-ASK]. `EventReview.extracted` changes from `ExtractedEvent` to
  `ExtractedEvent | null`. No store/index/version change (see §6).
- `lib/ai/eventResolver.ts` — modified. Narrow the return type of `resolveExtractedEvents` to
  express that every returned review has a non-null `extracted` event. Preserve runtime behavior
  and the existing resolver test assertions.
- `lib/review/cardState.ts` — modified. Add a pure `effectiveEvent` (or equivalently named) helper
  returning the card's effective values (`extracted` overlaid with `edits`, null `extracted` handled).
  `canConfirm` now reads the effective event type and adds the Fix rule
  (`resolvedLinkedProblemId !== null` required for `fix`). Signature of `canConfirm` unchanged
  (`(review) => boolean`).
- `lib/ai/requestBuilder.ts` — modified. Tighten `SYSTEM_PROMPT`'s general/observation rule (D-117).
  No change to the request shape, tool schema, or `ExtractedEventSchema`.

**components/**
- `components/journal/EditEvent.tsx` — new. The Edit Event modal: event type picker, notes field,
  read-only crop, Fix problem-linkage control (with empty state), lesson-filing indicator, Save and
  Cancel. Reads committed open problems via `getAllOpenProblems` from `lib/db`. Imports only from
  `lib/`. Imports the effective-value helper from `lib/review/cardState.ts`.

**app/**
- `app/(tabs)/journal/sync/SyncReview.tsx` — modified. Add the per-card Edit control and render the
  Edit modal; on save, update the card's `edits`, `resolvedLinkedProblemId`, and `status`
  (→ `pending`) and persist via `savePendingExtraction`; display effective event type/notes and the
  newly linked problem's notes; make existing reads of event type (instance-resolution notice,
  nursery prefill, Confirm/Dismiss/Undo, formatting) use the effective type and tolerate a null
  `extracted`.

**tests/**
- `lib/__tests__/cardState.test.ts` — modified. Add cases for the `effectiveEvent` helper and for the
  effective-type / Fix-link behaviour of `canConfirm`. Existing `canConfirm`/`isReviewComplete` cases
  are unchanged (they pass cards with no edits and non-`fix` types).
- `lib/__tests__/requestBuilder.test.ts` — modified. Extend the "system states extraction rules" case
  to assert the bidirectional general/observation rule (D-117).

**e2e/**
- `e2e/sync.spec.ts` — modified. A new `describe` block "Interactive review: Edit Event screen" holds
  the e2e ACs. The seed helpers are extended to seed committed open-problem `cropEvents` (type
  `problem`, `resolved: false`, with a `year`) so a Fix card can list or lack open problems for the
  entry's year, and to seed a Fix review card with a pre-set `resolvedLinkedProblemId` (for the
  re-open pre-fill, preservation, and re-link cases — the re-link case seeds at least two open
  problems for the year so the selection can be changed to a different one); existing seeding
  behaviour is preserved.

**docs/**
- `docs/ARCHITECTURE.md` — three updates:
  - §2 `lib/` table, `cardState.ts` row: note it also computes a card's effective values (`extracted`
    overlaid with `edits`) and that `canConfirm` reads the effective event type and requires a linked
    problem for a `fix` event. Add a components note that `components/journal/EditEvent.tsx` is the
    Edit Event screen.
  - §4 (review view): each card has an Edit action opening the Edit Event screen; edits are stored in
    `EventReview.edits` beside `extracted` (never overwriting it) and saving returns the card to
    pending; a Fix card requires a linked committed open problem (`resolvedLinkedProblemId`) before
    Confirm.
  - §5 (request building): the system prompt reserves `general` for no-crop content and uses
    `observation` for crop-specific activity with no more specific type (D-117).
- `docs/DECISIONS.md` — add draft D-118 (see §11). D-117 already present (Current). Also update the
  existing D-115 `canConfirm` bullet, which states canConfirm "reads only `review.extracted.eventType`
  and `review.resolvedCropTypeId`": that literal contract becomes inaccurate after this phase
  (canConfirm reads the effective event type from `extracted` + `edits` and checks
  `resolvedLinkedProblemId` for a Fix event). Add a one-line note on that bullet pointing to D-118 for
  the extended contract. D-115 stays **Current** — its decision that the predicates live in
  `lib/review/cardState.ts` still holds, and D-115 already anticipated that "later phases extend,
  never replace" these predicates (it names the 8e-4 `edits` overlay explicitly) — so this is the
  extension it provisioned for, not a supersession. D-118 cross-references D-115 (see §11).

## 4. Acceptance criteria

Each criterion is a test case. Write the test first and confirm it fails for the right reason.

| ID   | Observable behaviour | Level | Test file and name |
| ---- | -------------------- | ----- | ------------------ |
| AC-1 | The effective-value helper returns `extracted` unchanged when `edits` is absent; when `edits` sets `eventType` and/or `notes`, those values win over `extracted`; when `extracted` is null, the effective values come from `edits`. | unit | `lib/__tests__/cardState.test.ts` — "effectiveEvent overlays edits over extracted and handles a null extracted" |
| AC-2 | `canConfirm` reads the effective event type: a card extracted as `general` but edited (`edits.eventType`) to `observation` with no resolved crop returns `false`; a card extracted as `observation` with a resolved crop but edited to `general` returns `true`. | unit | `lib/__tests__/cardState.test.ts` — "canConfirm uses the effective event type" |
| AC-3 | `canConfirm` for an effective `fix` event returns `false` when `resolvedLinkedProblemId` is null even with crop and instance resolved; returns `false` when `resolvedLinkedProblemId` is set but the crop is **not** resolved (the existing crop+instance requirement still blocks Confirm); and returns `true` only when `resolvedLinkedProblemId` is set with crop and instance resolved. | unit | `lib/__tests__/cardState.test.ts` — "canConfirm requires both a resolved crop/instance and a linked problem for a fix event" |
| AC-4 | Opening Edit on a freshly-extracted (unedited) card shows the **effective** event type and notes pre-filled (equal to the extracted values when there are no edits) and shows the resolved crop read-only (no crop picker / searchable crop input is present). | e2e | `e2e/sync.spec.ts` — "Edit shows the effective event type, notes, and read-only crop" |
| AC-5 | Re-opening Edit on a card that was previously saved with edits shows the previously-edited (**effective**) event type and notes pre-filled, not the original `extracted` values. | e2e | `e2e/sync.spec.ts` — "Edit re-opens with the previously saved effective values" |
| AC-6 | Saving an edit that changes the notes (and/or event type) on a card stores the new values in that `EventReview.edits`, leaves `EventReview.extracted` unchanged, and sets the card's `status` to `pending` — including when the card was `confirmed` **or `dismissed`** before editing. | e2e | `e2e/sync.spec.ts` — "saving stores edits beside extracted and returns a confirmed or dismissed card to pending" |
| AC-7 | Cancel on the Edit screen closes the modal and leaves the card's `edits`, `resolvedLinkedProblemId`, and `status` unchanged (unsaved changes to the type picker, notes, and problem linkage are discarded). | e2e | `e2e/sync.spec.ts` — "Cancel discards unsaved changes and leaves the card unchanged" |
| AC-8 | The problem-linkage control appears only for an effective `fix` event. For a Fix card with at least one committed open problem for the entry's year, the control lists those problems; before linking, Confirm is disabled; after linking a problem (with crop and instance resolved) the stored `resolvedLinkedProblemId` is that problem's id and Confirm is enabled. | e2e | `e2e/sync.spec.ts` — "Fix card: problem linkage lists open problems, gates Confirm, and stores the linked id" |
| AC-9 | After a problem is linked to a Fix card, the review card displays that linked problem's notes. | e2e | `e2e/sync.spec.ts` — "Fix card shows the linked problem's notes after linking" |
| AC-10 | For a Fix card when no committed open problem exists for the entry's year, the problem-linkage control shows an empty state and Confirm stays disabled, with `resolvedLinkedProblemId` null. | e2e | `e2e/sync.spec.ts` — "Fix card with no open problems shows the empty state and keeps Confirm disabled" |
| AC-11 | The lesson-filing control is shown for an effective `lesson` event and is absent for non-`lesson` event types. | e2e | `e2e/sync.spec.ts` — "lesson-filing control appears only for lesson events" |
| AC-12 | The missing-instance resolution notice on a review card follows the effective event type: a card extracted as `observation` (requires an instance) with no resolved instance shows the notice; editing its type to `lesson` (which skips the instance check) and saving removes the notice. | e2e | `e2e/sync.spec.ts` — "instance-resolution notice follows the effective event type" |
| AC-13 | `buildExtractionRequest(...).request.system` states both that `general` is used only when the content has no specific crop and that a crop-specific activity with no more specific type uses `observation` (D-117). | unit | `lib/__tests__/requestBuilder.test.ts` — "entry date in request; system states extraction rules" (extended with the bidirectional general/observation rule) |
| AC-14 | On the installed app, syncing an entry whose text is "Planted okra" extracts it as an `observation` linked to okra, not as a `general` event. | manual | On-device check (installed home-screen app); listed as pending in the PR. |
| AC-15 | After saving an edit that changes the event type and notes and closing the Edit modal, the **main review card** (outside the modal) displays the new effective event type and notes — not the original `extracted` values. | e2e | `e2e/sync.spec.ts` — "review card shows the edited effective type and notes after save" |
| AC-16 | Editing a card whose effective type is a non-`fix` type to `fix` in the Edit screen and saving leaves the main review card's Confirm **disabled** until a committed open problem is linked, then enabled once one is linked (with crop and instance resolved). | e2e | `e2e/sync.spec.ts` — "changing a card's type to fix in the Edit screen gates Confirm on the review card until a problem is linked" |
| AC-17 | An edit and save (changing type/notes and/or linking a problem) leaves the three timeline stores — `cropEvents`, `generalNotes`, and `CropType.lessons` — unchanged (I-14); only `pendingExtractions` is written. | e2e | `e2e/sync.spec.ts` — "editing and saving a card leaves cropEvents, generalNotes, and CropType.lessons unchanged" |
| AC-18 | Saving a card whose effective event type is changed from `fix` to a non-`fix` type clears `EventReview.resolvedLinkedProblemId` to null (a stale linked-problem id is not left on a non-fix card). | e2e | `e2e/sync.spec.ts` — "changing a fix card's type to a non-fix type and saving clears resolvedLinkedProblemId" |
| AC-19 | On opening Edit on a card, Save is disabled; changing the event type (or editing the notes, or linking a problem on a Fix card) enables Save; reverting that single changed value back to its opened value disables Save again. A card opened and closed via Edit with no change is left with its `status`, `edits`, and `resolvedLinkedProblemId` unchanged. | e2e | `e2e/sync.spec.ts` — "Save is disabled until a value changes and a no-change Edit leaves the card unchanged" |
| AC-20 | Within a single Edit session, the problem-linkage control's visibility follows the type picker's current value: changing the picker to `fix` reveals the control immediately (before Save), and changing it away from `fix` hides it immediately. | e2e | `e2e/sync.spec.ts` — "problem-linkage control appears and disappears as the type picker changes within one Edit session" |
| AC-21 | Within a single Edit session, the lesson-filing control's visibility follows the type picker's current value: changing the picker to `lesson` reveals the control immediately (before Save), and changing it away from `lesson` hides it immediately. | e2e | `e2e/sync.spec.ts` — "lesson-filing control appears and disappears as the type picker changes within one Edit session" |
| AC-22 | Re-opening Edit on a Fix card that already has `resolvedLinkedProblemId` set shows that problem pre-selected in the problem-linkage control (not an unselected or empty control). | e2e | `e2e/sync.spec.ts` — "Edit re-opens a Fix card with its linked problem pre-selected" |
| AC-23 | Saving a notes-only edit on a Fix card (event type unchanged at `fix`, the pre-filled linked problem still selected) preserves `EventReview.resolvedLinkedProblemId` unchanged — it is neither cleared nor altered. | e2e | `e2e/sync.spec.ts` — "notes-only save on a Fix card preserves resolvedLinkedProblemId" |
| AC-24 | A Fix card with problem A already linked (`resolvedLinkedProblemId` set to A) opens Edit with A pre-selected; the user selects a different committed open problem B and saves; the stored `resolvedLinkedProblemId` is B's id (the link is updated, not left at A). | e2e | `e2e/sync.spec.ts` — "re-linking a Fix card to a different open problem stores the new problem's id" |

## 5. Invariant check (ARCHITECTURE §9)

| Invariant | Touched | How it is held | Test or check |
| --------- | ------- | -------------- | ------------- |
| 1. Dependencies run one way: `app/` → `components/` → `lib/`. `lib/` never imports from `components/` or `app/`, and `components/` never imports from `app/`. | yes | `cardState.ts` imports only types from `lib/db`; `EditEvent.tsx` (in `components/`) imports only from `lib/` (`lib/db`, `lib/review/cardState`); `SyncReview` (in `app/`) imports the component and `lib/`. No reverse import. | Code review; the new component imports nothing from `app/`. |
| 2. Only `lib/db.ts` touches IndexedDB. | yes | Reading open problems (`getAllOpenProblems`) and persisting edits/status (`savePendingExtraction`) go through existing `lib/db.ts` functions. Neither the component nor the view touches IndexedDB directly. | Code review; AC-6/AC-8 exercise the stored path. |
| 5. All writes go to IndexedDB first. Save paths make no network calls. | yes | Saving edits, linking a problem, and returning a card to pending all write to IndexedDB and make no network call. | AC-6/AC-8 assert the stored result; e2e asserts no AI/weather request during edit and save. |
| 6. No migration code. The `upgradeneeded` handler creates all stores from scratch, with no version checks. A startup `isSchemaValid` check detects when the local DB is missing a store or index; it is not a migration (D-101). If it fails, the app blocks on a wipe prompt before any data is read. | yes | Widening `EventReview.extracted` to `ExtractedEvent \| null` changes a stored field's type only; it adds/removes no store or index, so the `upgradeneeded` handler and the `isSchemaValid` check are unchanged and no version bump or migration is introduced. Existing records (all non-null) stay valid under the wider type. See the §6 [STOP-ASK] analysis and D-034 / D-118 (§11). | Code review; the §6 analysis; the existing `isSchemaValid` startup check is unchanged. |
| 11. Every create, update, and delete function in `lib/db.ts` returns the affected record (D-036). | no | No `lib/db.ts` mutation function is added or changed; `savePendingExtraction` already returns its record. Making `EventReview.extracted` nullable changes a type only, not a function. | n/a |
| 13. Weather and AI calls happen only in the sync orchestrator, started by the user, never at save. | yes | Editing, linking a problem, and saving make no provider or weather call. | e2e route interception asserts no AI/weather request during the edit/save flow. |
| 14. Nothing reaches `cropEvents`, `generalNotes`, or `CropType.lessons` until the user confirms that card. | yes | This phase writes only to `pendingExtractions`. The lesson-filing control is display-only; `addLessonToCropType` is not called. The Done commit is 8e-5. | AC-6/AC-8 write only to `pendingExtractions`; **AC-17** asserts `cropEvents`, `generalNotes`, and `CropType.lessons` are unchanged by an edit/save. |
| 15. The model never sees database IDs. `matchedRosterName` is a name and `linkedProblemRef` is an ephemeral label; app code resolves both after parsing. | yes | The tightened prompt adds no IDs; problem linkage resolves a committed problem to `resolvedLinkedProblemId` app-side, after the model response. | Code review; AC-13 checks only the rule text. |
| 16. User-written text in the extraction prompt (entry text, `nextSeasonNote`, crop names, problem excerpts) is wrapped in explicit data tags. | yes | The prompt change edits only the extraction-rules text; the data-tag wrapping is unchanged. | Existing requestBuilder data-tag test still passes. |
| 17. `ExtractedEventSchema` is the single source for extraction types. Derive the tool schema and the TypeScript type from it; never write a second one. | yes | `EventReview.extracted` (now nullable) and `EventReview.edits` (`Partial<ExtractedEvent>`) both derive from `ExtractedEvent`; no second schema or type is introduced. The prompt change does not touch the schema. | Code review; typecheck. |
| 18. Provider and model are Settings values. No provider name or model ID appears in source code. | no | The prompt change adds only extraction-rule text; no provider ID or model name. | Code review. |
| 19. No automatic AI retries. | no | No call path changes. | n/a |

Adds a field derived from another field: no. The effective values are a computed read of
`extracted` + `edits`, not a stored denormalized field, so no cascade tests are required.

## 6. Dependencies and stop-and-ask triggers

- New packages: none.
- `lib/db.ts` schema or store changes: **[STOP-ASK]** `EventReview.extracted` changes from
  `ExtractedEvent` to `ExtractedEvent | null`. Affected store: `pendingExtractions` (the embedded
  `events[].extracted` field). This is a widening of nullability, authorised by the 8e-4a build-plan
  entry ("`EventReview.extracted` becomes nullable"). It adds/removes no store or index and does not
  bump the IndexedDB version. Every existing `PendingExtraction` has a non-null `extracted`, which
  remains valid under the wider type, and the runtime schema check (D-101) inspects stores and
  indexes, not field shapes — so **no DB wipe is required** (D-034). No manual DB-wipe AC is added.
- Service worker, manifest, or base path changes: none. The Edit Event screen is an in-review modal,
  not a new route, deliberately so that the service-worker navigation denylist (D-082) is untouched.
- AI provider behaviour or extraction spec changes: **[STOP-ASK]** the extraction system instruction
  is tightened (D-117, already Current). The tool schema, `ExtractedEventSchema`, provider wire
  formats, and call behaviour are unchanged.
- Build plan edits: none.

## 7. Decisions needed before approval

None. The design decisions (Edit screen as an in-review modal rather than a route; the effective-value
overlay living in `lib/review/cardState.ts`; problem linkage stored in `resolvedLinkedProblemId`
rather than `edits`; the lesson-filing control being a read-only destination indicator in this
sub-phase) were resolved while writing and are recorded in §11. None departs from the build-plan
scope for 8e-4a.

## 8. Open questions

None.

## 9. Progress

Checklist, mandatory. Timestamped in UTC. Record the failing-test step as well as the passing step,
so the order of work is visible. (Implementer adds entries starting at step 3; empty until then.)

- [x] 2026-12-10 18:37 UTC — Ran the committed tests before implementation. Vitest reported
  four expected failing cases across the overlay, Confirm rules, and prompt. The focused Playwright
  run stopped on its first expected failure because the Edit button was absent.

- [x] 2026-12-10 18:45 UTC — Committed the Edit Event dialog, effective card values, Fix Confirm
  gate, prompt refinement, and architecture and decision updates in `665154d`. Lint, standalone
  TypeScript, the static export and service-worker build, and all 178 unit tests passed. The
  development Playwright suite passed 222 tests across Chromium and WebKit, with the two existing
  production-only service-worker checks skipped.
- [x] 2026-12-10 18:46 UTC — The production-export Playwright run passed all 226 tests across
  Chromium and WebKit, including both service-worker registration checks. Recorded local evidence
  and pending installed-app checks for the PR.
- [x] 2026-12-10 19:15 UTC — PR review: the prompt test failed because the standalone observation
  rule was missing (`01efa06`) and passed after the rule was split out (`c6bc785`). The short
  viewport test reached Save and persisted an edit on Chromium and WebKit before any dialog
  changes. The reported clipping remains pending installed-app verification.
- [x] 2026-12-10 19:18 UTC — Lint, standalone TypeScript, all 178 unit tests, and the production
  build passed. Production Playwright reported 227 passed and one flaky WebKit test. The
  offline reload test timed out waiting for the service-worker controller on its first two
  attempts, passed on retry, and passed on a standalone run with retries disabled.

## 10. Surprises & discoveries

- 2026-12-10 19:15 UTC — For 8e-5 planning, route commit writes by effective event type. A
  card changed to `general` or `lesson` can still carry a `resolvedInstanceId` from its old
  type. General and lesson filing should follow their own rules regardless of that id.
- 2026-12-10 19:15 UTC — For 8e-5 planning, derive D-041's outcome by comparing saved edit
  values with `extracted`. An edit can restore the extracted type after a prior save, leaving
  an `edits` entry even when the effective type equals the extraction.

- 2026-12-10 18:42 UTC — Resolved. ESLint reported ENOENT while Playwright recreated
  `test-results` during concurrent startup. The same lint command passed once the directory
  was stable.

- 2026-12-10 18:37 UTC — Open blocker. A TypeScript compiler run applying only the proposed
  nullability change in memory reported TS18047 and TS2531 in
  `lib/__tests__/eventResolver.test.ts` (lines 29 and 34). The resolver declares its return type as
  `EventReview[]`, although every card it creates has a non-null extraction. The proposed
  resolution is to allow `lib/ai/eventResolver.ts` in §3 and narrow its return type to reflect that
  existing guarantee. The resolver logic and existing test assertions can then stay intact.
  Resolved 2026-12-10 18:43 UTC after the human approved the resolver signature change.
  Both standalone TypeScript and the production build passed.

## 11. Decision log

- 2026-12-10: Use the native dialog lifecycle from InstanceQuickCreate for keyboard focus,
  background modality, and Escape cancellation. A custom overlay would duplicate browser
  behavior.
- 2026-12-10: Reuse the existing instance resolver on Save when an edit makes a card newly
  eligible for instance resolution. Deferring this lookup to page reload could show a missing
  instance notice even when a matching instance exists.
- 2026-12-10: An existing Fix link that no longer qualifies as an open problem is shown as a
  disabled option with its stored notes when available. This preserves the prefilled selection
  for notes-only saves while keeping new choices limited to open problems for the entry year.
  Omitting the existing selection would make the stored link appear unset.

- 2026-12-10: The human approved adding `lib/ai/eventResolver.ts` to §3 to narrow the
  resolver's return type. The resolver always supplies an extracted event. Expressing that
  guarantee in its return type resolves TS18047 and TS2531 when the stored review type becomes
  nullable.

- 2026-12-09: **Edit Event screen is an in-review modal, not a new route.** Reason: a new route under
  `/journal/sync/` would interact with the service-worker navigation denylist and base path (D-082,
  a stop-and-ask area with documented iOS edge cases); a modal (`role="dialog"`) keeps the change
  inside the already-precached review page and matches the existing `InstanceQuickCreate` dialog
  pattern. Alternatives: a nested route (rejected — touches the SW navigation denylist for no product
  gain); an inline expanding panel (rejected — a modal gives focus management and a clear Save/Cancel
  boundary, which 8e-4c's "leaving the screen without saving removes the card" will reuse). Within the
  build-plan scope for 8e-4a; no departure from §1–8.
- 2026-12-09: **The effective-value overlay lives in `lib/review/cardState.ts` as a pure helper, and
  `canConfirm` reads the effective event type.** Reason: `canConfirm` must react to an edited event
  type, and both the view and the Edit modal need the same overlay; co-locating it with the existing
  review predicates keeps one source of truth and no DB/network dependency. Alternative: duplicate the
  merge in the view and the component (rejected — drift risk). Within scope.
- 2026-12-09: **Problem linkage is stored in `EventReview.resolvedLinkedProblemId`, not in `edits`.**
  Reason: `edits` is a `Partial<ExtractedEvent>` and `ExtractedEvent.linkedProblemRef` is an ephemeral
  model label, never a database ID (I-15); the resolved problem is a committed `CropEvent` id, which
  already has a home in `resolvedLinkedProblemId` (the same field the AI resolver and the read-only
  card use). Deriving the confirmed-after-edit outcome (8e-5) from `extracted` + `edits` is unaffected.
  Alternative: put a label in `edits` (rejected — would place a resolved id where a model label
  belongs and duplicate state). Within scope.
- 2026-12-09: **The lesson-filing control in 8e-4a is a read-only indicator of the filing
  destination.** Reason: the destination (under the resolved crop vs. as a general lesson) is
  determined by the resolved crop, which is read-only until 8e-4b, and nothing is committed until
  8e-5; the build-plan Done-when for 8e-4a asserts only that the control "appears only for Lesson
  events." Alternative: a destination chooser now (rejected — depends on crop editing, which is
  8e-4b). Within scope.
- 2026-12-09: **`EventReview.extracted` is made nullable now (groundwork), with no card producing a
  null value in this sub-phase.** Reason: the build-plan 8e-4a entry requires it, and defining the
  overlay/effective-value contract against a nullable `extracted` here means 8e-4c need only set it
  null. The nullable path is covered by a unit test on the overlay helper (AC-1). Within scope.
- 2026-12-10: **Save clears `resolvedLinkedProblemId` to null when the edit changes the effective
  event type away from `fix`.** Reason: the problem-linkage control appears only for a `fix` event, so
  a type change from `fix` to a non-fix type would otherwise leave a stale resolved `CropEvent` id on
  the card that no control could clear and that the 8e-5 commit path could act on. Clearing it on Save
  keeps `resolvedLinkedProblemId` meaningful only for an effective Fix event. Alternative: leave the
  id and ignore it downstream (rejected — stale state the commit path must defend against). Covered by
  AC-18. (Added while addressing plan-review Finding 7; recorded in §2 Save behaviour, AC-18, and the
  D-118 draft.)
- 2026-12-10: **The template §6 manual DB-wipe AC is omitted for the `extracted` nullability
  widening.** Reason: widening `EventReview.extracted` from `ExtractedEvent` to `ExtractedEvent | null`
  adds/removes no store or index and bumps no IndexedDB version; every existing record has a non-null
  `extracted` that stays valid under the wider type, and the runtime `isSchemaValid` check (D-101)
  inspects stores and indexes, not field shapes — so no device DB wipe is needed to test this phase
  (D-034). This departs from the template §6 rule that any change to a stored field's nullability adds
  a manual wipe AC. Alternative: add a no-op wipe AC to satisfy the rule literally (rejected — it would
  assert a wipe that is not required and mislead on-device testing). [requires approval: approved by
  Apoorva Gupta, 2026-12-10]

- 2026-12-10: **Save on the Edit screen is disabled until an editable value changes.** Reason: the
  build-plan Done-when ("Saving…returns the card to pending even if it was confirmed") does not qualify
  whether a change was made, which left the no-change case undefined — opening Edit on a confirmed card
  and tapping Save could silently return it to pending with no edit. Disabling Save until the user
  changes the event type, notes, or (on a Fix card) the problem linkage makes a no-change Save
  impossible, so a confirmed/dismissed card is never returned to pending just by opening and closing
  Edit. Alternative: leave Save always enabled and treat a no-change Save as a pending-return
  (rejected — surprises the user by un-confirming a card they only looked at). Resolved by human
  direction while addressing plan-review Finding 2; recorded in §2 Save behaviour and covered by AC-19.
  Within the build-plan scope for 8e-4a.

- 2026-12-10: **The problem-linkage and lesson-filing controls' in-modal visibility reacts to the
  type picker's current value, and the problem-linkage control pre-fills from
  `resolvedLinkedProblemId` on re-open.** Reason: the "effective type" inside an open Edit session is
  what the type picker currently shows, so the controls must appear/disappear as the picker changes,
  before Save — a two-session interpretation (change type → save → reopen to link) would leave the
  control's in-session behaviour untested; and re-opening a Fix card with an existing link must show
  that link selected so the user is not forced to re-pick it. Alternative: test only the saved
  effective type and ignore in-session transitions (rejected — leaves a visible UI behaviour
  uncovered and permits a confusing re-open that drops the existing selection). Covered by AC-20,
  AC-21, and AC-22. (Added while addressing plan-review Finding 1 and the pre-fill half of Finding 2;
  recorded in §2 problem-linkage/lesson-filing bullets.) Within the build-plan scope for 8e-4a.

- 2026-12-10: **A notes-only save on an already-linked Fix card preserves `resolvedLinkedProblemId`.**
  Reason: the Save clear-on-type-change rule applies only when the effective type leaves `fix`; when
  the type stays `fix` and the pre-filled problem is still selected, the link must survive a save that
  changed only the notes, or an edit to unrelated fields would silently drop the problem link and
  re-gate Confirm. Alternative: recompute `resolvedLinkedProblemId` only from an explicit new
  selection and null it otherwise (rejected — a notes edit would clear a valid link). Covered by
  AC-23; reflected in the D-118 draft. (Added while addressing plan-review Finding 2.) Within the
  build-plan scope for 8e-4a.

- 2026-12-10: **Re-linking a Fix card to a different open problem stores the newly selected id.**
  Reason: the Save rules so far covered clearing the link on a type change away from `fix` and
  preserving it on a notes-only edit, but left the natural correction path — opening a Fix card with
  problem A linked and choosing a different open problem B — unspecified. A Save implementation that
  always preserved the pre-filled link would pass every other AC yet silently ignore the user's new
  selection on-device. Save stores the picker's current selection, so changing A to B writes B's id.
  Alternative: treat the pre-filled link as fixed and require clearing the type to re-link (rejected —
  forces a contrived workaround for a common correction). Covered by AC-24; reflected in §2 Save
  behaviour and the D-118 draft. (Added while addressing plan-review Finding 1.) Within the build-plan
  scope for 8e-4a.

- 2026-12-10: **Phase 8e-4a ships as a single PR (no PR-unit split).** Reason: although the ACs span a
  data-layer type/predicate change (`lib/db.ts`, `cardState.ts`), the Edit UI (`EditEvent.tsx`,
  `SyncReview.tsx`), and a one-line prompt refinement (`requestBuilder.ts`), these pieces are the one
  "Edit Event screen" feature and are tightly coupled — the overlay helper and the Fix Confirm gate
  are exercised by the UI, and the prompt change is the only loosely coupled piece but is a single
  isolated edit plus its test. The human reviewed the plan-review's PR-unit-grouping finding and
  approved keeping the phase in a single reviewable PR. Alternative: split into data-layer / UI / prompt
  units (rejected — the overlay and gate are not independently meaningful without the UI that drives
  them, and the split would add review overhead without a coherence gain). Resolved by human direction
  while addressing plan-review Finding 2. Within the build-plan scope for 8e-4a.

Draft durable decision to add to `docs/DECISIONS.md` on merge:

> ### D-118 — Edit model: nullable `extracted`, the edits overlay, and the Fix Confirm gate
> **Type:** Technical
> **Status:** Current
> **Date:** 2026-12-09
> **Phase:** 8e-4a
> **Context:** The Edit Event screen lets the user change a reviewed event. Edits must be stored
> beside the AI's extraction, never overwriting it, so a confirmed-as-is card can be distinguished
> from a confirmed-after-edit one (D-041), and 8e-4c needs cards with no AI extraction at all.
> **Decision:** `EventReview.extracted` is `ExtractedEvent | null`. A card's effective values are
> `extracted` overlaid with `edits` (a `Partial<ExtractedEvent>`); an edited field wins, and when
> `extracted` is null the values come from `edits`. The effective-value helper and the Confirm-enable
> predicate live in `lib/review/cardState.ts`. `canConfirm` reads the effective event type; an
> effective `fix` event is not confirmable until it links a committed open problem
> (`resolvedLinkedProblemId !== null`), in addition to the existing crop+instance requirement.
> Problem linkage is stored in `resolvedLinkedProblemId` (a resolved `CropEvent` id), not in `edits`.
> When an edit changes the effective type away from `fix`, Save clears `resolvedLinkedProblemId` to
> null so no stale problem link is left on a non-fix card; when the type stays `fix` with the linked
> problem unchanged, Save preserves `resolvedLinkedProblemId`, and when the user selects a different
> open problem Save stores the new id (the link can be corrected). This extends the `canConfirm` contract of
> D-115 (which anticipated that later phases would extend, not replace, the predicates); D-115 stays
> Current for the predicate-location decision. Making `extracted` nullable adds/removes no store or
> index and needs no DB wipe (existing records are non-null and stay valid).
> **Alternatives:** Overwrite `extracted` on edit (rejected — loses the as-is vs. edited distinction,
> D-041); store the problem link as a label in `edits` (rejected — places a resolved id where a model
> label belongs, I-15); keep `extracted` non-null and model manual cards differently (rejected —
> duplicates the card shape for 8e-4c).
> **Consequences:** 8e-4c sets `extracted` null for manually added cards; 8e-5 derives the outcome
> value and the committed event from `extracted` + `edits`; 8e-4b adds crop editing that feeds the
> same overlay.

## 12. Outcomes & retrospective

Filled in at completion by the retro-writer.
