# Exec plan: Instance model refactor

Build plan: docs/BUILD_PLAN.md, phase 8e-6a
Approved: User in chat, 2026-12-30

Rules for this file:

- Sections 1 to 8 are the approved contract. Do not change them without an approved plan change (section 11).
- Sections 9 to 11 are living. Update them as work proceeds.
- Write "None" for any section with nothing to record. Do not invent entries.
- Checklists appear only in section 9.

## 1. Purpose

This phase changes the `CropInstance` data model so every instance carries a required free-text
`label`, makes `variety` optional, and enforces at most one instance per crop type, label, variety and year.
It updates the two creation forms (`NewCropForm`, `InstanceQuickCreate`) and the four display sites
that currently read `instance.variety`. The point is to let a gardener grow the same variety twice
in one year (two beds, two sowings) and tell those instances apart by a human-chosen label, while
the database refuses silent duplicates. It touches `ARCHITECTURE.md` §3 (data model, index rules)
and §9 (invariant 10, single-field indexes — see §5). There is no migration path; the database is
wiped before this phase runs (D-034).

## 2. Scope

### In scope

**Approved revision for PR #199 (takes precedence over earlier descriptions).** Keep variety optional.
Persist a string `varietyKey` derived on every instance create and update from trimmed variety,
using the empty string for missing or blank variety. Preserve the absent optional variety field.
The index enforces uniqueness across crop type, trimmed label, variety key and year.
Display label plus variety when present on all four surfaces, with no empty separator.
Keep the existing duplicate message for absent variety and identify variety when supplied.
Keep timeline routing and event ownership keyed by instance ID.

- `lib/db.ts` schema: add required `label` to `CropInstance`; change `variety: string` to
  `variety?: string`; add a compound **unique** index `by-cropType-label-variety-year` on
  `['cropTypeId', 'label', 'varietyKey', 'year']`.
