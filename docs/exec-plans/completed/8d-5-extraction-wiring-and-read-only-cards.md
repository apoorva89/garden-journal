# Exec plan: Extraction wiring and read-only cards

Build plan: docs/BUILD_PLAN.md, phase 8d-5
Approved: apoorva89, 2026-11-24 (confirmed in the workflow conversation)

Rules for this file:

- Sections 1 to 8 are the approved contract. Do not change them without an approved plan change (section 11).
- Sections 9 to 11 are living. Update them as work proceeds.
- Write "None" for any section with nothing to record. Do not invent entries.
- Checklists appear only in section 9.

## 1. Purpose

Phase 8d-5 closes the extraction pipeline: it connects the request builder (8d-2), the
provider call (8d-3/8d-3b), and the event resolver (8d-4) to the AI step of the sync
orchestrator (8d-1), and persists the result as a `PendingExtraction`. It also adds the
read-only review view behind the "Review →" link the SyncSheet already renders, so a user
can see the extracted events for an entry. This touches `ARCHITECTURE.md` §3 (the
`PendingExtraction` write) and §4 (the sync pipeline AI step and the review view). No Confirm,
Edit, Dismiss, or Done — those are Phase 8e.

## 2. Scope

### In scope

- Wire the sync orchestrator's AI step (currently a `StubAIProvider` call that always throws,
  D-100) to the real pipeline: for a text entry that passes the 8d-1 gate, build the request
  (`buildExtractionRequest`), call the provider through `runExtraction` (log-before-validate,
  D-067), resolve the validated events (`resolveExtractedEvents`), and save one
  `PendingExtraction` holding one pending `EventReview` per event.
- The orchestrator resolves each open problem's `cropInstanceId` to a crop name before calling
  `buildExtractionRequest` (D-063): the builder receives names already resolved.
- Populate `PendingExtraction.usage` from the usage `runExtraction` returns alongside the
  validated events (§7 D-1, resolved option b); `runExtraction` still writes the billing log
  before validation (D-067, D-106).
- When usage is absent, save valid events with `PendingExtraction.usage: null`, skip the usage log,
  and keep the review available without a SyncSheet warning.
- A `savePendingExtraction` mutation in `lib/db.ts` (uses the existing `pendingExtractions` store;
  no schema change).
- The read-only review view at the route the SyncSheet links to. It shows the entry text
  (read-only) and one read-only card per `EventReview` when the entry and its stored
  `PendingExtraction` both exist. If either is missing, the review content consists of
  “No extraction to review” and a “Back to Journal” link to `/journal` (§11 D-5).
  Each card shows the
  resolved crop name or "General", an event-type badge, the notes, and the linked problem
  reference as plain text. Crop name and problem reference are looked up from the stored
  resolved IDs (`resolvedCropTypeId`, `resolvedLinkedProblemId`), never from the model response.
- Remove the now-unused `StubAIProvider` class from `lib/ai/provider.ts` once the `lib/sync.ts`
  default that referenced it is gone (D-100); it has no other importers.
- A basic in-flight guard so the same entry cannot start a second extraction while one is
  outstanding (the existing module-level `isRunning` guard in `lib/sync.ts`, D-099).
- A failed call (transport or validation) saves no `PendingExtraction`, leaves the entry
  unsynced, and shows as `failed` on its SyncSheet row (8d-1 behaviour, unchanged).
- Doc updates: `ARCHITECTURE.md` §2 and §4; new/amended D-entries in `docs/DECISIONS.md`.

### Out of scope

- Confirm, Edit, Dismiss, Done, card state transitions, and the Done gate — Phase 8e-2/8e-4/8e-5.
  The cards in 8d-5 are display-only; no action commits anything (invariant 14 stays trivially
  held because nothing writes to `cropEvents`/`generalNotes`/`CropType.lessons`).
- The manual Retry button after a failure — Phase 8f-1 (#). The in-flight guard this phase adds
  is the one 8f-1 will reuse, but no Retry UI is built here.
- Re-run and staleness handling — Phase 8f-2/8f-3.
- Instance resolution (`resolvedInstanceId`) — Phase 8e-3. It stays `null` here (set by 8d-4).
- Photo section in the review view — Phase 8e-6.
- Any schema change. The `pendingExtractions` and `apiUsageLogs` stores already exist (8b); this
  phase only writes to and reads from them. No DB wipe is required.
- Showing token usage or cost in the review view. `PendingExtraction.usage` is stored but not
  displayed.

## 3. Files

**lib/db.ts** — allow `PendingExtraction.usage` to be null and add one function over the existing
store. No IndexedDB version, store, or index change. Existing numeric records remain readable.
- `savePendingExtraction(record: PendingExtraction): Promise<PendingExtraction>` — `put` to the
  existing `pendingExtractions` store; returns the record (invariant 11).

**lib/orchestrator/ai.ts**
- Change `runExtraction`'s return type to `{ events: ExtractedEvent[]; usage: { inputTokens:
  number; outputTokens: number } | null }`, returning the validated events and the usage from the
  same provider response (§7 D-1, resolved option b). It still resolves the provider via
  `getProvider(settings.aiProvider)` and writes the billing log before validation (D-067, D-106).
  No `provider` parameter is added (§7 D-2, resolved option c).
- Add `runEntryExtraction(params: { entry: JournalEntry; settings: Settings; database?: GardenDB
  }): Promise<PendingExtraction>` — the per-entry orchestration seam. Reads roster and instances,
  resolves open-problem crop names, builds the request, calls `runExtraction`, takes usage from
  `runExtraction`'s return, resolves events, and saves the `PendingExtraction`. Throws on transport
  or validation failure (nothing saved beyond the billing log already written by `runExtraction`).

**lib/sync.ts**
- Replace the stub `aiProvider.extract(...)` call in the AI step with `runEntryExtraction({ entry,
  settings })`, which resolves the provider internally via `getProvider` (§7 D-2, resolved option
  c). Remove the `StubAIProvider` import and default (D-100) and the now-dead `aiProvider` option
  from `SyncOptions`; no caller passes it and sync tests mock `getProvider` instead.
- Map a successful `runEntryExtraction` to `onProgress(..., 'ai', 'review-pending')` and a thrown
  error to `onProgress(..., 'ai', 'failed')`. The gate, the existing-`PendingExtraction` skip, and
  the in-flight guard are unchanged.

**lib/ai/provider.ts**
- Remove the `StubAIProvider` class. Removing the `lib/sync.ts` default above leaves it with no
  remaining importers (verified: the only source references were `lib/sync.ts` lines 11 and 41; no
  test imports it), so it is dead code. `AIProvider`, `getProvider`, and the result/config types are
  unchanged. This is the only incidental change the removal requires.

**components/journal/SyncSheet.tsx**
- Change the review link `href` from the path-segment form `/journal/sync/${id}/` to the
  query-param form `/journal/sync?id=${id}` (static-export-compatible, matches `EntryDetail`; see
  §7 D-3). No other change.

**app/(tabs)/journal/page.tsx** and **components/journal/syncFragment.ts**
- Open the SyncSheet when Journal receives `#sync` and remove the fragment when the sheet
  closes. Reuse the fragment for links between the sheet and Review (D-112).

