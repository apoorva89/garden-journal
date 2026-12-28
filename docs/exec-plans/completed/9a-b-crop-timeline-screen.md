# Exec plan: Crop Timeline screen

Build plan: docs/BUILD_PLAN.md, phase 9a-b
Approved: 2026-12-27, user (proceed to Step 4a with Codex)

Rules for this file:

- Sections 1 to 8 are the approved contract. Do not change them without an approved plan change (section 11).
- Sections 9 to 11 are living. Update them as work proceeds.
- Write "None" for any section with nothing to record. Do not invent entries.
- Checklists appear only in section 9.

## 1. Purpose

Build the Crop Timeline screen for a single crop instance: a read-only view at `/crline`
showing the instance's header, a season summary of planting and harvest dates, a month
strip, the committed events oldest-to-newest with a type filter, an empty state, and the
crop's "For next season" lessons. The entry point already exists in
`app/(tabs)/crops/detail/CropDetail.tsx` (the yearly-instance cards link to
`/crline?cropTypeId=…&instanceId=…`). This phase touches `ARCHITECTURE.md` §2 (a new
`lib/` module) and §3 (reads only; no writes), and adds a new decision `D-130` to
`docs/DECISIONS.md` (§11) refining D-129. It implements D-129's season-summary
display ruling, as refined by §11 D-1 and D-2 and recorded durably as D-130 (the planting layout is selected by the
instance's required `source.type`; the two harvest boxes always render with `—` for a
missing date; origin boxes are omitted when their event is absent; the summary is hidden
only when the instance has zero events), and the Timeline portion of D-012 (the three-tab
structure is not built; see §2 Out of scope).

## 2. Scope

### In scope

- A new route `/crline` (`app/crline/page.tsx` + client component) reading `cropTypeId`
  and `instanceId` from query params. Redirects to `/crops` when either record is missing,
  matching the `CropDetail` pattern.
- **Header:** crop name as `h1`; `{year} · {variety}` subtitle; cover photo via
  `getLatestPhotoByCropTypeAndYear(cropTypeId, instance.year)` with a colour placeholder
  fallback (same deterministic palette approach as `CropDetail`). When `variety` is an empty
  string (it is typed `string` but may be `""`; `InstanceQuickCreate` stores
  `varietyValue.trim()` and the variety input is optional), the subtitle shows the year alone
  with no trailing ` · ` separator.
- **Season summary** (a new pure function `lib/timeline/seasonSummary.ts` plus its
  rendering): up to four stat boxes computed from the instance's `source` and its events
  sorted by date, per D-129 as refined by §11 D-1 and D-2. The function takes the
  instance's `source` (`CropInstance['source']`) and its `CropEvent[]`; the caller
  (`CropTimeline`) passes both. The planting layout is selected by `source.type` (D-2):
  `seed` → `Sowed`, then `Transplanted` if a transplant event exists; `nursery` →
  `Picked up`, then `Transplanted` only if its date differs from the pickup date (D-129).
  Event presence never overrides `source.type`, and there is no unknown fallback
  (`source.type` is required and only ever `seed` or `nursery`). Origin boxes
  (Sowed/Picked up/Transplanted) are omitted when their event is absent. The two harvest
  boxes (`First harvest`, `Last harvest`) always render whenever the summary shows (D-1),
  using `—` for a missing date: a single harvest shows its date as `First harvest` and `—`
  as `Last harvest`; with no harvest events both show `—`. The summary is hidden only when
  the instance has zero events. Choosing boxes never filters the event list — every
  committed event still appears in the timeline (D-2). The "no planting event" case renders
  with the first box omitted and **no interactive element** (the "Add planting date" CTA is
  9a-c).
- **Month strip:** display-only strip spanning the first-to-last event month, minimum three
  months. Suppressed in the empty state — with zero events there is no span to compute (§11,
  2026-12-27 month-strip entry).
- **Event list:** `getEventsByInstance(instanceId)`, sorted oldest to newest. Events for
  other instances never appear.
- **Event cards:** row 1 = type badge + date; row 2 = notes (2-line truncated, hidden when
  empty); conditional row — Problem events show a right-aligned Resolved/Open chip from the
  stored `resolved` flag; Treatment events show the linked problem's name (its `notes`, read
  via `getCropEventById(linkedProblemId)`) or a muted "Unlinked" when `linkedProblemId` is
  null.