- `createCropInstance`: move the non-blank validation (from PR #178) off `variety` and onto `label`;
  trim `label`; build the record with the optional `variety`. The unique index makes `d.add` throw
  a `ConstraintError` on a duplicate; the function propagates it (it does not swallow or translate
  it).
- `NewCropForm`: `label` becomes the required field (drives `canSave`); `variety` becomes an
  optional second field. On a `ConstraintError`, show a readable message
  ("You already have a <crop> labeled '<label>' for <year>") and do not navigate away.
- `InstanceQuickCreate`: `label` required, `variety` optional. On a `ConstraintError`, show the same
  readable message, leave the review card unresolved, and keep the modal/picker open (do not call
  `onCreated`, do not close the flow, do not lose card state).
- Display updates: show label plus optional variety in `SyncReview.tsx` (two sites),
  `CropDetail.tsx` (one site), and `CropTimeline.tsx` (one site, removing the `instance.variety &&`
  guard since `label` is always present).
- Docs (same PR, approval-gated — see §5/§6): amend `ARCHITECTURE.md` §9 invariant 10 and §3 index
  rule to permit a compound index used solely for uniqueness; update the two §4 sync-pipeline
  sentences that describe the review card and picker as showing an instance's "variety" to say
  "label and optional variety" (since the display sites now read `instance.label`), and the matching two `D-131` phrases
  that likewise describe the card and picker as showing an instance's "variety" (picker "by variety,
  year and source"; card "resolved instance's variety and year"); add `D-134`; mark `D-037` as
  refined by `D-134`.

### Out of scope

- Any change to `EntryPhoto.cropTypeIds`, the `by-cropTypeId` photo index, or the "Tag crops" UI —
  that is 8e-6b, even though the superseded text on `D-046`/`D-074` says "8e-6a" (see §8 Q-1).
- The `'photo'` `CropEvent` type, the review photo step, and photo assignment — 8e-6b and 8e-6c.
- Editing or backfilling the `nursery_pickup` prefill so that `label` is pre-populated from the
  extraction: the extraction schema has no `label` field, so `label` has no prefill source and is
  entered by the user (see §8 Q-2). The existing `variety`/`nurseryName` prefill is unchanged.
- Any change to querying by crop type, year, or source — multi-dimension reads keep the D-037
  single-index-plus-in-memory-filter pattern; the new compound index is for uniqueness only.

## 3. Files

Grouped by layer. A file in a stop-and-ask area is marked [STOP-ASK].

- `docs/BUILD_PLAN.md`: align 8e-6a with the approved D-134 amendment. Retain #195.
- Update D-134, D-131, architecture (including derived key maintenance), and relevant tests below.

### lib/

- `lib/db.ts` [STOP-ASK]: change the `CropInstance` interface (`label: string`, `variety?: string`);
  widen `IndexSpec.keyPath` to `string | string[]`; add the `by-cropType-label-variety-year` compound unique
  index to `SCHEMA.cropInstances.indexes` and to the `GardenDBSchema['cropInstances'].indexes`
  type; move the non-blank check in `createCropInstance` from `variety` to `label` and build the
  record with the optional `variety`. Schema change — DB wipe required (§6).

### components/

- `components/crops/InstanceQuickCreate.tsx`: `label` required input + optional `variety` input;
  `canSave`/submit guard keyed on `label`; catch `ConstraintError` and show the readable message
  while keeping the modal open and the card unresolved.

### app/

- `app/(tabs)/crops/new/NewCropForm.tsx`: `label` required input + optional `variety` input;
  `canSave` keyed on `label`; `ConstraintError` → readable message, no navigation.
- `app/(tabs)/journal/sync/SyncReview.tsx`: two display sites, show label plus optional variety
  (the selected-instance line and the picker list). The `nursery_pickup` `variety` prefill passed to
  `InstanceQuickCreate` is unchanged.
- `app/(tabs)/crops/detail/CropDetail.tsx`: one display site, show label plus optional variety.
- `app/crline/CropTimeline.tsx`: one display site, show label plus optional variety, removing
  the `instance.variety &&` guard.

### tests/

- `lib/__tests__/resolveInstances.test.ts` and `lib/__tests__/sync.test.ts`: add required labels
  to the one resolution fixture and two sync fixtures flagged by TypeScript. Preserve all assertions.
- `lib/__tests__/db.test.ts`: update the existing "throws when variety is blank/whitespace" and
  "trims variety" `createCropInstance` cases to target `label`; add the label-only create case and
  the compound-uniqueness cases. All other fixtures that build an instance gain a `label`.
- `lib/__tests__/schemaGuard.test.ts`: add an assertion that a fresh DB has the
  `by-cropType-label-variety-year` compound unique index on `cropInstances`.

### e2e/

- `e2e/input-font-size.spec.ts`: fill the required label in the crop creation setup for the
  CropDetail lessons textarea test. Preserve the minimum font size assertion.
- `e2e/new-crop.spec.ts`: label required / variety optional / duplicate-label constraint message.
- `e2e/sync-review.spec.ts`: `InstanceQuickCreate` label required / variety optional; constraint
  message leaves the card unresolved and the modal open; label shown on the card and picker list.
  Semantic rewrites, not just fixture `label` additions: the shared `create()` helper (around
  lines 90–103) fills only `variety` before clicking Create, so `label` now drives `canSave` and the
  helper must fill a `label` for Create to be enabled; the `choose()` helper (around lines 85–88)
  locates picker rows by `instance.variety` and must locate by `instance.label` once the picker shows
  labels. Any fixture carrying `variety` with no `label` gains a `label` to type-check.
- `e2e/sync.spec.ts`: more than incidental. Several existing tests gate `InstanceQuickCreate`'s
  Create button on `variety` and must be rewritten to gate on `label`, which now drives the disabled
  state:
  - "InstanceQuickCreate create button is disabled when variety is blank and enabled after filling
    it" (around line 1464) — rewritten to assert the gate is on `label`.
  - "the notice opens InstanceQuickCreate prefilled with crop and year, and with nursery name and
    variety for a nursery pickup" (around line 1369) — its "Variety is pre-filled so Create should be
    enabled" assertion is now false (`label` opens empty, so Create is disabled); rewritten so Create
    is disabled until a `label` is typed. This is the nursery-prefill happy path (AC-12).
  - "creating the instance clears the notice…" (around line 1381) and "retrying a failed review link
    uses the already-created instance" (around line 1406) — both fill only `variety` via
    `getByLabel(/variety/i).fill(...)` then click Create, so they must also fill a `label` first.

  The `CropInstance` fixtures in this file that carry `variety` with no `label` (e.g.
  `tomatoInstance` and its derivatives) gain a `label`, because `label: string` becomes required on
  the interface and these fixtures would otherwise fail to type-check.
- `e2e/crops.spec.ts`: `CropDetail` instance card shows the label.
- `e2e/crop-timeline.spec.ts`: `CropTimeline` header shows the label.

### docs/ (same PR, approval-gated — see §5, §6)

- `docs/ARCHITECTURE.md`: amend §9 invariant 10 and the §3 "All indexes are single-field" rule to
  permit a compound index that enforces a uniqueness constraint. Also update §4 (sync pipeline),
  which currently says the auto-selected card shows "its variety and year" and that the gardener
  "chooses by variety, year and source"; after this phase the card and picker show `instance.label`,
  so those two sentences read "label, optional variety and year" and "chooses by label, optional variety, year and source". (Source
  remains display context only, D-131.)
- `docs/DECISIONS.md`: update `D-131`'s two display-behaviour phrases ("a picker listing each
  instance by variety, year and source" → "by label, optional variety, year and source"; "the card displays that
  resolved instance's variety and year" → "label, optional variety and year") so they match the display sites now
  reading `instance.label`. D-131's decision — the picker, source-as-context, the auto-select rule —
  is unchanged; only the stale "variety" wording is refined. Add `D-134`; annotate `D-037` as refined
  by `D-134`.

## 4. Acceptance criteria

Each criterion is a test case. Write the test first and confirm it fails for the right reason.

| ID    | Observable behaviour | Level | Test file and name |
| ----- | -------------------- | ----- | ------------------ |
| AC-1  | A fresh DB opened from `SCHEMA` has a `by-cropType-label-variety-year` index on `cropInstances` whose `keyPath` is `['cropTypeId','label','varietyKey','year']` and whose `unique` flag is true; `isSchemaValid` returns true. | unit | `lib/__tests__/schemaGuard.test.ts` › "cropInstances has a unique compound by-cropType-label-variety-year index" |
| AC-2  | `createCropInstance` with a `label` and no `variety` saves and `getCropInstanceById` reads it back with the trimmed `label` and `variety` undefined. | unit | `lib/__tests__/db.test.ts` › "createCropInstance saves with only a label and no variety" |
| AC-3 | Reject exact duplicates with ConstraintError, including absent vs blank variety. Allow each of crop, label, variety and year to differ independently. Verify updates recompute the key and reject collisions. | unit | db.test.ts |
| AC-4  | `createCropInstance` rejects with "Label is required" when `label` is empty or whitespace-only; a `label` with surrounding whitespace is trimmed before storage. | unit | `lib/__tests__/db.test.ts` › "createCropInstance requires a non-blank label" |
| AC-5  | On `NewCropForm`, Save is disabled until `label` is non-blank and stays enabled with `variety` empty; saving with a label and no variety stores an instance whose `label` is set and `variety` is absent. | e2e | `e2e/new-crop.spec.ts` › "label is required and variety is optional" |
| AC-6  | On `NewCropForm`, saving a second instance with the same crop type, label, variety and year shows the message "You already have a <crop> labeled '<label>' for <year>" and the screen stays on New Crop (no navigation to the detail page). | e2e | `e2e/new-crop.spec.ts` › "duplicate crop/label/variety/year shows a readable message and does not navigate" |
| AC-7  | In the review, `InstanceQuickCreate`'s Create button is disabled while `label` is blank or whitespace-only and stays enabled with `variety` empty; submitting with a non-blank label and no variety creates an instance whose `label` is set and `variety` is absent. | e2e | `e2e/sync.spec.ts` › "InstanceQuickCreate create button is gated on label and variety is optional" |
| AC-8  | In the review, with an instance already present for the card's crop/label/variety/year, submitting `InstanceQuickCreate` with that same label and variety shows the readable duplicate message, leaves the card's Confirm disabled (card unresolved), and leaves the quick-create modal open. | e2e | `e2e/sync-review.spec.ts` › "quick-create duplicate label keeps the card unresolved and the modal open" |
| AC-9  | A review card with a resolved instance, and the instance picker, each display the instance `label` and optional variety. | e2e | `e2e/sync-review.spec.ts` › "review card and picker show the instance label" |
| AC-10 | A crop type's instance card on the crop detail page shows the instance `label` and optional variety. | e2e | `e2e/crops.spec.ts` › "instance card shows the label" |
| AC-11 | The Crop Timeline header shows the instance `label` and optional variety. | e2e | `e2e/crop-timeline.spec.ts` › "timeline header shows the label" |
| AC-12 | In the review, opening `InstanceQuickCreate` from a `nursery_pickup` notice pre-fills `variety` and `nurseryName` from the extraction while `label` opens empty and Create is disabled; after a non-blank `label` is typed Create enables, and submitting creates an instance with both the typed `label` and the pre-filled `variety` (and `nurseryName`) set and resolves the card (Confirm enabled). | e2e | `e2e/sync.spec.ts` › "nursery-pickup quick-create pre-fills variety and nursery name but gates Create on an empty label" |
| AC-13 | On a test device, the local database is wiped (Settings → Wipe local database) before testing; the app reopens past the schema guard (`isSchemaValid` passes) with the new store shape. | manual | On-device, installed home-screen app (D-079). Listed pending in the PR. |
| AC-14 | Create Sungold and Roma with the same crop, label, optional variety and year. Verify distinct IDs, independent timeline events, unambiguous detail cards, timeline headers, picker and resolved card. Verify missing variety renders cleanly. | unit and e2e | db and approved display suites |

## 5. Invariant check (ARCHITECTURE §9)

| Invariant | Touched | How it is held | Test or check |
| --------- | ------- | -------------- | ------------- |
| 10. All indexes are single-field (§3). | yes | **This invariant is amended, not merely held — approved (see §11, D-134).** The phase adds one compound index `by-cropType-label-variety-year` used *solely* to enforce uniqueness, never to query. Multi-dimension reads keep the D-037 single-index-plus-in-memory-filter pattern. Invariant 10 and §3's "All indexes are single-field" rule are reworded to permit a compound index when it enforces a uniqueness constraint. | AC-1 asserts the compound unique index exists; a reviewer confirms the amended invariant text in `ARCHITECTURE.md`. |
| 6. No migration code. The `upgradeneeded` handler creates all stores from scratch, with no version checks. A startup `isSchemaValid` check detects when the local DB is missing a store or index; it is not a migration (D-101). If it fails, the app blocks on a wipe prompt before any data is read. | yes | The schema change adds a field and an index with no upgrade/version logic; the local DB is wiped before the phase (D-034). `isSchemaValid` already checks index names and now covers the new index. | AC-1 (fresh DB valid); AC-13 (manual on-device wipe). |
| 11. Every create, update, and delete function in `lib/db.ts` returns the affected record (D-036). | yes | `createCropInstance` still returns the created `CropInstance`; the signature is unchanged aside from the record shape. | AC-2 reads the returned/stored record. |
| 1. Dependencies run one way: `app/` → `components/` → `lib/`. `lib/` never imports from `components/` or `app/`, and `components/` never imports from `app/`. | no | The phase edits files in all three layers but adds no cross-layer import: `lib/db.ts` defines the type and `createCropInstance`; `components/crops/InstanceQuickCreate.tsx` and the `app/` forms and display sites import downward from `lib/` only. | Existing layering; no change. Reviewer confirms no new upward import. |
| 2. Only `lib/db.ts` touches IndexedDB. | no | Forms call `createCropInstance`; no component or page opens IndexedDB directly. | Existing layering; no change. |
| 21. Every modal dialog and sheet uses the shared `<Modal>` in `components/Modal.tsx`. It locks background scrolling while open and restores the original page position on close. SchemaGuard replaces the page and is exempt (D-123). | yes | `InstanceQuickCreate` already renders inside `<Modal>`; the added `label`/`variety` fields and the constraint-error message are inside that modal, so its existing scroll-lock behaviour is preserved. `NewCropForm` is a full screen, not a modal, and its error renders inline (existing `saveError` pattern). No new overlay or custom backdrop is introduced. | Reviewer check; existing `modal.test.ts` unaffected. |
| 22. All `<input>`, `<select>`, and `<textarea>` elements must render at ≥ 16 px (1 rem). Never apply `text-sm`, `text-xs`, or any arbitrary size below `1rem` directly to these elements — iOS Safari auto-zooms the viewport on focus and does not restore it on blur. Use `text-base` or larger. `app/globals.css` sets a `@layer base` fallback for elements without an explicit size class, but explicit Tailwind utilities override it, so the rule must be followed in source. | yes | The new `label` and `variety` inputs reuse the existing `text-base` input classes in both forms; no `text-sm`/`text-xs` or sub-`1rem` size is applied to any input. | Reviewer check; `e2e/input-font-size.spec.ts` covers the surfaces. |

Derived field: recompute varietyKey on every instance write. Document this in ARCHITECTURE §3.

## 6. Dependencies and stop-and-ask triggers

- New packages: none.
- `lib/db.ts` schema or store changes: **yes [STOP-ASK].** Store `cropInstances`: field `variety`
  changes from required `string` to optional `string?`; new required field `label: string`; new
  compound unique index `by-cropType-label-variety-year` on `['cropTypeId','label','varietyKey','year']`. No store added
  or removed. This changes what a stored field can hold (nullability) and adds an index, so there is
  no migration path: a DB wipe on every test device is required before testing (D-034, D-081) —
  captured as AC-13.
- Service worker, manifest, or base path changes: none.
- AI provider behaviour or extraction spec changes: none. The extraction schema's `variety` field
  (D-095) is untouched; it is distinct from `CropInstance.variety`.
- Build plan edits: align 8e-6a with the approved revision and retain #195.

Approval-gated items beyond the schema change: amending ARCHITECTURE §9 invariant 10 (a §9
invariant change is a stop-and-ask) and refining D-037. The user approved both under D-134 in §11.

## 7. Decisions needed before approval

None. The scope decision (label/variety split plus a compound unique index) is fixed by the build
plan entry for 8e-6a. The user approved the invariant 10 amendment and the D-037 refinement
under D-134 in §11. `D-134` is also the durable
cross-phase D-entry for the new `CropInstance` shape that 8e-6b/8e-6c and 9a read (`instance.label`).

## 8. Open questions

None. Q-1 resolved as D-135 (issue #195); Q-2 resolved as D-136 (issue #196).


## 9. Progress

**§9 must remain empty until implementation begins. Plan-writers and plan-reviewers must not add,
pre-fill, or edit any entry. Only the implementer may add entries, starting at step 3.**

Checklist, mandatory. Timestamped in UTC. Record the failing-test step as well as the passing step,
so the order of work is visible.

- [x] 2026-12-31 00:54 UTC — Confirmed six failing DB/schema cases and eight failing Chromium acceptance tests before implementation.

- [x] 2026-12-31 00:55 UTC — Implemented schema, creation forms and displays locally. Updated lessons setup and distinct planting fixtures. Unit run passed 224/226 including AC-1–4. Stopped on missing fixture scope during typecheck.

- [x] 2026-12-31 00:57 UTC — Added labels to the three approved fixtures with assertions unchanged. Typecheck and all 226 unit tests passed. Updated the index rules and review display wording.

- [x] 2026-12-31 00:58 UTC — Committed implementation and fixture updates as e74103e. Source lint and production build including service worker passed.

- [x] 2026-12-31 01:00 UTC — Bare lint passed with generated copies temporarily moved aside and then restored. Local Playwright passed 462 tests and the production export passed the other six. AC-1–12 verified. AC-13 remains pending on device.
- [x] 2026-12-31 01:00 UTC — Recorded the architecture, decisions, approved #195 handoff and execution history in the documentation commit.

- [x] 2026-12-31 20:22 UTC — Reproduced #199 on fresh databases. Three unit and seven Chromium cases failed before source changes. Committed the regression tests in da76060.
- [x] 2026-12-31 20:23 UTC — Derived the stored variety key on create and update, updated duplicate messages and four displays, and aligned D-131, D-134, architecture and 8e-6a. All 227 unit tests and the static and service worker builds passed.
- [x] 2026-12-31 20:27 UTC — Typecheck and lint passed with only generated .serve and .flow/*-serve-* exports excluded from lint. Production Playwright passed 237 Chromium and 237 WebKit tests. AC-13 remains pending on the installed app.

- [x] 2026-12-31 20:30 UTC — Addressed #199 non-blocking feedback. Renamed the caught exception and recorded D-136. Kept label normalization in the database layer. Lint with generated exports excluded, typecheck, 227 unit tests, 20 focused browser tests and both builds passed. AC-13 remains pending.

- [x] 2026-12-31 — Reviewer A round 1 at 83660a8: APPROVED. Non-blocking: variable shadow in `InstanceQuickCreate` catch block (A1); label trim responsibility at db layer (A2).
- [x] 2026-12-31 — Reviewer B round 1 at 83660a8: initial BLOCKING on four items (DatePicker changes, D-044 reversal, deleted e2e tests, geocode changes) based on a local diff that included changes from other PRs merged into the branch. Reviewer B issued a corrected report using GitHub base 39d9fbf; all four blocking items fell away. APPROVED with one non-blocking: D-136 missing from DECISIONS.md.
- [x] 2026-12-31 — Human review at 83660a8: items 1–3 tracked as issues #206, #182, #207. Items 4–5 (variety on displays; variety in uniqueness) left as open questions.
- [x] 2026-12-31 — Human approved scope revision: variety participates in uniqueness (4-field index), variety shown alongside label on all four surfaces, D-134 amended. Committed in c97e278.
- [x] 2026-12-31 20:22 UTC — Fix round 1: da76060 (reproduction tests) + 77d3aec (fix). Three unit and seven Chromium cases reproduced the defect before source changes. 227 unit, 237 Chromium, 237 WebKit, and production build passed.
- [x] 2026-12-31 20:30 UTC — Fix round 2 at 2b6f7a6: renamed catch variable to `cause` (A1), added D-136 to DECISIONS.md (B1), declined label-trim change (A2). Lint, typecheck, 227 unit, 20 focused browser tests, and both builds passed.
- [x] 2026-12-31 — Reviewer A round 2 at 2b6f7a6: APPROVED. Confirmed TDD commit order, complete AC-1–AC-12 and AC-14 coverage, error-message consistency, no weakened or deleted tests.
- [x] 2026-12-31 — Reviewer B round 2 at 2b6f7a6 (pinned to GitHub base 8eeee37): APPROVED. Non-blocking: D-135 absent from DECISIONS.md; D-136 omitted from PR "Doc changes" section; varietyKey runtime type gap.
- [x] 2026-12-31 — Fix round 3: no source or documentation changes. D-135 (B NB1 round 2) closed — phase coordination note, stays in exec plan. varietyKey gap (A NB6, B NB3) closed — harmless. D-136 PR-body omission (B NB2) already corrected.
- [x] 2026-12-31 — Human APPROVED at 2b6f7a6. All manual checks including AC-13 (on-device DB wipe and schema-guard startup) confirmed on 2026-12-31.

## 10. Surprises & discoveries

During #199 verification the production static server exited with signal 9 twice under four workers. Chromium had completed. Restarted WebKit in five groups with two workers and a fresh server per group.

Bare lint found 32 errors, all in generated exports under .flow/185-serve-988431b and .serve. Resolved by excluding only those two generated copies for lint.

Two crop-linking fixtures reused the same label and year for both plantings. Resolved by giving the second planting a distinct label without changing assertions.

Resolved (scope approval): The three fixtures flagged at 2026-12-31 00:55 UTC lacked labels
(TS2741/TS2345). Both sync cases threw while trimming undefined. See §11 for approval.

The production build passed. CI-mode Playwright could not start because serve was unavailable (exit 127). Resolved using local configuration for development tests and cached serve on PATH for production-only tests.

Reviewer B round 1 raised four blocking items based on a local diff that included changes from other PRs merged into the branch. Resolved 2026-12-31: Reviewer B corrected the report using the GitHub base SHA (39d9fbf); all four items were from the polluted diff and did not appear in the PR.

Scope revision mid-review (variety participating in uniqueness, variety on all four display surfaces) required an additional fix round after initial CI-green implementation. Resolved 2026-12-31 at 77d3aec.

## 11. Decision log

- 2026-12-31 — Error variable renamed `cause` in `InstanceQuickCreate` catch block (A1 non-blocking, 2b6f7a6). Reviewer A identified the shadow with component-level `error` state as a readability issue; renamed without behavioral change.

- 2026-12-31 — Label trimming responsibility unchanged (A2 non-blocking). Both creation forms pass untrimmed labels to `createCropInstance`, which trims before storage. Declined: single-authoritative-trim at the db layer is intentional per D-134; both duplicate messages derive trimmed labels separately and consistently.

- 2026-12-31 — D-135 not added to `docs/DECISIONS.md` (B NB1 raised in rounds 1 and 2). D-135 is a phase coordination note appropriate to exec plan §11; the correction belongs in the 8e-6b plan alongside the actual decision it defers to.

- 2026-12-31 — `varietyKey` runtime-type gap not addressed (A NB6, B NB3). `createCropInstance` and `updateCropInstance` are declared `Promise<CropInstance>` but return the stored record including `varietyKey`. Closed without change: no caller depends on the returned field, the store type explicitly includes it, and invariant 11 is satisfied.

- 2026-12-31 — User approved revising D-134 and §§1–8 on PR #199. A bed can contain multiple
  varieties of one crop in one year. Include normalized variety in uniqueness and show it with the label.
  Missing varieties must still participate in the index. This supersedes the three-field rule below.
  #182, #206 and #207 remain separate.

- 2026-12-31 — Used the cached serve executable for the six production-only checks because the dev server does not register the service worker. This avoided installing a dependency or changing Playwright configuration.

- 2026-12-30 — The user approved expanding §3 to add missing labels in
  `lib/__tests__/resolveInstances.test.ts:22` and `lib/__tests__/sync.test.ts:437,467`.
  Preserve existing assertions and the required-label contract.

- 2026-12-31 — Omit blank variety fields instead of storing empty strings to preserve absence. Use South bed for second plantings in the two crop-linking tests because repeating North bed would test duplicate rejection instead of successful linking.

- 2026-12-30 — The user approved adding `e2e/input-font-size.spec.ts` to §3 in chat.
  The lessons textarea test currently fills only the variety and would be unable to save the
  crop once a label is required. This approval covers the setup change only.

- 2026-12-30: **D-134 (draft) — `CropInstance` requires `label`, `variety` optional, uniqueness by
  (`cropTypeId`, `label`, `year`).** `CropInstance` becomes `{ ...; label: string; variety?: string }`.
  `createCropInstance` validates and trims `label` (the non-blank check from PR #178 moves off
  `variety`), and builds the record with the optional `variety`. A compound index
  `by-cropType-label-year` on `['cropTypeId','label','year']` with `unique: true` enforces one
  instance per crop type, label and year; `createCropInstance` propagates the resulting
  `ConstraintError`, which the forms translate into a readable message. The compound index is used
  only to enforce uniqueness, never to query — multi-dimension reads keep D-037's
  single-index-plus-in-memory-filter pattern. **ARCHITECTURE §9 invariant 10 ("All indexes are
  single-field") and the matching §3 rule are reworded to permit a compound index when, and only
  when, it enforces a uniqueness constraint; D-037 ("No compound indexes") is refined accordingly.**
  No migration — the DB is wiped before the phase runs (D-034).
  Reason: a gardener can legitimately grow the same variety twice in one year, so variety cannot be
  the identifier; a user-chosen label plus a database-level uniqueness guard prevents silent
  duplicates that previously showed up only as a confusing instance list. A compound unique index is
  the only way IndexedDB enforces multi-field uniqueness atomically; enforcing it in app code would
  race across the save path.
  Alternatives: keep `variety` required and unique per crop/year (rejected — forbids a real
  gardening case); enforce uniqueness in app code with a read-before-write (rejected — not atomic,
  and adds a read to the save path); a synthetic single-field key concatenating the three values
  (rejected — opaque, and still a second indexed field with no query use).
  [approved by the user in chat, 2026-12-30]
- 2026-12-30: **D-135: `D-046`/`D-074` phase-label correction deferred to 8e-6b.** 8e-6a does not
  supersede `D-046` or `D-074` and leaves both entries unchanged; the "8e-6a" superseded-by
  attributions and the `D-###` placeholders stay as they are for this phase. Before 8e-6b exec plan
  approval, when the superseding decision number is assigned, both entries are updated to attribute
  crop-type tag removal to 8e-6b and to replace their `D-###` placeholders. A handoff requirement to
  that effect was added to the 8e-6b entry in `docs/BUILD_PLAN.md` so the 8e-6b plan-writer makes the
  correction; see issue #195. Reason: the correction belongs in the PR that actually removes photo
  crop-type tags, where the real `D-###` is assigned and the phase label is set correctly in one
  place; 8e-6a touches no photo code and nothing in it depends on the fix. Because the plan-writer's
  instructions do not require reading closed issues or prior exec plans, the handoff is carried in the
  build plan entry rather than left implicit. Alternatives considered: fix the phase label now in the
  8e-6a PR (rejected — pulls an out-of-scope photo-decision edit into an instance-model-only PR and
  still leaves a dangling placeholder); assign the superseding D-entry now (rejected — premature, the
  superseding decision is not made or built until 8e-6b).
  [approved by the user in chat, 2026-12-30]
- 2026-12-30: **D-136: `nursery_pickup` quick-create `label` opens empty; no prefill seeding.** On a
  `nursery_pickup` review card, `InstanceQuickCreate` keeps pre-filling `variety` and `nurseryName`
  from the extraction, but `label` opens empty and required, with Create disabled until the user
  types a non-blank value (AC-12). `label` is not seeded from any extracted value. Reason: the
  extraction schema has no `label` field, and `label`'s purpose (D-134) is a human-chosen
  disambiguator that lets two plantings of the same variety coexist; seeding it from `variety` or
  `nurseryName` would duplicate a value already shown in its own field and silently create a
  uniqueness key the user did not choose, defeating the disambiguation role. A convenience prefill can
  be revisited later if entering `label` on nursery pickups proves tedious; it needs no decision now.
  Alternatives considered: seed `label` from the extracted `variety` (rejected — redundant and
  undermines telling apart two instances that share a variety); seed from `nurseryName` (rejected —
  provenance is not identity and is already captured in `nurseryName`).
  [approved by the user in chat, 2026-12-30]

## 12. Outcomes & retrospective

### What was delivered

Required `label` on `CropInstance`, optional `variety`, and a compound unique index on (`cropTypeId`, `label`, `varietyKey`, `year`) with `varietyKey` derived from trimmed variety (`''` for absent or blank). Variety was included in uniqueness after a human-approved scope revision mid-review; all four display surfaces show label plus optional variety. Duplicate messages identify variety when present. `createCropInstance` propagates `ConstraintError`; both creation forms catch it with a readable message. D-134 and D-136 added to `docs/DECISIONS.md`; D-037 and D-131 refined; `ARCHITECTURE.md` §3 and §9 invariant 10 updated. 227 unit tests, 237 Chromium, 237 WebKit, and the production build including service worker passed. AC-13 confirmed on-device on 2026-12-31. CI `deploy` and `test` gates passed at HEAD.

### Deviations from plan

The scope revision mid-review (human approved 2026-12-31) changed D-134 from a 3-field (`cropTypeId`, `label`, `year`) to a 4-field (`cropTypeId`, `label`, `varietyKey`, `year`) unique index and required updating all four display surfaces and both duplicate messages to include variety. This added a fix round (da76060 + 77d3aec), documentation updates, and AC-14 and to D-131, D-134, and architecture. Two crop-linking fixtures received distinct labels (second planting used south bed) to satisfy the expanded uniqueness constraint without changing assertions; this is noted in the PR body.

### What went well

- TDD was clean: failing-test commit `7b3c10b` preceded the implementation commit `e74103e` by ten minutes; reproduction tests `da76060` preceded the fix `77d3aec`.
- Reviewer B recognized their first-round BLOCKING report was based on a stale diff and issued a corrected report quickly using the GitHub base SHA, without requiring a full re-review cycle.
- Both reviewers cleared all blocking items in a single second round with no blocking findings.
- Human on-device testing confirmed all manual checks including AC-13 on 2026-12-31.
- CI passed on the first attempt for the final head SHA (`2b6f7a6`).

### What was harder than expected

- Local `main` lagged behind GitHub. Step 4b used `origin/main` to exclude eight unrelated files. Reviewer B independently compared against local `main` in Step 6 and flagged changes from #188 and #191. Pinning the GitHub base cleared those findings. Later reviews excluded the unrelated #205 workflow update.
- Scope revision mid-review (variety in uniqueness, variety on displays) required a full additional fix round after initial CI-green implementation, covering four display surface changes, two duplicate message changes, and documentation updates across D-131, D-134, architecture, and the exec plan.

### Process changes

No `PROCESS IMPROVEMENT` entries appear in `.flow/orchestration-breaks.md` for this run.

Observation: Reviewer B followed the named local base and flagged #188 and #191 even though the supplied diff was correct. Pinning the GitHub base SHA cleared all four findings. Consider updating Steps 5–6 in `docs/flow/RUNBOOK.md` to supply the verified GitHub base SHA for each reviewer’s own diff and check that the supplied files match the PR.

### Workflow evidence

**Reviewer findings**

- A1 (variable shadow in `InstanceQuickCreate` catch block): non-blocking. Fixed in `2b6f7a6` by renaming `error` → `cause`. **VERIFIED** via fix round 2 report.
- A2 (label trim responsibility at db layer): non-blocking. Declined — single-authoritative-trim in `lib/db.ts` is intentional per D-134. **VERIFIED** via fix round 2 report.
- B round 1 four blocking items (DatePicker, D-044 reversal, e2e test deletion, geocode): based on stale diff. All fell away in Reviewer B corrected report using GitHub base 39d9fbf. **VERIFIED** via corrected PR comment (sha=83660a80).
- B round 1 NB1 (D-136 missing from DECISIONS.md): non-blocking. Added in `2b6f7a6`. **VERIFIED** via fix round 2 report.
- B round 2 NB1 (D-135 absent from DECISIONS.md): non-blocking. Closed without change — phase coordination note stays in §11. **VERIFIED** via fix round 3 report.
- A NB6 + B NB3 (varietyKey runtime type gap): non-blocking, raised by both. Closed without change — harmless, no caller reads the returned field, store type is explicit. **VERIFIED** via fix round 3 report.
- B round 2 NB2 (D-136 omitted from PR "Doc changes" section): already corrected before the report. **VERIFIED** via fix round 3 report.

**Human calls**

- Reviewer B submitted BLOCKING based on a stale diff. Orchestrator (2026-12-31T01:13:29Z log entry) authorized rerunning B with the pinned GitHub base SHA. Changed direction from accepting the BLOCKING verdict to requiring a corrected diff-base. Outcome: corrected report changed verdict to APPROVED; all four blocking items fell away.
- Human review items 4–5 were left as open questions, then resolved as scope approval: include variety in uniqueness (4-field index) and show variety on all four surfaces. Changed direction from the approved 3-field index to a 4-field variety-aware index. Outcome: scope revision commit c97e278, additional fix round (da76060 + 77d3aec), AC-14 extended.
- Human confirmed all manual checks including AC-13 on 2026-12-31, superseding prior pending status. **VERIFIED** via task instruction.

**Pre-merge manual testing**

- AC-13 (on-device DB wipe and schema-guard startup): listed pending at PR open; confirmed by human on 2026-12-31. All other visual and functional manual checks (new crop fields, duplicate message, quick-create nursery prefill, review card labels, instance picker navigation, Crop Detail instance cards, Timeline navigation, Sungold/Roma independent timelines, duplicate with/without variety, installed iPhone layout) also confirmed on 2026-12-31. **VERIFIED** via human review comment and task instruction.

**Verification coverage**

- WebKit initial run: static server exited with signal 9 during four-worker run (§10). Rerun in five groups with two workers; 237 WebKit tests passed. **INFERRED** as infrastructure flakiness, not a test failure.
- Lint: 32 errors from generated exports under `.flow/` and `.serve/` (§10). Excluded two generated copies; CI and both reviewer rounds passed after exclusion.
- CI `deploy` and `test` gates: both passed at `2b6f7a6` per supplied CI results. **VERIFIED**.

**Improvements and follow-through**

1. Stale-main reviewer diff mitigation (`docs/flow/RUNBOOK.md` Steps 5–6 note): **proposed**. Not yet exercised in a later phase.