**app/(tabs)/journal/sync/page.tsx** [new]
- `Suspense` wrapper around `SyncReview`, mirroring `app/(tabs)/journal/entry/page.tsx`.

**app/(tabs)/journal/sync/SyncReview.tsx** [new]
- Client component. Reads `id` from `useSearchParams`, loads the entry and its
  `PendingExtraction` and the roster. Renders read-only entry text and one read-only card per
  `EventReview`. Resolves crop labels from stored IDs and loads the linked problem directly by
  `resolvedLinkedProblemId`, preserving the link selected from eligible open problems at
  extraction time even if its status later changes. If the entry or its `PendingExtraction` is missing, show
  “No extraction to review” and a “Back to Journal” link to `/journal` in place of the
  entry text and cards. The view makes no network calls and writes no records (§11 D-5).

**tests**
- `lib/__tests__/sync.test.ts` [extend] — AC-1, AC-2, AC-4, AC-5, AC-6, AC-7, AC-8, AC-9, AC-10,
  AC-11, AC-17. Sync tests mock `getProvider` to inject a fake provider and stay offline (§7 D-2).
  Existing tests that reached the AI step via the removed `StubAIProvider` default are updated to
  mock `getProvider`.
- `lib/__tests__/db.test.ts` [extend] — AC-3.
- `e2e/sync.spec.ts` [extend] — AC-12, AC-13, AC-14, AC-16.

- `lib/__tests__/anthropicExtract.test.ts` and `lib/__tests__/openaiExtract.test.ts` [extend] —
  update existing assertions to verify validated events and response usage under the new
  `runExtraction` result contract. Preserve existing coverage.

- `e2e-integration/anthropic-live.spec.ts` and `e2e-integration/openai-live.spec.ts` [extend] —
  adapt callers to the `{ events, usage }` result and verify returned usage agrees with the billing
  log. Approved by the owner during review of PR #101.

**docs**
- `docs/ARCHITECTURE.md` — §2 (`lib/orchestrator/ai.ts` row: mention `runEntryExtraction`, and
  that `runExtraction` now returns usage with the events; `lib/ai/provider.ts` row: drop the removed
  `StubAIProvider`; `app/` review route) and §4 (AI step now wired through to a saved
  `PendingExtraction`; the read-only review view).
- `docs/DECISIONS.md` — the D-entries drafted in §11.
- `docs/exec-plans/active/8d-5-extraction-wiring-and-read-only-cards.md` — this plan.

## 4. Acceptance criteria