- **Filter:** single-select over the event list — "All" (default) or one specific event
  type. Selecting a type shows only events of that type. When the selected type has no
  matching events for the instance, the event-list region shows a filtered-empty message that
  is distinct from the base empty state's "No events yet…" message; the header, season
  summary, month strip, filter control, and "For next season" section all remain present
  (they key off the instance's total event count, which is non-zero, not the filtered subset).
- **Empty state** (no events): season summary, month strip, and filter suppressed; message
  "No events yet. Events appear after you sync and review a journal entry."; header and "For
  next season" still render.
- **"For next season" section:** the crop type's `lessons` (from `getCropTypeById`),
  read-only.
- `ARCHITECTURE.md` §2 gains a row for `lib/timeline/seasonSummary.ts`.

### Out of scope

- **"Add planting date" CTA** in the season summary (9a-c, issue #159). The "no planting
  event" case shows the first box omitted with no interactive element until 9a-c lands.
- **Instance picker / source→type suggestion** in the review flow (9a-c, issue #159).
- **Issues tab** and the Problem/Treatment thread grouping (9b). Only a single-type filter
  is built here; threading is 9b.
- **Care tab** (Phase 11) and the three-tab structure of D-012 — not built in this phase;
  the Issues-tab approach is revisited before 9b.
- **Treatment link editing** on the timeline (9a-1, D-121). Treatments are displayed only.
- **"Save as lesson"** on timeline events (D-018).
- **Any data write.** This screen is read-only; no schema change, no DB write, no network.
- **Timeline weather** (D-128): no weather is shown on event cards.
- Migrating the cover-photo read to `CropEvent.photos` (deferred to after 8e-6, issue #155).

## 3. Files

All files belong to one PR unit (one coherent read-only screen). No `lib/db.ts`,
`package.json`, or config changes.

### lib/

- `lib/timeline/seasonSummary.ts` [new] — pure function computing the season-summary box
  list from the instance's `source` (`CropInstance['source']`) and a `CropEvent[]`. Both
  are passed in by the caller; the input type contains everything the function needs (it
  resolves nothing itself). No DB or network access. Requires a new row in
  `ARCHITECTURE.md §2` (listed below). Not part of a named pipeline section, so no further
  `ARCHITECTURE.md` prose is needed.

### app/

- `app/crline/page.tsx` [new] — `Suspense` wrapper around the client component (matches
  `app/(tabs)/crops/detail/page.tsx`).
- `app/crline/CropTimeline.tsx` [new] — the screen client component. Reads via
  `getCropTypeById`, `getCropInstanceById`, `getLatestPhotoByCropTypeAndYear`,
  `getEventsByInstance`, and `getCropEventById` (for Treatment linked-problem names). Passes
  the fetched instance's `source` and events into `seasonSummary`. The event
  card, month strip, and filter control are implemented either as local components inside
  this file or as co-located sub-component files under `app/crline/`, at the implementer's
  discretion. If extracted, the candidate files are `app/crline/EventCard.tsx`,
  `app/crline/MonthStrip.tsx`, and `app/crline/FilterControl.tsx` [new, optional]; any other
  new file under `app/crline/` is out of scope. If any new filter sheet/dialog is introduced
  it must use the shared `<Modal>` (§5).

  Note: the build-plan read list named `getCropType`; the actual `lib/db.ts` export is
  `getCropTypeById`. `getCropEventById` is added to the read list to render the Treatment
  linked-problem name, which is in scope; it is an existing read, no new DB function.

### tests/

- `lib/__tests__/seasonSummary.test.ts` [new] — unit tests for the season-summary logic.

### e2e/

- `e2e/crop-timeline.spec.ts` [new] — Playwright spec. Seeds `cropTypes`, `cropInstances`,
  and `cropEvents` directly through `indexedDB` in `page.evaluate`, following the `seedDb`
  pattern in `e2e/sync.spec.ts`. Most scenarios open `/crline` by URL, but AC-18 renders the
  Crop Type (Crop Detail) screen and activates the yearly-instance card link to assert the
  navigation into `/crline`, and AC-19 opens `/crline` with an unresolvable param to assert
  the redirect to `/crops`.

### docs/

- `docs/ARCHITECTURE.md` — add a `lib/timeline/seasonSummary.ts` row to the §2 `lib/` table.
  No invariant change.
- `docs/DECISIONS.md` — add a new entry **D-130** (drafted in §11) refining D-129's
  season-summary display ruling with the harvest-box-always-render rule (D-1) and the
  `source.type`-selects-layout rule (D-2). D-129 is preserved, not reversed or renumbered.

## 4. Acceptance criteria

Each criterion is a test case. Write the test first and confirm it fails for the right
reason.

The season-summary rules follow D-129 as refined by §11 D-1 and D-2:

- The planting layout is selected by `CropInstance.source.type` (D-2): `seed` → `Sowed`,
  then `Transplanted` if a transplant event exists; `nursery` → `Picked up`, then
  `Transplanted` only if its date differs from the pickup date. Event presence never
  overrides `source.type`; there is no unknown fallback.
- Origin boxes (Sowed/Picked up/Transplanted) are omitted when their event is absent.
- The two harvest boxes always render whenever the summary shows (D-1): `First harvest` is
  the earliest `harvest` date, `Last harvest` the latest; a missing date shows `—` (a
  single harvest → `Last harvest` is `—`; no harvests → both `—`).
- The summary is hidden only when the instance has zero events.

| ID    | Observable behaviour | Level | Test file and name |
| ----- | -------------------- | ----- | ------------------ |
| AC-1  | source `nursery`; `nursery_pickup` and `transplanted` on the **same** date, plus two harvests → boxes are `Picked up`, `First harvest`, `Last harvest` (no Transplanted box), with the pickup date and the earliest/latest harvest dates. | unit | `seasonSummary.test.ts` › `same-day pickup and transplant omits the Transplanted box` |
| AC-2  | source `nursery`; `nursery_pickup` and `transplanted` on **different** dates, plus two harvests → boxes are `Picked up`, `Transplanted`, `First harvest`, `Last harvest` with the respective dates. | unit | `seasonSummary.test.ts` › `different-day pickup and transplant shows the Transplanted box` |
| AC-3  | source `seed`; `sown` present (plus a later `transplanted` and two harvests) → boxes are `Sowed`, `Transplanted`, `First harvest`, `Last harvest`; with no `transplanted`, the Transplanted box is absent. | unit | `seasonSummary.test.ts` › `from-seed shows Sowed then optional Transplanted` |
| AC-4  | No planting event, for either source: source `seed` with `sown`/`transplanted` absent but two harvests → origin box omitted, boxes are `First harvest`, `Last harvest` with their dates; source `nursery` with `nursery_pickup`/`transplanted` absent but two harvests → `Picked up` box omitted, boxes are `First harvest`, `Last harvest` with their dates. | unit | `seasonSummary.test.ts` › `no planting event omits the origin box for either source` |
| AC-5  | Empty event list → the function returns no boxes (summary suppressed). | unit | `seasonSummary.test.ts` › `no events returns an empty summary` |
| AC-6  | (D-1) Events present; a single `harvest` event → `First harvest` shows its date and `Last harvest` shows `—`; a `seed`-source instance with a `sown` event and no `harvest` events → the `Sowed` origin box renders and both `First harvest` and `Last harvest` show `—`. | unit | `seasonSummary.test.ts` › `harvest boxes always render with — for missing harvest dates` |
| AC-7  | (D-2) `source.type` selects the layout regardless of which planting events exist: source `seed` with a `nursery_pickup` event but no `sown` → the seed layout's origin box is absent (no `Sowed` box, because no `sown` event exists) and no `Picked up` box appears; source `nursery` with a `sown` event but no `nursery_pickup` → the nursery layout's origin box is absent (no `Picked up` box, because no `nursery_pickup` event exists) and no `Sowed` box appears. | unit | `seasonSummary.test.ts` › `source type selects the layout regardless of which planting events exist` |
| AC-8  | Opening `/crline` for an instance lists that instance's events oldest-to-newest; events belonging to another instance of the same crop type do not appear; a planting event that does not match the instance's `source.type` layout (e.g. a `nursery_pickup` on a seed instance) still appears in the event list (D-2). | e2e | `crop-timeline.spec.ts` › `lists only the instance's events, oldest to newest` |
| AC-9  | For an instance with a non-empty variety, the header shows the crop name as a heading and `{year} · {variety}` as subtitle; for an instance whose `variety` is `""`, the subtitle shows the year alone with no trailing ` · ` separator; the cover-photo region renders (image when a year-matched tagged photo exists, placeholder otherwise). | e2e | `crop-timeline.spec.ts` › `header shows crop name, year and variety, and year alone when variety is empty` |
| AC-10 | A Problem event card shows a Resolved chip when `resolved` is true and an Open chip when false; a Treatment card shows its linked problem's notes text when linked and a muted "Unlinked" when not; a card with notes shows the notes text and a card with empty notes shows no notes text. | e2e | `crop-timeline.spec.ts` › `event cards show status chip, linked problem, and notes` |
| AC-11 | Selecting a specific event type in the filter shows only events of that type; selecting "All" shows every event again. | e2e | `crop-timeline.spec.ts` › `filter narrows the list to one type and back to all` |
| AC-12 | With no events for the instance: the "No events yet…" message is shown, the season summary, month strip, and filter control are absent, and the header and "For next season" section are still present. | e2e | `crop-timeline.spec.ts` › `empty state hides summary, month strip, and filter but keeps header and lessons` |
| AC-13 | The "For next season" section lists the crop type's lessons. | e2e | `crop-timeline.spec.ts` › `for next season lists the crop lessons` |
| AC-14 | For an instance whose events span a single month, the month strip renders at least three month labels; for events spanning more than three months it renders every month from the first to the last event month. | e2e | `crop-timeline.spec.ts` › `month strip spans first-to-last with a minimum of three months` |
| AC-15 | For an instance with events but no planting event, the season summary shows no element with the accessible name/text "Add planting date" and the omitted first box is not an interactive element (no button/link in its place). | e2e | `crop-timeline.spec.ts` › `no Add planting date CTA when no planting event` |
| AC-16 | Both a linked Treatment (shows the problem name) and an unlinked Treatment (shows "Unlinked") committed for the instance appear in the event list. | e2e | `crop-timeline.spec.ts` › `linked and unlinked treatments both appear` |
| AC-17 | Notes longer than two lines are visually truncated to two lines on the installed app; the month strip and season-summary boxes render legibly; the cover photo displays. | manual | On-device (installed home-screen app): verify 2-line note truncation, month-strip layout, season-summary boxes, and cover photo rendering. |
| AC-18 | Rendering the Crop Type (Crop Detail) screen and activating the yearly-instance card (the `/crline?cropTypeId=…&instanceId=…` link in `CropDetail.tsx:185`) navigates to the Crop Timeline for that instance, which then lists that instance's events oldest-to-newest. | e2e | `crop-timeline.spec.ts` › `opening an instance from the Crop Type screen shows its events oldest to newest` |
| AC-19 | Opening `/crline` with query params whose `cropTypeId` or `instanceId` does not resolve to a stored record redirects to `/crops` (matching the `CropDetail` pattern). | e2e | `crop-timeline.spec.ts` › `redirects to /crops when either record is missing` |
| AC-20 | For an instance that has events, selecting a type for which it has zero events shows a filtered-empty message distinct from the base "No events yet…" message, while the header, season summary, month strip, filter control, and "For next season" section all remain present; selecting "All" restores the full list. | e2e | `crop-timeline.spec.ts` › `filtering to a type with no matching events shows a filtered-empty message and keeps the summary` |

## 5. Invariant check (ARCHITECTURE §9)

| Invariant | Touched | How it is held | Test or check |
| --------- | ------- | -------------- | ------------- |
| 1. Dependencies run one way: `app/` → `components/` → `lib/`. `lib/` never imports from `components/` or `app/`, and `components/` never imports from `app/`. | yes | `lib/timeline/seasonSummary.ts` is a pure function importing only the `CropEvent` and `CropInstance` types from `lib/db.ts`. `app/crline/` imports from `lib/` and `components/`. | Lint + typecheck; code review. |
| 2. Only `lib/db.ts` touches IndexedDB. | yes | The screen reads exclusively through `lib/db.ts` functions; `seasonSummary.ts` takes an already-fetched `source` and `CropEvent[]`. | Code review; unit test passes plain values. |
| 5. All writes go to IndexedDB first. Save paths make no network calls. | no | This phase performs no writes and no network calls. | — |
| 13. Weather and AI calls happen only in the sync orchestrator, started by the user, never at save. | no | No weather or AI calls. | — |
| 21. Every modal dialog and sheet uses the shared `<Modal>` in `components/Modal.tsx`. It locks background scrolling while open and restores the original page position on close. SchemaGuard replaces the page and is exempt (D-123). | maybe | If the filter is implemented as a bottom sheet or dialog it uses `<Modal>`; an inline segmented/dropdown control is not a modal and is exempt. | Code review of the filter control. |

Adds a field derived from another field: no. The season summary is computed in memory at
render time and never stored.

No invariant in §9 is changed by this phase.

## 6. Dependencies and stop-and-ask triggers

- New packages: none.
- `lib/db.ts` schema or store changes: none. Reads only.
- Service worker, manifest, or base path changes: none. `/crline` is a client route in the
  static export, reached by `useSearchParams`, exactly like `/crops/detail`; it needs no
  precache or navigation-denylist change.
- AI provider behaviour or extraction spec changes: none.
- Build plan edits: none.

## 7. Decisions needed before approval

None. D-1 and D-2 are resolved by the human; see §11.

## 8. Open questions

None.

## 9. Progress

- 2026-12-27 19:06 PST — Confirmed all seven unit failures (missing function) and AC-8 (zero cards). Implemented the summary and passed all seven tests.
- 2026-12-27 19:07 PST — Added the read-only screen, architecture row and D-130. Started full local checks.
- 2026-12-27 19:08 PST — Committed b01bdfc. Lint, typecheck and all 214 unit tests passed.
- 2026-12-27 19:10 PST — Final verification and plan log commit. Playwright passed 366 development checks. Both production-only registration checks ran against the successful static export and service worker build alongside the timeline suite (28 passed). AC-17 awaits installed-app verification.

- 2026-12-28 — Reproduced A1 and B1 on fresh databases in Chromium and WebKit (12dd5a4), corrected Treatment labels (8c02193), and covered mismatched IDs and read failures (ed8f70f). All 32 production timeline checks passed. Installed-app checks remain separate.

- 2026-12-28 — Both new checks failed in Chromium and WebKit (16d4dbb). Excluded Lesson from filter options, added a persistent loading and completion status, and documented the failed-read mock. Lint, typecheck, 214 unit tests, build and 382 production browser checks passed. AC-19 under worker control still awaits a scope decision (#173).

- 2026-12-28 (before 20:41Z UTC) — Reviewer A round 1 (171940be): APPROVED. All 20 ACs verified; TDD order confirmed. Non-blocking: (A1) missing linked problem mislabelled "Unlinked" rather than a distinct unavailable label; (A2) mismatched crop–instance ID redirect branch untested; (A3) failed-read alert has no automated coverage.
- 2026-12-28 (before 20:41Z UTC) — Reviewer B round 1 (171940be): APPROVED. Non-blocking: (B1) linked problem with empty notes displays "Unlinked" (empty string falsy); (B2) redundant sort in `loadTimeline` vs. `seasonSummary` (reviewer stated no action needed).
- 2026-12-28 — Human manual verification completed in a Safari browser tab. Navigation, header, season summary (all seed/nursery/harvest permutations), month strip, event cards, filter, empty state, and "For next season" section all checked. Service-worker routing deviation noted: unresolvable params land on /journal instead of /crops.
- 2026-12-28 — Human Safari follow-up: month strip March–October confirmed legible without horizontal scrolling; overall contrast verified.
- 2026-12-28 (after 3a6aec3, before 21:00Z UTC) — Reviewer A round 2 (3a6aec3): APPROVED. Confirmed A1/B1 fix credibility via pre-fix source trace, TDD ordering, diagnostic removal from suite, and seed-data isolation. Non-blocking: AC-19 deviation under production service-worker control noted; fix requires out-of-scope worker changes.
- 2026-12-28 (after 3a6aec3, before 21:00Z UTC) — Reviewer B round 2 (3a6aec3): APPROVED. Non-blocking: (B1) `lesson` offered in event-type filter despite lesson events never appearing in the event list; (B2) IDB prototype mock approach undocumented; (B3) loading state has no accessible ARIA announcement.
- 2026-12-28 21:24Z UTC — Human scope decision: AC-19 deviation (unresolvable params land on /journal instead of /crops under production service-worker control) accepted for this PR; deferred to issue #173. No routing or service-worker changes requested on this branch.
- 2026-12-28 (after 22e11c7) — Reviewer A round 3 (22e11c7): BLOCKING. Sole finding: AC-19 not satisfied on the production/PWA path. B1/B3/treatment fixes and TDD evidence confirmed.
- 2026-12-28 (after 22e11c7) — Reviewer B round 3 (22e11c7): APPROVED. Non-blocking: fix-cycle tests outside the AC table; seedDb widened with pepper crop; AC-19 deviation noted for human merge decision.
- 2026-12-28 21:26Z UTC — Human authorized bypass of three-approval gate. Reviewer A BLOCKING solely on the AC-19 deviation already deferred to #173; Reviewer B and human APPROVED. Proceeding to retro.
- 2026-12-28 — CI: deploy passed (8s); test passed (14m 36s, 382 e2e + 214 unit).

## 10. Surprises & discoveries

- 2026-12-28 — The Safari invalid-URL report reproduces in Chromium and WebKit with a controlling production worker. Both expected /crops/ and received /journal/. The existing AC-19 test passes before worker control. The precache ignores id and _rsc, while timeline URLs contain cropTypeId and instanceId. The root navigation fallback can therefore run before the timeline mounts. Worker changes require separate approval under §6.
- Diagnostic commit 36dedfe contains the production-only reproduction. Keep the probe here pending worker scope approval. To repeat, append it to e2e/crop-timeline.spec.ts and run against the served production export.

```ts
test('controlled navigation to missing timeline records redirects to crops', async ({ page }) => {
  await seedDb(page, season)
  await page.waitForFunction(() => Boolean(navigator.serviceWorker.controller), null, { timeout: 10000 })
  await page.goto(url('missing'))
  await expect(page).toHaveURL(`${BASE}/crops/`)
})
```

- 2026-12-28 — AC-19 routing deviation resolved by human scope decision: `router.replace('/crops')` intercepted by the production service-worker navigation fallback, landing on /journal. Accepted for this PR; deferred to issue #173 for a worker-scope fix. Resolved 2026-12-28.

## 11. Decision log

- 2026-12-28 — Keep the complete badge label map, but offer only instance event types in the filter. Confirmed lessons are stored on the crop and shown separately.

- 2026-12-28 — Reserve Unlinked for null IDs per §2. Show Problem unavailable for a missing record and Problem · No notes for a present record with blank notes. Keep sorting inside the pure summary so unsorted inputs remain supported.

- 2026-12-27 (Q-1 resolved): [Issue #155](https://github.com/apoorva89/garden-journal/issues/155)
  settled the cover-photo read for 9a. Keep `getLatestPhotoByCropTypeAndYear` for this
  phase. Revisit instance-level event photos after 8e-6. D-128 covers weather only.

- 2026-12-27 (D-1, resolved by human): When the instance has any events, always render both
  harvest boxes (`First harvest`, `Last harvest`), showing `—` for a missing date — a single
  harvest renders as `First harvest` with `Last harvest` = `—`, and no harvest events renders
  both as `—`. Origin boxes (Sowed/Picked up/Transplanted), by contrast, are omitted when
  their event is absent ("omit missing origin dates"), which preserves D-129's "with no
  planting event, show only the two harvest boxes". The summary is suppressed only when the
  instance has zero events. Reason: harvest boxes are the season's headline dates and should
  stay visually stable; a `—` reads clearly as "not yet". Alternatives: option (a) — show
  harvest boxes only when ≥1/≥2 harvest events and suppress the summary when the computed box
  set is empty — rejected by the human in favour of stable harvest boxes.
- 2026-12-27 (D-2, resolved by human): Select the season-summary planting layout from the
  required `CropInstance.source.type` — `seed` → Sowed/Transplanted layout, `nursery` →
  Picked up/Transplanted layout. Event presence never chooses the layout (no event
  precedence) and there is no unknown fallback, because `source.type` is a required field
  with only `seed`/`nursery`. Planting events that do not match the chosen layout are still
  retained in the timeline event list; only the summary's origin box is affected. This fixes
  the `seasonSummary` input: the function takes the instance's `source` as well as its
  `CropEvent[]`. Reason: `source` is the instance's recorded origin and is a more reliable
  signal than a possibly-stray event. Alternatives: option (a)/(b) event-precedence rules —
  rejected in favour of the explicit `source.type`.
- 2026-12-27 (D-130 drafted, refining D-129): The season-summary display refinements made in
  9a-b (the D-1 harvest-box rule and the D-2 `source.type`-selects-layout rule) are recorded
  durably as a new D-entry **D-130**, not left in this §11 alone, because they are user-visible
  display decisions that fill gaps in D-129 and that 9a-c will interact with (the instance
  picker / source→type suggestion keys off `source.type`). D-129 as written is silent on how the
  two harvest boxes render when an instance has planting events but zero or one harvest events;
  D-130 closes that gap. D-129 is preserved, not reversed or renumbered (D-129 is a 9a-a
  decision; D-130 refines it). This supersedes the earlier §11 position that no new D-entry was
  needed. The `seasonSummary.ts` function signature (now `source` + `CropEvent[]`) remains an
  internal implementation detail captured by D-130's Consequences, not a separate cross-phase
  interface decision. Reason: durable product decisions must reach `docs/DECISIONS.md`, not live
  only in a §11 that moves to `completed/`. Alternatives: amend D-129 in place — rejected to keep
  the 9a-a entry intact and record the 9a-b refinement as its own dated decision; leave it in §11
  only — rejected, future readers (9a-c, 9b) would have to find the completed exec plan. Draft
  D-130 for `docs/DECISIONS.md`:

  > ### D-130 — Crop Timeline season-summary harvest boxes and layout selection
  > **Type:** Product
  > **Status:** Current
  > **Date:** 2026-12-27
  > **Phase:** 9a-b
  > **Context:** D-129 defines the season-summary boxes but is silent on (a) how the two harvest
  > boxes render when an instance has planting events but zero or one harvest events, and (b) what
  > selects the planting layout when events are missing or do not match the recorded origin.
  > **Decision:** When an instance has any events, always render both harvest boxes (`First
  > harvest`, `Last harvest`), using `—` for a missing date: a single harvest shows its date as
  > `First harvest` and `—` as `Last harvest`; no harvest events shows both as `—`. Origin boxes
  > (Sowed/Picked up/Transplanted) are still omitted when their event is absent. The summary is
  > hidden only when the instance has zero events. Select the planting layout from the required
  > `CropInstance.source.type` — `seed` → Sowed/Transplanted, `nursery` → Picked up/Transplanted —
  > never from event presence, with no unknown fallback. Planting events that do not match the
  > chosen layout still appear in the timeline event list; only the summary's origin box is
  > affected.
  > **Alternatives:** Show harvest boxes only when ≥1/≥2 harvest events and suppress the summary
  > when the box set is empty — rejected in favour of stable headline dates. Choose the layout from
  > event precedence — rejected; `source.type` is the instance's recorded origin and more reliable
  > than a possibly-stray event.
  > **Consequences:** `lib/timeline/seasonSummary.ts` takes the instance's `source` and its
  > `CropEvent[]`. D-129 remains the source of the box definitions; D-130 only refines the
  > harvest-box rendering and the layout selection.
- 2026-12-27 (month-strip empty state): The month strip is suppressed in the empty state along
  with the season summary and filter. Reason: the strip spans the first-to-last event month, so
  with zero events there is no span to compute; rendering a default window would show a strip
  with nothing to anchor it, inconsistent with the empty-state intent that the only content below
  the header is the "No events yet…" message and "For next season". Alternatives: render a
  default three-month window — rejected as misleading with no events. Does not depart from §1–8:
  it clarifies an empty-state detail left unspecified, consistent with the existing empty-state
  suppression of the summary and filter (build plan 9a-b empty-state item names the summary and
  filter button but not the strip).
- 2026-12-27 (navigation and redirect coverage): Added AC-18 (navigation from the Crop Type
  screen via the `CropDetail.tsx:185` yearly-instance link) and AC-19 (redirect to `/crops` when
  a query param does not resolve), closing coverage gaps the reviewer flagged. AC-18 maps to build
  plan 9a-b "Done when" items 1 and 11 ("E2E: navigation from Crop Type screen"); AC-19 tests the
  redirect behaviour already in §2 scope. Reason: both are observable behaviours automatable at the
  E2E level and were previously untested. Alternatives: fold navigation into AC-8 — rejected,
  AC-8 opens `/crline` by URL and does not exercise the entry-point link. Does not depart from
  §1–8: no scope, file, or invariant change; it adds tests for behaviour already specified.
- 2026-12-27 (review refinements, pre-approval): Resolved plan-reviewer findings by specifying
  behaviour and adding coverage that were previously unspecified or under-tested. (a) Filtered-empty
  state: selecting a type with zero matching events shows a filtered-empty message distinct from the
  base "No events yet…" message, with header/summary/month strip/filter/lessons retained because they
  key off the instance's total event count (§2 Filter; AC-20). (b) Empty-string `variety`:
  `CropInstance.variety` is typed `string` but may be `""`, so the subtitle shows the year alone with
  no trailing ` · ` separator (§2 Header; AC-9). (c) AC-7 now asserts the selected layout's own origin
  box is absent (no `Sowed` box when `source.type` is `seed` with no `sown` event, and no `Picked up`
  box when `source.type` is `nursery` with no `nursery_pickup` event), giving the test a meaningful D-2
  assertion rather than asserting a box that never appears in that layout. (d) AC-4 now covers the "no
  planting event" case for a `nursery`-source instance (Picked up box omitted) in addition to the seed
  case, matching the build plan's unrestricted "No planting event" summary row. Reason: close coverage
  and specification gaps flagged in plan review before approval. Alternatives: leave the states
  unspecified — rejected; a reviewer reasonably expects these boundaries defined and tested. Does not
  depart from §1–8: no new file, dependency, or invariant change; (a) and (b) specify empty/boundary
  states within the already-scoped header and filter, and (c)/(d) refine ACs for behaviour already
  governed by D-1/D-2/D-129.
- 2026-12-27 (second review refinements, pre-approval): Resolved two further plan-reviewer
  findings. (a) AC-6 degenerate harvest boundary: the "no harvest events" clause now names a
  concrete permutation — a `seed`-source instance with a `sown` event and zero `harvest`
  events — and asserts both that the `Sowed` origin box renders and that both harvest boxes
  show `—`, rather than describing an unspecified-source "other events present" case. This
  pins the source `seed` + planting-event-present + zero-harvest permutation the reviewer
  flagged. (b) §3 co-located sub-components: the event card, month strip, and filter control
  are now stated to be either inline in `CropTimeline.tsx` or extracted to the named candidate
  files `app/crline/EventCard.tsx`, `app/crline/MonthStrip.tsx`, and
  `app/crline/FilterControl.tsx`, with any other new file under `app/crline/` out of scope, so
  an extracted sub-component is not a scope violation at PR review. Reason: close an AC
  boundary gap and a file-list gap before approval. Alternatives: (a) leave AC-6
  source-agnostic — rejected, the permutation was untested; (b) require all sub-components to
  stay inline in `CropTimeline.tsx` — rejected as needlessly constraining the implementer.
  Does not depart from §1–8: (a) refines an AC for behaviour already governed by D-1; (b)
  enumerates optional files already implied by §3 and closes the set, no new scope.
- 2026-12-27: Read `getCropEventById` for Treatment linked-problem names (build-plan read
  list omitted it; it names `getCropType`, whose actual export is `getCropTypeById`).
  Reason: rendering the linked problem name is in scope and `getCropEventById` is an
  existing read. Alternatives: store the name at commit — rejected (no schema change this
  phase). Does not depart from §1–8.

- 2026-12-27 — Use a native select for all event types. It supports the committed selectOption tests and avoids a custom sheet.
- 2026-12-27 — Use UTC for calendar date formatting and month arithmetic to avoid local timezone shifts. Extend short spans forward from the first event instead of centring them to keep the start anchored.
- 2026-12-27 — Load each distinct linked problem once per timeline instead of once per card. Key the view by query string to reset the filter and prevent stale records on navigation. Redirect mismatched crop and instance IDs to crops to avoid combining unrelated records.

- 2026-12-28 — Human accepted the AC-19 on-device routing deviation for this PR: `router.replace('/crops')` lands on /journal instead of /crops under production service-worker control because the navigation fallback intercepts before the timeline mounts. Fix requires worker-scope changes excluded by plan §6. Follow-up issue #173 tracks the worker fix. The implementing agent correctly escalated as NEEDS-HUMAN and did not modify the worker. Reviewer A's round-3 BLOCKING on this point was overridden by the human citing the prior explicit scope acceptance in the PR comment.

## 12. Outcomes & retrospective

### What was delivered

A new read-only `/crline` route showing: crop-instance header (name, year/variety subtitle, cover photo or colour placeholder); season-summary stat boxes (up to four, computed from `source.type` and committed events, per D-130); a minimum-three-month strip; committed events oldest-to-newest with a single-select type filter; event cards with type badge, date, notes, Problem chip or Treatment link; base empty state; filtered-empty state; and the "For next season" lessons section. The pure function `lib/timeline/seasonSummary.ts` (covered by seven unit tests, AC-1–7) computes the boxes. D-130 added to `docs/DECISIONS.md`. `ARCHITECTURE.md §2` updated. Follow-up issues: #173 (service-worker redirect), #168 (installed-app AC-17 verification).

### What differed from the plan

- Three edge cases were discovered after reviewer feedback and fixed within §2 scope: (1) missing linked problem displayed "Unlinked" instead of "Problem unavailable"; (2) blank-notes linked problem also collapsed to "Unlinked"; (3) the `lesson` event type was offered in the type filter despite lesson events never appearing in the event list.
- The service-worker routing deviation for AC-19 (router.replace('/crops') intercepted by the navigation fallback, landing on /journal) was discovered during the fix cycle. A production-only diagnostic commit was added then removed from the passing suite and preserved in §10. The deviation was accepted for this PR and deferred to issue #173.

### What went well

- Pure-function design for `seasonSummary.ts` made all season-summary logic fully unit-testable with no browser setup. All seven AC-1–7 tests passed on first implementation.
- TDD discipline was clean across both fix rounds: each `test(repro)` commit strictly preceded its `fix` commit in the git log.
- The implementing agent correctly escalated NEEDS-HUMAN for the service-worker routing deviation and did not attempt an out-of-scope worker change.
- Reviewer A and B both approved round 1 as APPROVED with only non-blocking items. No blocking issues arose until round 3 (solely the already-human-accepted AC-19 deviation).
- Both fix rounds resolved all reviewer findings that were within scope.

### What was harder than expected

- The Treatment label edge cases (missing vs. blank-notes vs. null link) required two separate repro-and-fix commits because both non-null states collapsed to "Unlinked" under the original `{problem ? … : 'Unlinked'}` guard, yet each had a distinct correct label.
- The service-worker routing deviation for AC-19 required a separate diagnostic commit and production-only Playwright setup (waiting for `navigator.serviceWorker.controller`), since the standard suite runs without a controlling worker. The failure only surfaced in that specific environment.
- The three-approval gate was blocked by Reviewer A on the AC-19 deviation even after the human had explicitly deferred it in a PR comment, requiring a human override at step 7.5. The human scope decision was not surfaced to the final reviewer round, forcing an extra escalation cycle.

### Process changes

1. **`docs/flow/RUNBOOK.md`** — At the reviewer invocation step (Steps 5–6), add an instruction: when a human scope decision has been recorded in the PR comments mid-review (e.g., accepting an AC deviation or deferring to a future issue), pass that decision explicitly to subsequent reviewer invocations alongside the diff. This prevents a reviewer from re-flagging an already-human-accepted deviation as BLOCKING, which otherwise forces a human gate override and an extra escalation cycle.

### Workflow evidence

**Reviewer findings**

- A1/B1 (Treatment label): Missing linked problem and blank-notes linked problem both collapsed to "Unlinked". Reproduced in `12dd5a4`, fixed in `8c02193`. Confirmed resolved by Reviewer A round 2. **VERIFIED**
- A2 (Mismatch redirect gap): `loadTimeline` redirected on mismatch but no test covered a resolvable-but-mismatched pair. Added in `ed8f70f`. Confirmed by Reviewer A round 2. **VERIFIED**
- A3 (Failed-read alert gap): No coverage for the `failed` error-path alert. Added in `ed8f70f`. Confirmed by Reviewer A round 2. **VERIFIED**
- B2-round-1 (Redundant sort): Redundant sort in `loadTimeline` vs. `seasonSummary`. Reviewer stated no action needed. Intentionally declined. **VERIFIED**
- B1-round-2 (Lesson filter dead UI): `lesson` offered in event-type filter despite never appearing. Reproduced in `16d4dbb`, fixed in `22e11c7`. Confirmed by Reviewer A round 3. **VERIFIED**
- B2-round-2 (IDB prototype mock undocumented): Comment added in `22e11c7`. **VERIFIED**
- B3-round-2 (Missing loading ARIA): No accessible announcement when timeline loads. Reproduced in `16d4dbb`, fixed in `22e11c7` with `role="status"`. Confirmed by Reviewer A round 3. **VERIFIED**
- AC-19 deviation (round-1 non-blocking → round-2 non-blocking → round-3 BLOCKING): `router.replace('/crops')` intercepted under service-worker control, lands on /journal. Human scope decision deferred to #173. Reviewer A round-3 BLOCKING on this point overridden by human. **VERIFIED** (resolved by deferral)

**Human calls**

- 2026-12-28 21:24Z UTC: Human accepted the AC-19 on-device routing deviation and deferred to issue #173. The implementing agent had correctly escalated NEEDS-HUMAN and not modified the worker. Direction: proceed with the known deviation on this branch; fix the worker separately. **VERIFIED** (orchestration-breaks 2026-12-28T21:24:37Z)
- 2026-12-28 21:26Z UTC: Human explicitly authorized bypass of the three-approval gate when Reviewer A remained BLOCKING solely on the deferred AC-19 deviation. Direction: proceed to Step 8 without a third clean-approval verdict. **VERIFIED** (orchestration-breaks 2026-12-28T21:26:46Z)

**Pre-merge manual testing**

- AC-17 (installed home-screen app): Deferred to #168. 2-line note truncation, month-strip layout, season-summary boxes, and cover photo rendering on the installed PWA are not yet verified.

**Verification coverage**

- AC-19 on-device: Fails under production service-worker control — user lands on /journal instead of /crops. Known deviation accepted at merge; follow-up #173.
- AC-17 visual: Manual on-device check (installed app) pending; tracked in #168.
- All other gates passed: deploy (8s), test (14m 36s), 382 e2e and 214 unit tests, lint, typecheck, static export and service-worker build. No skipped or failed CI gates.

**Improvements and follow-through**

1. Process change 1 (`docs/flow/RUNBOOK.md` — surface human scope decisions to reviewer rounds): proposed. Not yet applied or validated.
