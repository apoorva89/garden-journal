# Exec plan: Photo data model and cover photo rederivation

Build plan: docs/BUILD_PLAN.md, phase 8e-6b
Approved: Human project owner via chat, 2026-12-31

Rules for this file:

- Sections 1 to 8 are the approved contract. Do not change them without an approved plan change (section 11).
- Sections 9 to 11 are living. Update them as work proceeds.
- Write "None" for any section with nothing to record. Do not invent entries.
- Checklists appear only in section 9.

## 1. Purpose

Remove the entry-level crop-type tagging of photos and replace the tag-based cover-photo lookup with reads scoped to a crop type or a single instance, derived from the photos that live on `CropEvent` records. This is the data-model groundwork for the instance-based review photo step (8e-6c). It changes the `lib/db.ts` schema (a store's field and index are removed, a `CropEvent.type` value is added, and a new read index is added), so the database is wiped before it runs (D-034). It touches `ARCHITECTURE.md` §3 (data model, denormalized fields, photo storage) and leaves §9 invariants intact. After this phase the crops grid, Crop Timeline header and instance cards show colour swatches for every crop/instance, because no event carries photos until 8e-6c's Done transaction populates them — this is correct and expected.

## 2. Scope

### In scope

- **Schema (`lib/db.ts`):**
  - Remove `EntryPhoto.cropTypeIds` (and `StoredEntryPhoto.cropTypeIds`; update `toStored`/`fromStored`).
  - Remove the `by-cropTypeId` `multiEntry` index on `entryPhotos` from both `GardenDBSchema` and `SCHEMA`.
  - Add `'photo'` to the `CropEvent.type` string union. `'photo'` is a storage-only event type; it is **not** added to `ExtractedEventSchema` (the AI never emits it).
  - Add an optional, immutable `cropTypeId` field to `CropEvent`, derived from the event's instance at create time, and a single-field `cropEvents` read index `by-cropTypeId` on it, to support the crop-type cover-photo read (D-1, D-137).
- **DB-layer reads (`lib/db.ts`):**
  - Rederive `getLatestPhotoByCropType(cropTypeId)`: find the crop type's `cropEvents`, order them newest-first by `date`, and return the first `EntryPhoto` (loaded by its id from `entryPhotos`) from the first event with a non-empty `photos` array, or `null`.
  - Add `getLatestPhotoByInstance(instanceId)`: walk the instance's `cropEvents` newest-first by `date` via the existing `by-cropInstanceId` index, and return the first `EntryPhoto` from a non-empty `photos` array, or `null`.
  - Remove `getLatestPhotoByCropTypeAndYear` (its only two callers are migrated to `getLatestPhotoByInstance`).
  - Any internal helper needed to load an `EntryPhoto` by its primary key is an implementation detail of the two functions above.
- **`createCropEvent` (`lib/db.ts`):** populate the new `cropTypeId` field by reading the event's `cropInstance` once and taking its `cropTypeId`, so events created through this function carry it (D-1 option a, D-137).
- **Remove "Tag crops" UI and dead tagging code:**
  - `app/(tabs)/journal/new/page.tsx` and `app/(tabs)/journal/entry/EntryDetail.tsx`: remove the crop-tag sheet trigger, the `CropTagSheet` usage, the "N tagged" badge, the `cropTypeIds` field on their local photo state, and the `cropTypeIds` argument passed to `createEntryPhoto`/`updateEntryPhoto`. The photo thumbnail no longer opens a tag sheet; the remove-photo control stays.
  - Delete `components/journal/CropTagSheet.tsx` once it has no importers.
- **Swap cover-photo call sites:** `app/crline/CropTimeline.tsx` and `app/(tabs)/crops/detail/CropDetail.tsx` call `getLatestPhotoByInstance(instance.id)` in place of `getLatestPhotoByCropTypeAndYear(...)`. `app/(tabs)/crops/page.tsx` keeps calling `getLatestPhotoByCropType(t.id)` (signature unchanged).
- **Docs:** `ARCHITECTURE.md` §3 and `docs/DECISIONS.md` updates listed in §3.

### Out of scope

- The review photo step, the instance photo picker, persisting photo assignments to `PendingExtraction`, the changed Done/commit transaction, and timeline display of `photo`-type events — all 8e-6c. This plan does **not** modify `commitReview` behaviour; any population of the new denormalized field by the Done transaction is 8e-6c's responsibility (see §11 D-1 and Q-1). A reviewer could assume committed events must carry photos now; they do not, because the photo step that assigns them does not exist yet.
- Timeline/season-summary handling of `photo` events — 8e-6c.
- Photo-only entry behaviour (Phase 13) and entry edit rules (12a).

## 3. Files

Grouped by layer. `[STOP-ASK]` marks stop-and-ask areas.

**lib/ (data layer)**
- `lib/db.ts` `[STOP-ASK: lib/db.ts schema and store change — requires DB wipe, D-034]`: remove `EntryPhoto.cropTypeIds`/`StoredEntryPhoto.cropTypeIds`, adjust `toStored`/`fromStored`; remove `entryPhotos` `by-cropTypeId` index; add `'photo'` to `CropEvent.type`; add the optional immutable `CropEvent.cropTypeId` field and the single-field `cropEvents` `by-cropTypeId` read index (D-1 option a, D-137); update `createCropEvent` to derive `cropTypeId` from the instance; rewrite `getLatestPhotoByCropType`; add `getLatestPhotoByInstance`; remove `getLatestPhotoByCropTypeAndYear`.

**components/**
- `components/journal/CropTagSheet.tsx`: deleted (dead after both call sites drop it).

**app/**
- `app/(tabs)/journal/new/page.tsx`: remove tag UI/state and `cropTypeIds`.
- `app/(tabs)/journal/entry/EntryDetail.tsx`: remove tag UI/state and `cropTypeIds`.
- `app/crline/CropTimeline.tsx`: swap to `getLatestPhotoByInstance(instance.id)`.
- `app/(tabs)/crops/detail/CropDetail.tsx`: swap to `getLatestPhotoByInstance(instance.id)`.
- `app/(tabs)/crops/page.tsx`: unchanged (consumer of `getLatestPhotoByCropType`; verify it still builds).

**tests/**
- `lib/__tests__/db.test.ts`: rewrite `getLatestPhotoByCropType` tests for the new path; remove `getLatestPhotoByCropTypeAndYear` tests; add `getLatestPhotoByInstance` tests; add a `createEntryPhoto`-stores-no-`cropTypeIds` test; add a `createCropEvent` test asserting `cropTypeId` is derived from the instance. Update every fixture that passes `cropTypeIds`.
- `lib/__tests__/schemaGuard.test.ts`: assert a DB opened from the new `SCHEMA` passes `isSchemaValid`, and that the `entryPhotos` `by-cropTypeId` index is gone and the new `cropEvents` `by-cropTypeId` index is present.
- `e2e/new-entry.spec.ts`: assert no "Tag crops" control on the new-entry screen.
- `e2e/entries.spec.ts`: assert no "Tag crops" control in the entry detail view.
- `e2e/crops.spec.ts`: assert the crops grid renders (colour swatches) without error; assert an instance card on the crop detail page renders the colour-swatch fallback for an instance with no photo-carrying events.
- `e2e/crop-timeline.spec.ts`: assert the Crop Timeline header renders the colour-swatch fallback for an instance with no photo-carrying events.

**docs/** (in the same PR, for explicit review)
- `docs/DECISIONS.md`: the implementer adds **D-137** (D-2) as a full entry at merge. The `D-###`/`8e-6a` placeholders in **D-046** and **D-074** were already corrected to **D-137** / **8e-6b** before plan approval by the orchestrator (build-plan 8e-6b pre-approval precondition), so the implementer does not re-do those two edits.
- `docs/ARCHITECTURE.md` §3: update the "Photo storage"/D-020 references that describe the removed `by-cropTypeId` tag index; add a denormalized-fields row for `CropEvent.cropTypeId` (set on create, immutable); note `'photo'` as a storage-only event type.

## 4. Acceptance criteria

Each criterion is covered by a test that asserts the observable outcome (the stored record or the rendered UI), written first and confirmed failing for the right reason.

| ID | Observable behaviour | Level | Test file and name |
| ---- | -------------------- | ----- | ------------------ |
| AC-1 | A DB opened from the new `SCHEMA` has no `entryPhotos` `by-cropTypeId` index and has the new `cropEvents` `by-cropTypeId` read index; `isSchemaValid(db)` returns `true`. | unit | `lib/__tests__/schemaGuard.test.ts` › "new schema drops entryPhotos by-cropTypeId, adds cropEvents by-cropTypeId read index, and passes isSchemaValid" |
| AC-2 | A `CropEvent` with `type: 'photo'` can be created and read back with that type. | unit | `lib/__tests__/db.test.ts` › "createCropEvent accepts type 'photo' and reads it back" |
| AC-3 | `getLatestPhotoByCropType` returns the `EntryPhoto` from the newest (by `date`) photo-carrying event across all of the crop type's instances, ignoring events with empty `photos` and other crop types' events. | unit | `lib/__tests__/db.test.ts` › "getLatestPhotoByCropType returns the newest photo-carrying event's photo across the crop type's instances" |
| AC-4 | `getLatestPhotoByCropType` returns `null` for a crop type whose events all have empty `photos` (and for an unknown crop type). | unit | `lib/__tests__/db.test.ts` › "getLatestPhotoByCropType returns null when no event carries a photo" |
| AC-5 | `getLatestPhotoByInstance` returns `null` for an instance with no photo-carrying `cropEvents`. | unit | `lib/__tests__/db.test.ts` › "getLatestPhotoByInstance returns null when the instance has no photo-carrying events" |
| AC-6 | `getLatestPhotoByInstance` returns the `EntryPhoto` from the newest (by `date`) photo-carrying event for that instance, ignoring other instances. | unit | `lib/__tests__/db.test.ts` › "getLatestPhotoByInstance returns the most recent photo for the instance" |
| AC-7 | `createEntryPhoto` stores a record with no `cropTypeIds` property; the stored record reads back without it. | unit | `lib/__tests__/db.test.ts` › "createEntryPhoto stores no cropTypeIds" |
| AC-8 | The new-entry screen shows no "Tag crops" control after adding a photo (no tag sheet opens, no "tagged" badge). | e2e | `e2e/new-entry.spec.ts` › "no crop-tagging control on the new-entry screen" |
| AC-9 | The entry detail view shows no "Tag crops" control for an entry's photo. | e2e | `e2e/entries.spec.ts` › "no crop-tagging control in entry detail" |
| AC-10 | The crops grid renders for crop types that have no photo-carrying events, showing the colour-swatch fallback and no error. | e2e | `e2e/crops.spec.ts` › "crops grid renders colour swatches when no cover photo exists" |
| AC-11 | The Crop Timeline header renders the colour-swatch fallback for an instance with no photo-carrying events. | e2e | `e2e/crop-timeline.spec.ts` › "timeline header shows colour swatch when the instance has no photo" |
| AC-12 | `createCropEvent` sets `cropTypeId` to the `cropTypeId` of the event's `cropInstance`, and the stored record reads back with it and is returned by the `cropEvents` `by-cropTypeId` index. | unit | `lib/__tests__/db.test.ts` › "createCropEvent derives cropTypeId from the instance" |
| AC-13 | An instance card on the crop detail page renders the colour-swatch fallback for an instance with no photo-carrying events. | e2e | `e2e/crops.spec.ts` › "detail page instance card shows colour swatch when the instance has no photo" |
| AC-M1 | After a DB wipe on each test device, the app opens to an empty state with no SchemaGuard block and the crops grid renders colour swatches. | manual | PR pending manual checks (DB wipe before testing; §6) |

Note: the migration of the two `getLatestPhotoByCropTypeAndYear` call sites to `getLatestPhotoByInstance` is verified observably by AC-11 (Timeline header) and AC-13 (CropDetail instance card); the data behaviour of the new function is covered by AC-5/AC-6.

**Single PR unit (rationale).** These ACs span four conceptual areas — the schema/derived-field change (AC-1, AC-2, AC-7, AC-12), the DB read functions (AC-3–AC-6), the "Tag crops" UI removal (AC-8, AC-9), and the cover-photo call-site swaps (AC-10, AC-11, AC-13) — but they are one tightly coupled change and are kept in a single PR (approved by the human). Removing the photo→crop-type tag is the root change: it forces `getLatestPhotoByCropType` to be rederived and `getLatestPhotoByCropTypeAndYear` to be replaced, which forces the two cover-photo call sites to swap, and the "Tag crops" UI is the user-facing half of the same tag removal. Splitting the units would leave an unbuildable intermediate state — e.g. the schema drops `cropTypeIds` while callers still reference it, or the reads are rederived while the UI still writes tags — so no sub-unit merges independently. The whole change is reviewed together against the single superseding decision (D-137).

## 5. Invariant check (ARCHITECTURE §9)

| Invariant | Touched | How it is held | Test or check |
| --------- | -------- | -------------- | ------------- |
| 6. No migration code. The `upgradeneeded` handler creates all stores from scratch, with no version checks. A startup `isSchemaValid` check detects when the local DB is missing a store or index; it is not a migration (D-101). If it fails, the app blocks on a wipe prompt before any data is read. | yes | The schema change is expressed only in `SCHEMA`/`GardenDBSchema`; no version bump, no migration branch. A DB wipe precedes on-device testing (D-034). `isSchemaValid` checks against the new `SCHEMA`. | AC-1; AC-M1 (manual DB wipe, §6) |
| 10. Queries use single-field indexes. Compound indexes may only enforce uniqueness (§3, D-134). | yes | The removed `entryPhotos` `by-cropTypeId` was single-field (`multiEntry`). The new `cropEvents` `by-cropTypeId` read index is single-field (on `CropEvent.cropTypeId`). No new compound index. | AC-1; AC-3/AC-4 |
| 11. Every create, update, and delete function in `lib/db.ts` returns the affected record (D-036). | yes | `createCropEvent` still returns the created record (now carrying the new field). The new/rewritten photo functions are reads, not CRUD, so the rule does not apply to them. | AC-2, AC-3 |
| 14. Nothing reaches `cropEvents`, `generalNotes`, or `CropType.lessons` until the user confirms that card. | no | This plan does not change the commit/confirm path; it only changes how photos are read and removes photo tagging. | Not changed |
| 17. `ExtractedEventSchema` is the single source for extraction types. Derive the tool schema and the TypeScript type from it; never write a second one. | no | `'photo'` is added to `CropEvent.type` (storage), **not** to `ExtractedEventSchema.eventType`. The extraction enum is unchanged; the model never emits `'photo'`. | `lib/ai/extractionSpec.ts` unchanged; typecheck |
| 21. Every modal dialog and sheet uses the shared `<Modal>` in `components/Modal.tsx`. It locks background scrolling while open and restores the original page position on close. SchemaGuard replaces the page and is exempt (D-123). | no | `CropTagSheet` (which used `<Modal>`) is deleted, not added to. No new dialog or sheet is introduced. | Removal only |

Adds a field derived from another field: **yes** (`CropEvent.cropTypeId` derived from the event's instance; D-1 option a, D-137). This field is set once at create (like `CropEvent.year`, D-026) and is immutable: a committed `CropEvent`'s `cropInstanceId` never changes (D-089) and an instance's `cropTypeId` never changes. There is therefore no source-edit cascade, so the "source change updates every dependent field" and "failed second write rolls back the first" tests do not apply; the field is covered instead by a create-time test (AC-12). The denormalized-fields table in `ARCHITECTURE.md` §3 is updated to record the field and its set-on-create rule.

No §9 invariant is changed. No stop-and-ask on invariants.

## 6. Dependencies and stop-and-ask triggers

- New packages: none.
- lib/db.ts schema or store changes: **yes [STOP-ASK]**. Affected store `entryPhotos`: the `cropTypeIds` field is removed and the `by-cropTypeId` index is removed. Affected store `cropEvents`: the `type` field gains the allowed value `'photo'`, a new optional `cropTypeId` field is added, and a new single-field `by-cropTypeId` read index is added on it (D-1 option a, D-137). There is no migration path (D-034, D-081). **Manual AC (device):** wipe the database on every test device before testing this phase; confirm the app opens to an empty state with no SchemaGuard block and the crops grid renders swatches (tracked as AC-M1 in the PR's pending manual checks).
- Service worker, manifest, or base path changes: none.
- AI provider behaviour or extraction spec changes: none. `'photo'` is not added to `ExtractedEventSchema`.
- Build plan edits: none. (The approved D-1 option a requires no build-plan change; it satisfies the build-plan mandate for a new cover-photo read index.)

## 7. Decisions needed before approval

None. D-1 and D-2 were resolved by the human and moved to §11.

## 8. Open questions

## 9. Progress
- 2026-12-31 17:14 PST — Reproduced six failing DB/schema tests and both Chromium tagging failures on the test-writer commit.
- 2026-12-31 17:15 PST — Implemented the schema, cover reads and journal UI removal. All 229 unit tests passed and typecheck succeeded.
- 2026-12-31 17:16 PST — Production static export and service worker build passed. Documented D-137 and the §3 storage changes. Started the complete local Playwright suite.
- 2026-12-31 17:26 PST — Commit for 8e-6b includes the DB, UI, D-137, pre-approval cross-references and plan. Production Playwright with UTC runner and browsers yielded 481 passes, one pass on retry and two existing calendar skips. AC-1–AC-13 passed. AC-M1 remains pending.
- 2026-12-31 17:35 PST — After merge eaaeb49, reproduced AC-10 on clean WebKit contexts in 10 of 20 production runs without retries. Replaced the test reload with Journal → Crops navigation.
- 2026-12-31 17:38 PST — Committed AC-10 setup correction in f55a06c. Production WebKit passed 30/30 repetitions. Full production Playwright passed 476 with two existing first-of-month skips, zero failures and retries disabled. Used temporary UTC browser and runner settings and cached serve. Clean-copy lint, source lint, typecheck, 229 unit tests, static export and service worker build passed.

## 10. Surprises & discoveries
- 2026-12-31 17:35 PST — Trace showed a route prefetch starting 8 ms before reload and a page error 7 ms after reload began. Resolved at 17:38 PST by remounting via the tabs. The stale tag and unfiltered page-error assertion remain intact.
- 2026-12-31 17:15 PST — Plain lint reported 33 errors in generated bundles under untracked `.flow` and `.serve`. Resolved for source verification at 17:16 PST. Lint passed with those directories excluded and plain npm run lint passed in a clean source copy. The original workspace still contains the generated files.
- 2026-12-31 17:16 PST — The CI-mode Playwright server could not launch because `serve` is unavailable. Switched to the configured local dev server without adding dependencies.
- 2026-12-31 17:19 PST — Local Playwright reported 472 passes, six production-only skips and four timeouts (new-entry date header and ordering in both engines). UTC is already January 1 while the local calendar is December 31. The tests select a UTC month beyond the local picker's limit. Rerunning in UTC without test changes. Located an existing npm-cached serve executable for production checks.
- 2026-12-31 17:26 PST — Resolved production server startup using cached serve. TZ alone left WebKit in 2026 while Node expected 2027. A temporary external config set browser timezoneId to UTC too. The existing first-day rule skipped feed ordering in both browsers. No test or project config edits.
- 2026-12-31 17:26 PST — AC-10 passed locally but intermittently captured WebKit prefetch access-control errors on production reload. The swatch rendered and the configured retry passed. Flagged for review without changing assertions.

## 11. Decision log

- 2026-12-31: `'photo'` is added to `CropEvent.type` only, never to `ExtractedEventSchema`. Reason: `'photo'` is a storage-only event created by the review photo step, never produced by the model; adding it to the extraction enum would break invariant 17's intent and let the model emit it. Alternatives: a separate photo-only store (rejected — 8e-6c needs photo events on the timeline alongside other events).
- 2026-12-31: `getLatestPhotoByInstance` uses the existing `cropEvents` `by-cropInstanceId` index (no new index for the instance-scoped read). Reason: the build-plan entry specifies this existing index for the instance read. Alternatives: none.
- 2026-12-31: **D-1 resolved — option (a).** The new cover-photo read index for `getLatestPhotoByCropType` is a single-field `cropEvents` `by-cropTypeId` index backed by a new optional, immutable `CropEvent.cropTypeId` field that `createCropEvent` derives from the event's instance (one read of `cropInstances`). `getLatestPhotoByCropType` becomes a single index query sorted newest-first by `date`. Reason: satisfies the build-plan mandate for a required new index, keeps the crops-grid read to one index lookup, uses a single-field index (invariant 10), and the derived field is immutable so it carries no cascade cost. In 8e-6b the field is populated only by `createCropEvent` and in unit tests; `commitReview` is untouched and populates it from 8e-6c (Q-1), consistent with "swatches until 8e-6c." Alternatives: option (b), an instance-hop using existing indexes with no new index/field — rejected because it contradicts the build-plan line "A new index to support this read path is required" and would require a human-only build-plan edit. Approved by the human.
- 2026-12-31: **Derived-field test exception.** The template's §5 rule for a new derived field requires two tests — one showing a source-field change cascades to every dependent field, one showing a failed second write rolls back the first. For `CropEvent.cropTypeId` neither applies: the field is set once at create and is immutable (an instance's `cropTypeId` never changes, and a committed `CropEvent`'s `cropInstanceId` never changes, D-089), so there is no source-edit cascade and no second write to roll back. It is a single create-time write from one source read, covered by AC-12 — the same pattern as `CropEvent.year` (D-026). Only AC-12 is added instead of the two template tests. Reason: the two tests exercise behaviour this field cannot exhibit. Alternatives: add no-op "tests" asserting immutability — rejected as they would assert nothing the create-time test does not already establish. This departs from the template's literal §5 requirement, so it needs approver confirmation. [requires approval: approved by human project owner via chat, 2026-12-31]
- 2026-12-31: **D-2 resolved — D-137.** The superseding decision is numbered **D-137** (highest existing is D-136): "Photos carry no crop-type tags; cover photos are read by walking events that carry photos, scoped to a crop type or a single instance; `'photo'` is a storage-only `CropEvent` type; the new single-field `cropEvents` `by-cropTypeId` read index (D-1) backs the crop-type read." It is marked Current, Phase 8e-6b, and supersedes D-046 and D-074. Per the build-plan 8e-6b pre-approval precondition, **D-046** and **D-074** in `docs/DECISIONS.md` have already been corrected before plan approval by the orchestrator — their `D-###` placeholders are now D-137 and the "8e-6a" attribution is now 8e-6b — so the implementer does not repeat those two edits; the implementer only adds the full **D-137** entry at merge. Reason: cross-phase interface/storage decision consumed by 8e-6c, so it needs a permanent D-entry, not only a §11 entry. Alternatives: none — the number follows the existing sequence. Approved by the human.
- 2026-12-31: The project owner approved moving both resolved items from §8 to §11 via chat. Scope and acceptance criteria are unchanged. Neither item requires a GitHub issue.
- 2026-12-31: **Q-1 resolved.** In 8e-6c, `commitReview` must populate `CropEvent.cropTypeId` alongside `photos` so `getLatestPhotoByCropType` can find committed events with photos. Until then the crops grid shows colour swatches.
- 2026-12-31: **Q-2 resolved.** Keep the existing fallback in `app/(tabs)/crops/page.tsx`. AC-10 covers the colour swatch shown when `getLatestPhotoByCropType` returns `null`. No loading or empty-state change is needed.
- 2026-12-31: Preserve exhaustive timeline labels for existing types and exclude `photo` at the type level. Adding a label would introduce a visible filter ahead of 8e-6c. Making every label optional would weaken existing checks.
- 2026-12-31: Share the two cover reads through one indexed helper to keep ordering and fallback consistent. Return null if the selected photo is missing instead of picking a different event. Explicitly copy photo fields at the storage boundary to avoid persisting extra caller fields through object spread.
- 2026-12-31: Leave the optional crop type undefined for a missing instance to preserve existing event creation behaviour instead of rejecting the write.

- 2026-12-31: Use tab navigation to remount the seeded grid in the same document. A hard reload interrupts production prefetches in WebKit. Tab navigation keeps the empty-state assertion and all page errors observable without waiting for network silence or filtering errors.

## 12. Outcomes & retrospective

(filled at completion by the retro-writer)