| ID    | Observable behaviour | Level | Test file and name |
| ----- | -------------------- | ----- | ------------------ |
| AC-1  | Syncing one text entry with full config and a fake provider returning N events stores exactly one `PendingExtraction` for that entry whose `events` has length N, every `EventReview.status === 'pending'`. | unit | `sync.test.ts` — "saves one PendingExtraction with one pending review per event" |
| AC-2  | For the saved reviews, `resolvedCropTypeId` equals the roster crop matched by name and `resolvedLinkedProblemId` equals the open problem matched via the call's label map; neither is read from `extracted.matchedRosterName`/`linkedProblemRef` raw. A misspelled `matchedRosterName` stores `resolvedCropTypeId: null`. | unit | `sync.test.ts` — "stored reviews carry resolved IDs from roster and problems" |
| AC-3  | `savePendingExtraction` returns the written record, and `getPendingExtractionByEntryId` reads it back equal. | unit | `db.test.ts` — "savePendingExtraction returns and persists the record" |
| AC-4  | `PendingExtraction.usage.inputTokens`/`outputTokens` equal the token counts the provider returned for that call (the same values written to the entry's `ApiUsageLog`). | unit | `sync.test.ts` — "PendingExtraction.usage sourced from the provider response" |
| AC-5  | A provider that throws before any response leaves no `PendingExtraction`, no `ApiUsageLog`, the entry still in `getUnsyncedEntries`, and reports `ai: 'failed'`. | unit | `sync.test.ts` — "transport failure saves nothing and leaves entry unsynced" |
| AC-6  | A provider that returns usage but malformed events writes exactly one `ApiUsageLog`, saves no `PendingExtraction`, leaves the entry unsynced, and reports `ai: 'failed'`. | unit | `sync.test.ts` — "billed-but-invalid logs one usage and saves no extraction" |
| AC-7  | After a failed extraction, a second `runSync` (fake provider now returning valid events) calls the provider again and saves one `PendingExtraction`. | unit | `sync.test.ts` — "next sync retries after a failed extraction" |
| AC-8  | With a `PendingExtraction` already stored for the entry, `runSync` does not call the provider and writes no new `ApiUsageLog`; the `ApiUsageLog` count is unchanged. | unit | `sync.test.ts` — "existing PendingExtraction skips AI with no new usage log" |
| AC-9  | An entry whose extraction fails still has `weatherC` written when location is set. | unit | `sync.test.ts` — "weather is written even when extraction fails" |
| AC-10 | Calling `runSync` again while a prior `runSync` for the same entry is still in flight starts no second extraction: the provider's `extract` is called once and exactly one `PendingExtraction` exists. | unit | `sync.test.ts` — "in-flight guard prevents a second extraction for the entry" |
| AC-11 | One successful extraction of one entry with reported usage writes exactly one `ApiUsageLog`. | unit | `sync.test.ts` — "one usage log per successful extraction" |
| AC-12 | Seeding a `PendingExtraction` whose review has `resolvedCropTypeId` → crop "Tomato" while `extracted.matchedRosterName` is a different string, then opening the review view, shows a read-only card displaying "Tomato" (from the stored ID), an event-type badge, the notes text, and the linked problem reference as plain text; the entry text is visible and not editable. | e2e | `sync.spec.ts` — "review view shows read-only cards resolved from stored IDs" |
| AC-13 | Opening the review view for an entry with a stored `PendingExtraction` issues no request to the AI provider host and leaves the `ApiUsageLog` and `PendingExtraction` counts unchanged. | e2e | `sync.spec.ts` — "reopening review makes no API call or new usage record" |
| AC-14 | A SyncSheet row for an entry that has a stored `PendingExtraction` shows a "Review →" link that navigates to the review view for that entry. | e2e | `sync.spec.ts` — "row with pending extraction links to the review view" |
| AC-15 | On the installed PWA, a direct browser-origin request to `https://api.openai.com/v1/chat/completions` with a real key succeeds without a CORS error (closes Q-2 from 8d-3b, issue #93). | manual | On-device check; listed pending in the PR |
| AC-16 | Open the review URL directly for an existing entry without a `PendingExtraction` and for an ID with no entry. Both show “No extraction to review” and a “Back to Journal” link that navigates to `/journal`. Neither shows entry text or review cards. Loading the empty state makes no external request and leaves the stored records unchanged. | e2e | `sync.spec.ts` — "missing review data shows the empty state and links to Journal" |
| AC-17 | Valid events without provider usage save a pending review with `usage: null`, write no usage log, and report extraction success. | unit | `sync.test.ts` — "valid events without usage save a review without a usage log" |

## 5. Invariant check (ARCHITECTURE §9)

| Invariant | Touched | How it is held | Test or check |
| --------- | ------- | -------------- | ------------- |
| 1. Dependencies run one way: `app/` → `components/` → `lib/`. `lib/` never imports from `components/` or `app/`, and `components/` never imports from `app/`. | yes | The new review route lives in `app/`: `app/(tabs)/journal/sync/page.tsx` and `SyncReview.tsx` import only from `lib/` (db, roster/problem lookups) and from `components/` for shared UI; they are imported by nothing. `runEntryExtraction`/`runExtraction` in `lib/orchestrator/ai.ts` and the `lib/sync.ts` changes import only within `lib/`. No `lib/` or `components/` module gains an import from `app/`, so the one-way flow is preserved. | Review the changed imports for violations of invariant 1. Run `next build` to verify the review route exports successfully. |
| 2. Only `lib/db.ts` touches IndexedDB. | yes | `runEntryExtraction` and `SyncReview` read/write only through `lib/db.ts` functions. | Code review; existing tests pass. |
| 3. Network-facing modules (`lib/weatherSync.ts`, `lib/orchestrator/geocode.ts`, AI providers) never touch the database. The sync orchestrator reads and writes; they only fetch. | yes | Providers unchanged. `runExtraction`/`runEntryExtraction` (orchestrator) do the DB writes; the provider (from `getProvider`) only fetches. | AC-4, AC-6 (usage log written by orchestrator, not provider). |
| 11. Every create, update, and delete function in `lib/db.ts` returns the affected record (D-036). | yes | `savePendingExtraction` returns the written record. | AC-3. |
| 13. Weather and AI calls happen only in the sync orchestrator, started by the user, never at save. | yes | The AI call runs only inside `runSync`. The review view makes no network call. | AC-13 (no request from the review view). |
| 14. Nothing reaches `cropEvents`, `generalNotes`, or `CropType.lessons` until the user confirms that card. | yes | 8d-5 writes only a `PendingExtraction`; the cards are display-only, no Confirm. | AC-1 (only `pendingExtractions` written); no commit path exists. |
| 15. The model never sees database IDs. `matchedRosterName` is a name and `linkedProblemRef` is an ephemeral label; app code resolves both after parsing. | yes | The builder receives roster names and ephemeral labels; resolution to IDs is done by `resolveExtractedEvents`; the review view displays resolved names from stored IDs. | AC-2, AC-12. |
| 16. User-written text in the extraction prompt (entry text, `nextSeasonNote`, crop names, problem excerpts) is wrapped in explicit data tags. | yes | `buildExtractionRequest` (8d-2) does this unchanged; 8d-5 only calls it. | Covered by 8d-2 tests; unchanged. |
| 17. `ExtractedEventSchema` is the single source for extraction types. Derive the tool schema and the TypeScript type from it; never write a second one. | yes | No new event type/schema; `runExtraction` validates with `z.array(ExtractedEventSchema)`. | Existing extraction tests; no second schema added. |
| 18. Provider and model are Settings values. No provider name or model ID appears in source code. | yes | `runExtraction` reads `settings.aiProvider`/`aiModel` and resolves the provider via `getProvider`; tests mock `getProvider`, so no provider/model literal is added to source. | AC-1 run with Settings-driven config; providerConfig scan test unchanged. |
| 19. No automatic AI retries. | yes | A failure reports `failed` and stops; no code re-calls the provider. 8f-1 adds a manual Retry. | AC-5, AC-6 (single failure, no retry). |
| 8. `needsSync` is `1` or absent, never `0`/`false`. | no | Not changed; `applyNeedsSyncRule`/`writeEntryWeather` unchanged. A failed extraction leaves `needsSync` as it was. | AC-5 (entry stays unsynced). |

Adds a field derived from another field: no.

## 6. Dependencies and stop-and-ask triggers

- New packages: none.
- lib/db.ts schema or store changes: none. `savePendingExtraction` uses the existing
  `pendingExtractions` store. The human approved nullable `PendingExtraction.usage`. No store, index, or version change.
  No DB wipe required.
- Service worker, manifest, or base path changes: none.
- AI provider behaviour or extraction spec changes: none. `AnthropicProvider`, `OpenAIProvider`,
  and `ExtractedEventSchema` are unchanged. Changing `runExtraction`'s return type to include usage
  (§7 D-1) is an orchestrator-internal change, not a provider-behaviour or spec change, and no
  provider parameter is added (§7 D-2).
- Build plan edits: none.

## 7. Decisions needed before approval

None. The four decisions raised here (D-1 through D-4) were resolved in human review on
2026-11-20 and are recorded in §11; §1–8 have been updated to match.

## 8. Open questions

None.

## 9. Progress

**Plan-writers and plan-reviewers must not pre-fill or edit this section.**

- [x] 2026-11-24 21:38 UTC — Added acceptance tests and observed expected unit failures
  before wiring the orchestrator and persistence. Full Vitest run passed, 162 tests.
- [x] 2026-11-24 (resumed) — Confirmed browser baseline: 4 expected failures (AC-12, AC-13,
  AC-14, AC-16) for the missing review route and outdated SyncSheet link. Implemented
  `app/(tabs)/journal/sync/page.tsx`, `app/(tabs)/journal/sync/SyncReview.tsx`, and
  fixed the SyncSheet href from `/journal/sync/${id}/` to `/journal/sync?id=${id}`.
  Updated `e2e-integration/` live tests to destructure `{ events, usage }` from
  `runExtraction` (same return-type contract as the unit tests). All 162 unit tests,
  all 8 review e2e tests, lint, typecheck, and build pass. Only pre-existing webkit
  navigation timeout remains (unrelated to this phase).
- [x] PR #101 contrast fix — Reproduced the badge contrast at 3.12:1 in light mode and
  the entry text, crop name, and notes at 1.07:1 in dark mode on a clean seeded DB.
  After the fix, all six review tests passed in desktop Chromium and both contrast tests
  passed with iPhone 15 emulation in Chromium. The local sandbox blocked standard
  Chromium and WebKit launches. Desktop and installed-PWA readability rechecks are pending.
- [x] PR #101 return path — The owner confirmed readability on the laptop and installed
  phone PWA. On clean seeded databases, both new navigation cases timed out before the fix
  because their return links were missing. After the fix, both cases and the existing empty
  state passed against the static export in Chromium. Lint, typecheck, all 162 unit tests,
  and the production build passed.
- [x] PR #101 second review — On a clean seeded DB with the production service worker
  controlling the page, offline reload lost “Back to Sync” before the fix. The fix passed
  offline reload of both Review and the reopened SyncSheet in Chromium. The mounted ID
  change also reproduced before the fix and passed after isolating review state by entry ID.
- [x] PR #101 offline device verification — The owner confirmed that Review → Back to Sync
  reopens the sheet on the laptop and installed phone PWA, and that both Review and the
  reopened sheet survive offline reload at `954dcb1`.
- [x] PR #101 reopened sheet — On a clean DB, the held extraction finished and was
  persisted, but the reopened sheet timed out waiting for “Review →”. The Chromium
  regression passed after the completion poll refreshed pending extractions.

- [x] PR #101 current-sheet refresh failure — A clean-DB Chromium test forced the
  post-run extraction read to reject. Before the fix, Sync Now remained disabled and
  the assertion timed out after five seconds. After the fix, the button re-enabled,
  the run summary appeared, and a second Sync Now surfaced the saved Review link.
  The reopened-sheet completion regression also passed.

- [x] PR #101 reviewer A round 1 (sha=b02c832, ~2026-11-24 UTC) — APPROVED with
  non-blocking notes: bundled TDD evidence (all source and tests in one commit, no
  per-AC failing-first commit visible in git log); plan §3 wording deviation on
  linked-problem lookup (see B-2 below); no test for the missing-`id` path.
  FLOW-VERDICT sha=b02c832 verdict=APPROVED.

- [x] PR #101 reviewer B round 1 (sha=b02c832, ~2026-11-24 UTC) — BLOCKING. B-1:
  live integration test scope gap (specs not listed in plan §3); B-2: direct stored ID
  lookup vs approved `getAllOpenProblems` description in plan §3; B-3: WebKit navigation
  timeout / Definition of done; NB-1: D-111 missing orphaned-problem `General` fallback
  rationale. Human disposition: B-2 approved (candidates pre-filtered at extraction time;
  direct fetch preserves the link if status later changes and avoids a full year reload);
  B-3 not a blocker (CI 121 passed / 3 pre-existing skips; follow-up issue #102); B-1
  reclassified non-blocking pending scope update. FLOW-VERDICT sha=b02c832
  verdict=BLOCKING.

- [x] PR #101 reviewer A round 2 (sha=1ff2580, ~2026-11-25 UTC) — APPROVED with
  non-blocking notes: AC-14 test name drift (renamed when return path was folded in);
  no unit test for the orphaned-problem `General` fallback; physical-device return-path
  check still pending. FLOW-VERDICT sha=1ff2580 verdict=APPROVED.

- [x] PR #101 reviewer B round 2 (sha=1ff2580, ~2026-11-25 UTC) — BLOCKING. B-1:
  offline reload with `from=sync` / `sync=open` query parameters misses service worker
  precache, returning the root shell; B-2: mounted component shows stale state when `id`
  changes in-place (human downgraded to non-blocking — ID cannot change in-mount via
  current in-app navigation); B-3: approved return path and query parameters missing
  from D-112 and architecture docs; NB-1: PR body still lists live integration specs as
  a deviation. FLOW-VERDICT sha=1ff2580 verdict=BLOCKING.

- [x] PR #101 reviewer A round 3 (sha=954dcb1, ~2026-11-25 UTC) — APPROVED with
  non-blocking notes: main-feature TDD bundled (deferred by human disposition);
  CI-gated offline reload test; direct-lookup of a closed problem untested; `SyncReview`
  `General` fallback for missing roster entry has no e2e assertion.
  FLOW-VERDICT sha=954dcb1 verdict=APPROVED.

- [x] PR #101 reviewer B round 3 (sha=954dcb1, ~2026-11-25 UTC) — BLOCKING. B-1:
  reopened SyncSheet poll cleared `syncing` but never re-read IndexedDB, leaving rows
  without "Review →" after extraction completes; NB-1: plan §3 omits Journal page and
  `syncFragment.ts` for the approved return path.
  FLOW-VERDICT sha=954dcb1 verdict=BLOCKING.

- [x] PR #101 reviewer A round 4 (sha=dac1e5c, ~2026-11-25 UTC) — APPROVED with
  non-blocking notes: completion effect restarts poll interval on each row update
  (guarded by early return; harmless); DB read failure during completion poll leaves
  rows stale (consistent with existing load() error path).
  FLOW-VERDICT sha=dac1e5c verdict=APPROVED.

- [x] PR #101 reviewer B round 4 (sha=dac1e5c, ~2026-11-25 UTC) — BLOCKING. B-1:
  Sync Now stays disabled permanently if post-run IndexedDB refresh rejects — `handleSync`
  exits before clearing `syncingHere`.
  FLOW-VERDICT sha=dac1e5c verdict=BLOCKING.

- [x] PR #101 reviewer A final (sha=13ec796, ~2026-11-25 UTC) — APPROVED with
  non-blocking notes: `IDBDatabase.prototype.transaction` override coupling in the
  regression test (single-string name match); full browser suite unverified (Chromium
  context crash + pre-existing WebKit abort).
  FLOW-VERDICT sha=13ec796 verdict=APPROVED.

- [x] PR #101 reviewer B final (sha=13ec796, ~2026-11-25 UTC) — APPROVED with
  non-blocking note: refresh failure warning message could clarify that Sync Now reruns
  sync for all pending entries, not just the current one.
  FLOW-VERDICT sha=13ec796 verdict=APPROVED.

- [x] PR #101 human final (sha=13ec796, ~2026-11-25 UTC) — APPROVED.
  FLOW-VERDICT reviewer=human sha=13ec796 verdict=APPROVED.

## 10. Surprises & discoveries

- Resolved (2026-11-24) — The human approved both provider extraction test updates in §3
  and the revised plan records approval.
- Resolved (2026-11-24) — The implementer found the persistence contract conflict. During
  follow-up discussion, the human identified a developer observability gap: usage could go
  missing repeatedly without maintainers knowing. See D-6 and issue #100.
- Resolved (2026-11-24 resumed) — Browser tests ran successfully in the resumed environment.
  Captured the 4 expected failures (AC-12, AC-13, AC-14, AC-16) against the baseline, then
  implemented the review UI and confirmed all 8 review tests pass.
- PR #101 description update for the next authorized PR edit. The Anthropic and OpenAI
  live integration specs are approved in §3, including agreement between returned usage
  and the billing log. D-112 and architecture §2 and §4 document the fixed review and return
  destinations and the fragment that makes them compatible with the existing offline cache.
  The owner verified contrast on both the laptop and installed phone PWA. The pending
  navigation check is to open Review from SyncSheet and verify that “Back to Sync” restores
  the open sheet on both devices, including offline reload. Keep the existing AC-15
  disposition. Manual linked-problem verification is deferred to Confirm/Done. Seeded
  Playwright coverage verifies rendering of the stored linked problem in this phase.
  [Resolved: PR body updated at 954dcb1; plan §3 updated at dac1e5c.]
- Resolved (2026-11-25) — Human on-device check found review card label illegible in
  laptop light mode (dark text on dark background, 3.12:1) and review card text nearly
  invisible in phone dark mode (1.07:1). Repro confirmed in Chromium at ef755ed; fixed
  in 39ecc63. Human verified readability on both physical devices.
- Resolved (2026-11-25) — Human manual recheck found no visible return control from the
  review view to the SyncSheet. Repro tests timed out at 6706671; fixed in 1ff2580 with
  `Back to Sync` and `Back to Journal` links. Fragment-based return navigation (`#sync`)
  chosen for service-worker offline compatibility (D-112, 954dcb1).
- Resolved (2026-11-25) — Reviewer B round 2 identified that `from=sync` / `sync=open`
  query parameters added by the initial return-path fix would miss the service worker's
  precache entries on a full navigation or offline reload, redirecting to the root shell
  then to `/journal`. Fixed in 9570236 by using `#sync` fragment instead. Owner confirmed
  offline reload on both the laptop and installed phone PWA.
- Resolved (2026-11-25) — Reviewer B round 3 identified that the reopened SyncSheet poll
  cleared `syncing` but never re-read IndexedDB for new `PendingExtraction` records,
  leaving rows without a “Review →” link after a background extraction completed. Repro
  in 050e505; fixed in b8adf35 by refreshing pending extraction flags before clearing
  the wait state.
- Resolved (2026-11-25) — Reviewer B round 4 identified that a rejected post-run
  IndexedDB read in `handleSync` would leave `syncingHere` true permanently, disabling
  Sync Now. Repro in 0882fc4; fixed in 13ec796 by moving `setSyncingHere(false)` into
  `finally`.

## 11. Decision log

Planned durable D-entries (to be added to `docs/DECISIONS.md` in this PR; numbers assigned at
implementation, not renumbering existing entries). Each is recorded here in draft:

- 2026-11-20: **`runExtraction` returns usage alongside the validated events, and
  `PendingExtraction.usage` is taken from that return** (resolves §7 D-1, option b; human review).
  Reason: the usage then comes from the same provider response as the events, avoiding an
  `ApiUsageLog` IndexedDB read on each success; `runExtraction` still writes the billing log before
  validation (D-067, D-106). Alternatives: reading the latest `ApiUsageLog` by entry (the original
  recommendation, option a); storing zeros. Durable — changes the `runExtraction` return contract
  that `runEntryExtraction` consumes.

- 2026-11-20: **Sync tests mock `getProvider`; no provider-override parameter is added to
  `runExtraction` or `runEntryExtraction`** (resolves §7 D-2, option c; human review). Reason: no
  current caller passes the existing `SyncOptions.aiProvider` override, so mocking `getProvider`
  keeps the production sync wiring (`getProvider`) under test without widening a function
  signature; the `StubAIProvider` default and the now-dead `aiProvider` option are removed from
  `lib/sync.ts`/`SyncOptions`. Alternatives: adding an optional `provider?: AIProvider` to
  `runExtraction` (the original recommendation, option a); stubbing `fetch`. Durable — fixes the
  provider-selection seam (`getProvider`) that 8f-1/8f-2 also exercise.

- 2026-11-20: **`runEntryExtraction()` in `lib/orchestrator/ai.ts` is the per-entry extraction
  seam** (build request → `runExtraction` → source usage → resolve → `savePendingExtraction`),
  called by `lib/sync.ts` (resolves §7 D-4). Reason: separates gating/progress (sync) from
  extraction wiring (orchestrator); a single reuse point for 8f-1 Retry and 8f-2 Re-run.
  Alternatives: inline in `lib/sync.ts`. Durable — cross-phase interface.

- 2026-11-20: **The Sync review view uses the query-param route `/journal/sync?id=<entryId>`**,
  and the SyncSheet "Review →" link is changed to match (resolves §7 D-3). Reason: dynamic path
  segments cannot be enumerated under `next export`; query-param routing is the established,
  tested pattern (`EntryDetail`). Alternatives: a `[entryId]` segment with `generateStaticParams`.

- 2026-11-20: **D-5: Empty extraction review** → Show “No extraction to review” and a
  “Back to Journal” link to `/journal` when the entry or its stored `PendingExtraction`
  is missing. The empty state omits entry text and cards, makes no network calls, and writes
  no records. Reason: The entry text already has a home in the Journal’s entry detail view,
  and the link provides a way back from a directly opened review URL. Alternatives considered:
  keeping the entry text above the empty state when available, or redirecting immediately to
  Journal. [Ratified decision in issue #99](https://github.com/apoorva89/garden-journal/issues/99#issuecomment-7053836636)

- 2026-11-24: The human approved adding the two provider extraction tests to §3 to
  verify the new return contract while preserving existing coverage.

- 2026-11-24: **D-6: Preserve valid extractions when usage is absent.** Save the review with
  `usage: null` and skip the usage log for that response. Continue logging valid counts before
  event validation and keep existing error handling for failed calls and invalid events.
  The human raised the developer observability gap and approved resuming implementation.
  Track diagnostics and the proposed synthetic check in [issue #100](https://github.com/apoorva89/garden-journal/issues/100).
  Keep that follow-up and user-facing usage warnings outside this phase. Alternatives considered:
  storing zero counts, failing sync, and warning the user.
- 2026-11-24: For orphaned open problems whose instance or crop type cannot be found,
  use “General” as the prompt crop name. This keeps the problem eligible for label
  resolution without sending internal IDs. Alternatives considered were omitting the problem
  or using its stored instance ID as display text.

- PR #101 human review approved the existing changes to `e2e-integration/anthropic-live.spec.ts`
  and `e2e-integration/openai-live.spec.ts`, including assertions for returned usage and
  agreement with the billing log. The fix workflow preserves the approved §3 text.
- PR #101 human review approved fetching linked problem notes directly by stored
  `resolvedLinkedProblemId`. Extraction restricts candidates to open problems in the
  entry year, and review preserves the link if the problem's status later changes.
- The manual linked-problem check is deferred until Confirm/Done can write confirmed problems
  through the UI. A seeded Playwright test covers rendering stored links in this phase.
- Per-acceptance-criterion TDD evidence and a test-writing and review gate are planned for the
  next phase. The existing TDD evidence is retained for this PR.
- The human accepted the reported CI result for the existing WebKit coverage. The WebKit
  investigation is tracked in issue #102.
- PR #101 human review requested a return path from Review to the open SyncSheet.
  Review links from the sheet use `/journal/sync?id=<entryId>#sync` and return to
  `/journal#sync`. Journal opens the sheet when the fragment is present. The fragment
  stays in the browser, so the existing worker can match both precached pages offline.
  Direct review URLs and the empty state link to `/journal` with the sheet closed. Fixed
  routes make the return path independent of browser history. See D-112.
- 2026-11-25: Human downgraded reviewer B round 2 B-2 (stale `id` change while
  `SyncReview` is mounted) from blocking to non-blocking. Reason: `Back to Sync` routes
  to a different route segment (`/journal`), so the component always unmounts before the
  next review is opened; manually editing the URL is the only way to trigger an in-mount
  ID change via current navigation. The fix (state keyed by entry ID and stale-read
  cancellation, 9570236) was implemented defensively.

## 12. Outcomes & retrospective

### What went well

- **Acceptance criterion coverage**: 16 of 17 ACs were automated; only AC-15 (OpenAI
  CORS from the installed PWA) required manual on-device testing. Every automated AC maps
  to a named test that asserts the stated observable behavior.
- **Repro-then-fix discipline**: every defect found in review (contrast, missing return
  path, offline reload, stale ID, reopened-sheet refresh, Sync Now disabled) followed the
  `test(repro)` → `fix` commit ordering with captured failure output before source changes.
- **Human on-device verification**: the owner caught two critical UI defects (illegible
  contrast, missing return path) that Playwright assertions could not detect, and confirmed
  all fixes across the laptop and installed phone PWA.
- **Fragment-based return navigation**: choosing `#sync` as the return fragment kept the
  offline service worker cache compatible without additional precache entries or sw.js
  changes.

### What was harder than expected

- **SyncSheet refresh complexity**: the refresh logic required four rounds of reviewer B
  blocking findings, each revealing a new failure mode: query-param service worker miss
  → stale ID state → no post-completion refresh → Sync Now disabled on read failure. The
  final implementation splits `syncing` into `syncingHere` and `waitingForExistingRun`
  and handles both paths in `finally`.
- **Codex browser access**: Codex could not launch Chromium in this environment
  (bootstrap_check_in permission denied 1100) in both step 4 (run 2) and step 7 (run 1).
  All implementation and fix work requiring browser test execution was done with Claude.
- **Full local browser suite**: the full Playwright suite remained unverified locally
  throughout the phase due to Chromium context crashes and WebKit launch failures. All
  confidence rested on targeted isolated Chromium runs plus CI.
- **Implementer PR body completeness**: the initial PR body listed only AC-15 (CORS) as a
  pending manual check and omitted on-device visual and navigation checks for all new UI.
  The human had to prompt the full manual checklist.

### Process changes

1. **`docs/exec-plans/TEMPLATE.md`** — Add a prominent warning at the top of the §9
   template block: "§9 must remain empty until implementation begins. Plan-writers and
   plan-reviewers must not add, pre-fill, or edit any entry. Only the implementer may
   add entries, starting at step 3." (From 2026-11-17 and 2026-11-20 runs where the
   plan-writer pre-populated §9 with milestone placeholders. The 2026-11-17 entry
   contains a "TODO: update exec-plan TEMPLATE.md" explicitly naming this fix.)

2. **`.flow/combined/plan-writer-combined.md`** — Strengthen the terminal marker
   pre-flight: before the PLAN-WRITER: DONE / NEEDS-HUMAN choice, add an explicit
   numbered pre-flight checklist that the plan-writer must complete, including "☐ §7
   contains zero unresolved entries — if any remain, emit NEEDS-HUMAN." The rule exists
   but was violated in both run 1 (6 open decisions) and run 2 (4 open decisions).

3. **`docs/flow/RUNBOOK.md`** — Add a named rule at the top of the RUNBOOK (before
   Step 1): "**Stop after every step.** The orchestrator must stop and await user
   confirmation before proceeding to any numbered step. No step runs automatically after
   the previous step completes." The existing "stopping and asking after every step"
   phrase is buried in prose and was missed in run 1 step 2.

4. **`docs/flow/RUNBOOK.md`** — At the top of Step 7.5 (or the equivalent step where the
   orchestrator reports to the human), add a boxed rule: "**Do not solicit a merge.**
   Output the PR URL and the fix report and stop. Merging is the human's decision." The
   rule exists at lines 19 and 555 but the orchestrator still violated it in run 1.

5. **`.flow/combined/question-resolver-combined.md`** — Add a formatting constraint in
   the GitHub issue creation section: "Issue title must be a concise question (≤ 80
   characters). Any proposed answer or draft decision must go in the issue body or a
   comment, never in the title." (From 2026-11-20 run where the question-resolver put
   the proposed answer in the title.)

6. **`.flow/combined/implementer-combined.md`** — In the "Done checklist" or PR body
   section, add a required subsection: "**On-device manual checks** (required for any
   PR that adds new UI): list one item per new visible component, one item per new
   navigation path, one item per new visual state (contrast, layout, readability on
   each device). CORS/network checks are a separate item, not a substitute for visual
   checks." (From the 2026-11-24 entries where the PR body listed only AC-15 as pending.)

7. **`docs/flow/RUNBOOK.md`** — In step 4, add a note: "If the step requires launching
   a browser for Playwright tests, Codex cannot launch Chromium in this environment
   (bootstrap_check_in permission denied 1100). Use Claude for all steps requiring
   browser test execution." (From the 2026-11-24 step 4 and 2026-11-17 step 7 Codex
   browser launch failures.)

8. **`docs/flow/RUNBOOK.md`** — In step 7 (fix-agent instructions), add: "If the fix
   instructions include an approved change to plan §1–8, the orchestrator must commit
   that change to the plan file before invoking the fix-agent. The fix-agent cannot edit
   §1–8 and will be unable to complete a fix that depends on an approved §3 scope
   update." (From the 2026-11-25 step 7 entry where the fix-agent could not edit §3 and
   the prior retry was interrupted before that edit.)

### Workflow evidence

#### Reviewer findings

- **B-round-1 B-1 · Live integration test scope gap** · first detector: reviewer B ·
  severity: blocking (reclassified non-blocking by human) · resolution: fixed (plan §3
  updated, commits e3b79d5, b91e88e) · evidence: FLOW-VERDICT sha=b02c832 verdict=BLOCKING;
  §9 "PR #101 fix round 1"

- **B-round-1 B-2 · Direct stored linked-problem ID lookup** · first detector: reviewer B
  (reviewer A noted it simultaneously as a plan wording deviation) · severity: blocking →
  human approved · resolution: discarded (human approved direct lookup; extraction
  pre-filters candidates so the stored ID is guaranteed in-year and open at extraction
  time) · evidence: FLOW-VERDICT sha=b02c832; §11 entry "PR #101 human review approved
  fetching linked problem notes directly by stored resolvedLinkedProblemId" **VERIFIED**

- **B-round-1 B-3 · WebKit navigation timeout** · first detector: reviewer B · severity:
  blocking → human disposed as non-blocker · resolution: deferred (follow-up issue #102)
  · evidence: FLOW-VERDICT sha=b02c832 verdict=BLOCKING; §11 "The human accepted the
  reported CI result" **VERIFIED**

- **B-round-1 NB-1 · D-111 orphaned-problem fallback undocumented** · first detector:
  reviewer B · severity: non-blocking · resolution: fixed (commit e3b79d5) · evidence:
  FLOW-VERDICT sha=b02c832 verdict=BLOCKING

- **A-round-1 NB-1/2/3 · Bundled TDD, plan wording, missing-id test** · first detector:
  reviewer A · severity: non-blocking · resolution: NB-1 and NB-3 deferred by human
  disposition; NB-2 covered by B-2 disposition · evidence: FLOW-VERDICT sha=b02c832
  verdict=APPROVED

- **Contrast defects (review card label + text)** · first detector: human (on-device) ·
  severity: blocking (human-raised post-review) · resolution: fixed (ef755ed repro →
  39ecc63 fix) · evidence: PR comment "dark text on dark background" / "very light and
  illegible" **VERIFIED**

- **Missing return path from Review** · first detector: human (on-device manual recheck) ·
  severity: blocking (human-raised) · resolution: fixed (6706671 repro → 1ff2580 fix) ·
  evidence: PR comment "no back control or way to return to the sheet" **VERIFIED**

- **B-round-2 B-1 · Offline reload loses destination** · first detector: reviewer B ·
  severity: blocking · resolution: fixed (42925ac+244dbda repro → 9570236 fix) · evidence:
  FLOW-VERDICT sha=1ff2580 verdict=BLOCKING; §10 "Resolved (2026-11-25) — Reviewer B
  round 2 identified…"

- **B-round-2 B-2 · Stale ID on mounted component** · first detector: reviewer B ·
  severity: blocking → human downgraded to non-blocking · resolution: fixed defensively
  (9570236) · evidence: FLOW-VERDICT sha=1ff2580; §11 entry 2026-11-25

- **B-round-2 B-3 · Navigation docs missing** · first detector: reviewer B · severity:
  blocking · resolution: fixed (954dcb1 — D-112, architecture, plan) · evidence:
  FLOW-VERDICT sha=1ff2580 verdict=BLOCKING

- **B-round-3 B-1 · Reopened SyncSheet misses completed extraction** · first detector:
  reviewer B · severity: blocking · resolution: fixed (050e505 repro → b8adf35 fix) ·
  evidence: FLOW-VERDICT sha=954dcb1 verdict=BLOCKING; §10 "Resolved (2026-11-25) —
  Reviewer B round 3…"

- **B-round-4 B-1 · Sync Now disabled after refresh rejects** · first detector: reviewer B
  · severity: blocking · resolution: fixed (0882fc4 repro → 13ec796 fix) · evidence:
  FLOW-VERDICT sha=dac1e5c verdict=BLOCKING; §10 "Resolved (2026-11-25) — Reviewer B
  round 4…"

- **A-rounds-2–4 non-blocking items** · first detector: reviewer A · severity:
  non-blocking · resolution: AC-14 test name fixed (244dbda); General fallback covered
  (33162f0); physical-device check confirmed by human; remaining items accepted or noted
  · evidence: FLOW-VERDICT sha=1ff2580, sha=954dcb1, sha=dac1e5c each verdict=APPROVED

#### Human decisions

- **B-round-1 B-2: Direct linked-problem lookup approved** · decision: `SyncReview`
  fetches the stored `resolvedLinkedProblemId` directly; link preserved even if problem
  status later changes · rationale: candidates pre-filtered at extraction time; avoids
  full year re-load · outcome: §3 wording updated, D-112 expanded · source: PR comment
  response to reviewer B B-2; §11 "PR #101 human review approved fetching linked problem
  notes directly" **VERIFIED**

- **B-round-1 B-3: WebKit timeout not a blocker** · decision: CI passing with 121 tests
  and 3 pre-existing skips is sufficient · rationale: skips pre-exist on main, same count
  · outcome: no change; issue #102 tracked · source: human review comment; §11 "The human
  accepted the reported CI result" **VERIFIED**

- **Return path requested** · decision: add `Back to Sync` from sheet-linked Review and
  `Back to Journal` from direct Review · rationale: no visible navigation after first
  manual check · outcome: implemented in 1ff2580 with `#sync` fragment for service-worker
  compatibility · source: PR comment "New blocker: after opening a review card from the
  SyncSheet, there is no back control" **VERIFIED**

- **B-round-2 B-2: Stale ID downgraded** · decision: reviewer B round 2 B-2 downgraded
  from blocking to non-blocking · rationale: ID cannot change while `SyncReview` is
  mounted via current in-app navigation · outcome: defensive fix implemented in 9570236 ·
  source: §11 entry 2026-11-25 **VERIFIED**

- **Manual linked-problem check deferred** · decision: defer end-to-end linked-problem
  verification to Confirm/Done phase · rationale: `getAllOpenProblems` queries `cropEvents`;
  confirmed problems cannot be written through the UI until 8e · outcome: seeded Playwright
  covers stored link rendering; deferred verified check · source: PR comment "Confirm/Done
  flow that writes confirmed problems to that store is planned for a later phase"
  **VERIFIED**

- **TDD evidence format** · decision: per-AC TDD evidence and a test-writing gate deferred
  to next phase; bundled commit accepted for this PR · rationale: retroactive separation
  not feasible; §9 record is credible · outcome: applies from next phase · source: §11
  "Per-acceptance-criterion TDD evidence…planned for the next phase" **VERIFIED**

#### Pre-merge manual testing

- **AC-15 (OpenAI CORS from installed PWA)**: Laptop DevTools check — passed. Owner
  confirmed extraction succeeded without CORS error. **VERIFIED** (PR comment "OpenAI
  extraction succeeds")
- **Review card readability (AC-12 visual)**: Laptop and phone PWA — initial fail (contrast
  defects), then passed after 39ecc63 fix. Owner confirmed on both physical devices.
  **VERIFIED** (PR comment "Contrast now looks good on both the laptop and the installed
  phone PWA")
- **SyncSheet "Review →" link (AC-14 visual)**: Laptop — passed at 954dcb1. **VERIFIED**
  (PR comment at human manual verification step)
- **Return path: Back to Sync and Back to Journal**: Laptop and phone PWA — passed at
  954dcb1. Owner confirmed both paths. **VERIFIED** (PR comment "Review → Back to Sync
  reopens the SyncSheet")
- **Offline reload of Review and reopened SyncSheet**: Laptop and phone PWA — passed at
  954dcb1. **VERIFIED** (PR comment "both Review and the reopened sheet survive offline
  reload")
- **Empty state rendering (AC-16 visual)**: **INFERRED** (covered by Playwright; human
  did not separately confirm on-device)
- **Linked-problem card rendering (AC-12 linked-problem portion)**: DEFERRED to Confirm/Done
  phase. **VERIFIED** (PR comment "The manual linked-problem check remains deferred to
  Confirm/Done")

#### Verification coverage

- **Unit tests**: 163 passed at HEAD (up from 162 at branch start). Full Vitest run passed
  on each fix commit. **VERIFIED** (fix reports)
- **E2e Chromium (targeted)**: Isolated runs for the specific new tests (5–8 cases depending
  on round) passed. Full Chromium suite had browser context crashes. **INFERRED** credible
  but not fully green locally.
- **E2e WebKit**: Aborted at launch throughout (pre-existing, issue #102). Pre-existing skips
  on main. **VERIFIED** as pre-existing (CI 3 skipped, same as main)
- **CI test gate**: Passed — 121 tests passed, 3 skipped (pre-existing webkit). **VERIFIED**
  (CI: test pass 4m3s, job/139578644540)
- **CI deploy gate**: Passed. **VERIFIED** (CI: deploy pass 11s, job/139580426227)
- **Typecheck**: Passed on each commit round. **VERIFIED** (fix reports)
- **Lint**: Passed on each commit round. **VERIFIED** (fix reports)
- **Build**: Production static export passed on each commit round. **VERIFIED** (fix reports)
- **Offline reload regression (CI-gated)**: Runs only when `CI=1`; CI passed. **VERIFIED**
  (CI test gate result; guard is an environment check, not a skip/fixme)
- **Gap accepted at merge**: Full local Playwright suite unverified (Chromium context crash,
  WebKit abort). Owner accepted based on targeted isolated Chromium passes and CI green.

#### Workflow friction

- **Codex browser launch failure (step 4, run 2 / 2026-11-24)**: Dev server EMFILE,
  Chromium bootstrap_check_in permission denied 1100, WebKit signal 6. Required
  human-approved switch to Claude mid-step. **VERIFIED** (orchestration-break
  2026-11-24T21:40:36Z)
- **Codex browser launch failure (step 7, run 1 / 2026-11-18)**: Same Chromium sandbox
  error. Required re-running fix-agent with Claude. **VERIFIED** (orchestration-break
  2026-11-18T18:58:37Z)
- **Plan-writer DONE with unresolved §7 (run 1 / 2026-11-17)**: 6 open decisions, emitted
  DONE. Orchestrator corrected and re-ran. **VERIFIED** (orchestration-break
  2026-11-17T22:23:26Z)
- **Plan-writer DONE with unresolved §7 (run 2 / 2026-11-20)**: 4 open decisions, emitted
  DONE. Orchestrator corrected to NEEDS-HUMAN. **VERIFIED** (orchestration-break
  2026-11-20T22:16:39Z)
- **Plan-writer pre-populated §9 (run 1 / 2026-11-17)**: §9 filled with milestone
  placeholders by plan-writer. Template rule not yet explicit. **VERIFIED** (orchestration-
  break 2026-11-17T22:23:26Z; "TODO: update exec-plan TEMPLATE.md" in entry)
- **Plan-reviewer ran without user confirmation (run 1 / 2026-11-17)**: Orchestrator
  proceeded to step 2 without stopping. **VERIFIED** (orchestration-break
  2026-11-17T23:00:11Z)
- **Orchestrator solicited merge (run 1 / 2026-11-18)**: Orchestrator prompted human to
  merge. Rule exists in RUNBOOK.md but was violated. **VERIFIED** (orchestration-break
  2026-11-18T19:29:13Z)
- **Question-resolver proposal in issue title (run 2 / 2026-11-21)**: Title too long;
  presented unapproved proposal. **VERIFIED** (orchestration-break 2026-11-21T00:08:06Z)
- **Fix-agent blocked on plan §3 edit (run 2 / 2026-11-25)**: Prior retry was interrupted;
  fix-agent could not edit §3. Required orchestrator to commit §3 change first. **VERIFIED**
  (orchestration-break 2026-11-25T06:15:11Z)
- **Incomplete PR body manual checks (steps 4.5/6.5 / 2026-11-24)**: Initial PR body listed
  only AC-15 (CORS); omitted on-device visual and navigation checks. Human prompted full
  checklist. **VERIFIED** (orchestration-break 2026-11-24T23:15:32Z and
  2026-11-24T23:24:36Z)
- **Four rounds of reviewer B blocking findings**: SyncSheet refresh required four separate
  fix rounds to reach APPROVED. Each round isolated a new failure mode. **INFERRED** (review
  round entries in §9; not an orchestration error but significant friction)

#### Improvements and follow-through

- **§9 pre-fill rule in TEMPLATE.md** (Problem: plan-writer pre-populated §9 in both runs)
  → "Process changes" item 1 · status: proposed
- **Plan-writer pre-flight checklist for §7** (Problem: plan-writer emitted DONE with
  unresolved §7 in both runs) → "Process changes" item 2 · status: proposed
- **Stop-after-every-step rule visibility** (Problem: orchestrator ran step 2 without
  confirmation) → "Process changes" item 3 · status: proposed
- **No-solicit-merge rule visibility** (Problem: orchestrator solicited merge at step 7.5)
  → "Process changes" item 4 · status: proposed
- **Question-resolver issue title format** (Problem: proposal placed in GitHub issue title)
  → "Process changes" item 5 · status: proposed
- **On-device visual checks required in implementer PR body** (Problem: PR body omitted
  visual checks) → "Process changes" item 6 · status: proposed
- **Codex browser access note in RUNBOOK.md** (Problem: Codex cannot launch Chromium;
  blocked implementation and fix work) → "Process changes" item 7 · status: proposed
- **Pre-commit §1–8 changes before fix-agent invocation** (Problem: fix-agent could not
  edit plan §3; required orchestrator intervention) → "Process changes" item 8 ·
  status: proposed

#### Feature outcomes

- **Shipped**: Extraction pipeline fully wired (request build → provider call → event
  resolution → `PendingExtraction` saved); read-only review cards with crop labels,
  event-type badges, notes, and linked-problem text; SyncSheet "Review →" link; `Back to
  Sync` and `Back to Journal` return navigation; offline-safe `#sync` fragment return path.
  Initial feature commit `b02c832`; HEAD `13ec796`.
- **Key technical choice**: Fragment-based return navigation (`#sync`) over query parameters
  for offline service worker compatibility — `#sync` strips after page load so existing
  precache entries cover Review and the reopened SyncSheet without sw.js changes (§11 D-112,
  commit `954dcb1`).
- **Verification summary**: 163 unit tests, 8+ e2e review specs including CI-gated offline
  reload regression, and 5 isolated Chromium navigation cases. CI test gate: 121 passed,
  3 pre-existing webkit skips. Live integration specs adapted to `{ events, usage }` contract.
- **Deferred checks**: Manual end-to-end linked-problem card verification deferred to
  Confirm/Done phase (§11; seeded Playwright covers stored link rendering). WebKit local
  suite tracked in issue #102.
