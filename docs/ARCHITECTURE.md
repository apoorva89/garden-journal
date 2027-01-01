# ARCHITECTURE

> This document is a guided tour of Garden Journal's source code. It follows the style described by Aleksey Kladov in [*ARCHITECTURE.md*](https://matklad.github.io/2021/02/06/ARCHITECTURE.md.html): a map of the codebase and its invariants, not a description of the tech stack. The goal is to answer "where is the code that does X, and what must never happen there?"

<!-- diagram placeholder -->

---

## 1. Overview

Garden Journal is a personal, offline-first PWA for tracking one user's growing season. There is no backend, no server, and no authentication. All data lives in IndexedDB on the device. See D-005, D-006, D-058.

The data falls into two kinds:

- **Ground state:** journal entries and photos. Written at save time; never needs the network.
- **Derived state:** weather for each entry, and structured crop events extracted from the entry text. Produced only when the user taps **Sync**. Extracted events reach the crop timeline only after the user confirms each one.

The network is used for three things, all directly from the browser: historical weather (Open-Meteo), AI extraction (the user's chosen provider, with their own API key), and location search (a geocoding API, Settings only). Saving never blocks on the network (D-010, D-045).

The core loop: write an entry, offline if needed. At a convenient time, sync it. Review each extracted event and confirm or dismiss it. Confirmed events and lessons are filed under the relevant crop, or as general notes shown in the Next Season tab.

---

## 2. Code map

Dependencies run one way: `app/` → `components/` → `lib/`. The rules are in §9.

### `lib/`

The data and logic layer. UI does not appear here.

| File | Purpose |
|---|---|
| `lib/db.ts` | IndexedDB schema and all reads and writes. The only module that touches IndexedDB, and the source of truth for stored types. See §3. |
| `lib/sync.ts` | Sync orchestrator. Runs the weather and extraction steps for unsynced entries and writes the results through `lib/db.ts`. See §4. |
| `lib/timeline/seasonSummary.ts` | Computes season summary boxes from the instance source and committed events (D-129, D-130). No database or network access. |
| `lib/review/problemLink.ts` | Defines `ProblemForLink` and groups open Problems by whether they match the selected crop, preserving order within each group (D-124). No DB or network access. |
| `lib/resolveInstances.ts` | Pure review helpers for crop and year matching. Auto-selects only a unique match and preserves existing selections (D-131). |
| `lib/review/cardState.ts` | Computes effective card values by overlaying edits on the extraction. Derives the stored outcome from status, extracted data and edits via `reviewOutcomeValue` (D-113). Holds the Confirm gate (resolved crop and instance for effective types other than general and lesson, D-094/D-095) and the Done gate. Manual cards (`extracted === null`) also require an event type and non-empty trimmed notes for Confirm (D-122). No DB or network access. |
| `lib/orchestrator/geocode.ts` | Geocoding client for location search in Settings. Exports `searchLocations`, `reverseGeocode`, and `GeoResult`. |
| `lib/orchestrator/weather.ts` | Placeholder for future weather network calls (weather sync currently in `lib/weatherSync.ts`). |
| `lib/orchestrator/ai.ts` | `runExtraction()` — reads provider config from Settings, calls the provider, logs token usage before validation, validates the response against `ExtractedEventSchema`, and returns validated events with response usage. `runEntryExtraction()` builds the request, resolves events, and saves the pending extraction. See §4 and §5. |
| `lib/ai/extractionSpec.ts` | One Zod schema for extracted events; the model's tool schema and the TypeScript type are both derived from it. See §5. |
| `lib/ai/requestBuilder.ts` | Turns a journal entry and its context into a provider-agnostic `ExtractionRequest` (system prompt, user message, tool definition) and a `labelMap` mapping ephemeral problem labels to database IDs. Pure function; no network or database access. See §5. |
| `lib/ai/eventResolver.ts` | Resolves validated events into pending reviews using roster names, problem labels, and the entry year; no database or network access. See §5. |
| `lib/ai/provider.ts` | `AIProvider` interface (`extract(request, config) → RawExtractionResult`) and `getProvider(providerId)` factory for Anthropic and OpenAI. `RawExtractionResult` carries `events: unknown` (untrusted until validated) and `usage`. |
| `lib/ai/anthropicProvider.ts` | `AnthropicProvider implements AIProvider`. Sends one forced-tool-call request to the Anthropic Messages API, parses the tool-use block into `events: unknown`, and maps the response usage object into `UsageData`. No DB access, no validation, no retries. |
| `lib/ai/openaiProvider.ts` | `OpenAIProvider implements AIProvider`. Sends one forced function call to Chat Completions, parses tool arguments into `events: unknown`, and maps usage into `UsageData`. |
| `lib/weatherSync.ts` | Open-Meteo client. Returns weather for a date and location; network errors return `null`. |
| `lib/resizeImage.ts` | Downscales and re-encodes photos before storage. Used wherever photos are accepted. |

### `app/`

Next.js App Router, fully static export; every page is a client component. Screens live in the `(tabs)` route group, which shares a tab shell: Journal, Crops, Next Season, Settings. `/` redirects to `/journal`. `/journal/sync?id=<entryId>` opens the extraction review, with `#sync` added for navigation from the SyncSheet (§4). `app/dev/` is a developer wipe route. `manifest.ts` and `sw-register.tsx` wire up PWA install and the service worker (§6, §7).

### `components/`

Shared UI building blocks. `components/journal/SyncSheet.tsx` is the view for sync: it lists unsynced entries and starts `lib/sync.ts` (§4). The rest is the tab bar, entry feed and cards, calendar strip, crop cards, and bottom sheets.

`components/DatePicker.tsx` keeps day, month and year provisional until Confirm. The Crop Timeline uses it for manual planting dates (D-132, D-133).

`components/crops/InstanceQuickCreate.tsx` is the shared form for creating an instance for a fixed crop and prefilled year (D-051, D-116).

`components/journal/EditEvent.tsx` is the Edit Event dialog in the extraction review. It has a searchable picker for existing crop types with inline crop creation for every event type except `general`.

### Build and PWA

| File | Purpose |
|---|---|
| `base-path.mjs` | Single source of truth for the app's subpath. GitHub Pages serves the site at `/garden-journal/`. Used by build config, manifest generation, and service worker registration. |
| `src/sw.js` | Service worker source. See §6. |
| `scripts/build-sw.mjs` | Post-build step that produces `out/sw.js`. See §6. |

### Tests

`lib/__tests__/` (unit) and `e2e/` (Playwright). See §8.

---

## 3. Data model

One IndexedDB database, `garden-journal`. Stores, indexes, and types are defined in `GardenDBSchema` in `lib/db.ts`; this document doesn't duplicate them.

There is no migration path. `openGardenDB()` creates all stores in a single `upgradeneeded` handler, and a schema change requires wiping the database (D-034, D-081). Read indexes are single-field. Compound indexes are allowed only to enforce uniqueness (D-134). Each crop instance requires a trimmed, nonblank label. The unique index `by-cropType-label-variety-year` covers `['cropTypeId', 'label', 'varietyKey', 'year']`. Queries that need more than one dimension fetch by one index and filter in memory (D-037).

### Denormalized fields and their cascade rules

On every instance create and update, `lib/db.ts` recomputes `varietyKey` from the trimmed, case-sensitive variety. Missing or blank input leaves `variety` absent and sets `varietyKey` to `''` so IndexedDB indexes those records too. Different varieties can share a bed and year. Timeline links and events use the instance ID.

| Field | Derived from | Why | Rule |
|---|---|---|---|
| `JournalEntry.yearMonth` | `date` | Month queries use a direct index lookup | Set on create. A date edit must update it, together with `EntryPhoto.entryDate`, in one transaction: `updateJournalEntryAndPhotoDates` (D-025). |
| `EntryPhoto.entryDate` | the entry's `date` | Keep the entry date available on each photo | Set on create. Same cascade as above. |
| `CropEvent.cropTypeId` | `CropInstance.cropTypeId` | Direct crop-type cover lookup | Optional and immutable. `createCropEvent` copies it on create (D-137). |
| `CropEvent.year` | `date` | Open-problem queries filter by year without a join | Set on create (D-026). |
| `GeneralNote.date` | the entry's `date` | General-note dates match their entry for display and cascade accuracy | Set on create. A date edit must update all `GeneralNote` records for the entry in the same transaction as the entry and its photos (D-083). |
| Entry weather | the entry's `date` | Weather is fetched for the date the entry records | Cleared on a date edit. Refreshed only by a user-started "Refresh weather" action on the detail view (D-090). |
| `CropEvent.entryId` | set at commit from the entry, or `null` for manual planting events (D-132) | Links a reviewed event back to its source entry | Set on commit (D-084). Committed event dates do not cascade from the entry; they change only through the 12b proposal (D-089). |
| `JournalEntry.needsSync` | the entry's weather, text and `extractionReviewedAt` | `by-needsSync` lists unsynced entries without scanning the store | Written as 1 on create. Cleared, never set again, when the entry has weather and either no text or `extractionReviewedAt`. Applied after every write to weather or `extractionReviewedAt` (D-097). Edits never set it (D-090). |

### Sparse `needsSync` index (D-022)

New entries are written with `needsSync: 1`. IndexedDB leaves a record out of an index when the indexed field is absent, so `by-needsSync` contains only unsynced entries and finding them never scans the whole store. To mark an entry synced, delete the field. Setting it to `0` would keep the entry in the index.

### Photo storage

Photos are resized before storage and stored as `ArrayBuffer`, not `Blob`, because WebKit's Blob storage in IndexedDB is unreliable. `toStored` and `fromStored` in `lib/db.ts` convert at the boundary, so callers only ever see `Blob`.
Entry photos remain in their own store (D-020). D-137 removes crop tags and their index. Cover reads query `cropEvents` by `by-cropTypeId` for the grid or `by-cropInstanceId` for a single planting. In descending event date order, the first event with photos supplies its first `entryPhotos` ID. Without a cover the UI shows a colour swatch.

`photo` is a storage-only `CropEvent.type` outside the extraction schema. The review transaction starts writing photo assignments and crop type IDs in 8e-6c.

---

## 4. Sync pipeline

Sync starts from the Journal tab **Sync** button (D-010), or from the per-entry **Refresh weather** action on the detail view, which runs only the weather step. `lib/sync.ts` runs it; `SyncSheet` is the view that lists unsynced entries and starts the sync.

For each unsynced entry there are two independent steps:

- **Weather.** Fetched from Open-Meteo using the location in Settings and written back to the entry. Weather is written whether or not extraction runs (D-055). A failed fetch yields no weather for that entry and does not stop the sync.
- **Extraction.** Text entries with complete AI configuration and without a completed review or stored extraction are eligible. `runEntryExtraction` reads the roster and the entry year's open problems, resolves problem crop names, then builds the request. It calls `runExtraction`, resolves validated events against the roster and the request's problem label map, and stores one `PendingExtraction` with one pending `EventReview` per event (D-030). When usage is absent, the review stores `usage: null` and no usage log is written. Transport or validation failures leave the entry unsynced and report a failed AI step. A later user-started sync can try again.

A row with a stored extraction links to the interactive review at `/journal/sync?id=<entryId>#sync`. It displays the entry text and cards with the crop name, event type, notes, and linked problem reference. Crop and problem display values come from stored resolved IDs. “Back to Sync” links to `/journal#sync`, which opens the sheet independently of browser history. The fragment stays out of the service worker's cache lookup, so both routes can reload offline. Direct reviews and the “No extraction to review” empty state link to `/journal` with the sheet closed. On load, `resolveInstances` in `lib/resolveInstances.ts` checks unresolved crop-event cards against the resolved crop and the year of the resolved date. A single match is selected automatically and the card shows its label, optional variety and year. With multiple matches, the card stays unresolved until the gardener chooses by label, optional variety, year and source or opens `InstanceQuickCreate` from the picker. The picker remains available to change the selection. Source is display context only (D-131). With zero matches, the notice opens `InstanceQuickCreate` directly. The view persists automatic, selected and newly created instance IDs in the pending extraction. Confirm stays disabled until the instance ID is saved. General and lesson cards skip this check. Entry text stays read-only (D-072). Confirm, Dismiss, and Undo each write the updated `EventReview.status` back to the `PendingExtraction` via `savePendingExtraction`. Each card has an Edit action. Saving stores changed event type and notes in `EventReview.edits` alongside the original `extracted` event and returns the card to pending. The Edit dialog lets users search existing crops or create a crop type inline. Save stores the selection in `EventReview.resolvedCropTypeId` and clears it for `general` events. The picker displays the selection even when search hides its row. When the crop changes, Save clears the old `resolvedInstanceId`. Only cards that write a crop event look up an instance for the entry’s year. General and lesson edits always clear the instance. On load, the notice and quick creation continue to use the resolved date’s year, which can differ from the entry year. An inline-created crop type persists even if the edit is cancelled. Treatment cards can be confirmed without a linked Problem (D-120). Edit Event lets the gardener keep, change, clear or add a link. `getOpenProblemsForLinking` reads committed open Problems for the entry year. `orderProblemsForLink` in `lib/review/problemLink.ts` puts matches for the selected crop first. A saved link outside the open list remains visible as a disabled option. These actions make no provider or weather calls. `lib/review/cardState.ts` holds the Confirm-enable and Done-gate predicates. Done is enabled once all cards are decided, including for an empty extraction. In one transaction, `commitReview` saves confirmed cards as crop events, general notes or crop lessons, resolves selected linked problems, writes one `ReviewOutcome` per card including dismissals, sets `extractionReviewedAt`, applies the D-097 `needsSync` rule and deletes the `PendingExtraction` (D-127).

“Add missed event” opens Edit Event on a blank pending card dated to the entry. Its `extracted` is null and its values come from `edits` alone. The first Save appends it to the pending extraction. Closing without saving discards a new draft. Cancelling a later edit preserves the saved card. Manual cards require a type and non-blank notes for Confirm in addition to the usual crop and instance checks (D-122).

`needsSync` clears when the entry has weather and either has no text or has `extractionReviewedAt` (D-097). The rule is applied after every write to `weatherC` or `extractionReviewedAt`, so the order of the two steps does not matter. The `PendingExtraction` is deleted in the Done transaction. Re-running extraction discards the `PendingExtraction` and warns if any confirmed card, including manually added cards, would be lost. A review is stale if the entry was edited after the extraction was created (`entry.updatedAt > pendingExtraction.createdAt`); the cards are shown but Confirm and Done are disabled until the user chooses Keep or Re-run (D-096). A date edit is an exception: the save transaction patches only `resolvedDate` on each pending card (calling `resolveDate` per card; all other fields preserved) and advances `PendingExtraction.createdAt` to match `entry.updatedAt`, so the staleness check does not fire (D-125).

SyncSheet lists the entries with needsSync set, oldest first, with a weather state and an AI state per row. Failed states last for the session. A reopened sheet rebuilds its rows from stored data. An in-flight guard in lib/sync.ts allows one run at a time.

---

## 5. AI trust boundary

Entry text is untrusted input to the model: a pasted web page or a crafted note can contain instructions. These rules apply to any provider implementation. Defenses are layered, and only the last is a guarantee:

1. **Data tags (D-064).** User-written content (entry text, `nextSeasonNote`, crop names, problem excerpts) is wrapped in explicit data tags, and the system prompt tells the model not to follow instructions inside them.
2. **Forced tool call.** The model must answer through a tool schema, which constrains the shape of its output.
3. **Validation (D-060).** Every response is parsed against `ExtractedEventSchema` before use.
4. **No database IDs (D-062, D-063).** The model sees and emits names and ephemeral labels only: `matchedRosterName` is a crop name, `linkedProblemRef` is a per-call label such as `P1`. App code resolves both to database IDs after parsing, so no ID from a model response is ever written directly.
5. **Human confirm.** Nothing reaches `cropEvents`, `generalNotes`, or `CropType.lessons` until the user taps Confirm on that card. A prompt injection that produces a plausible extraction can still only reach the database through the user's own approval.

### Request building

`lib/ai/requestBuilder.ts` contains `buildExtractionRequest()`, a pure function that takes a `BuildExtractionInput` (entry text, entry date, next-season note, crop roster, open problems) and returns a provider-agnostic `ExtractionRequest` plus a `labelMap`. `openProblems` is typed as `OpenProblemInput[]` — each element is a `CropEvent` augmented with a resolved `cropName` string; the caller (8d-5) looks up the name before calling the builder. Each open problem appears in the prompt as `P1 (crop name, date): excerpt` (D-063). The `ExtractionRequest` holds the system prompt, user message, and tool definition. The prompt reserves `general` for content with no specific crop and uses `observation` for crop-specific activity that fits no more specific type (D-117). It distinguishes sowing seeds (`sown`), collecting a sapling (`nursery_pickup`), and moving a plant to its final outdoor location (`transplanted`) from one another and from `observation` (D-129). Wire-format translation to a specific provider's API shape is left to the provider layer (8d-3). The `labelMap` maps ephemeral labels (`P1`, `P2`, …) to database IDs so the event resolver (8d-4) can link model-returned labels back to real records without the model ever seeing a database ID (D-103).

### Event resolution

`resolveExtractedEvents(events, roster, labelMap, entryDate)` in `lib/ai/eventResolver.ts` returns one pending `EventReview` per validated event in input order, preserving `extracted` unmodified. Crop names match exactly after trimming and lowercasing (first roster match wins); general events skip crop resolution. Problem references resolve only through own keys of the call's label map, including for general events. Unknown names and labels resolve to null. Each review gets a fresh ID, a null instance ID, and no edits. The required `EventReview.resolvedDate` keeps a valid `YYYY-MM-DD` in the entry's calendar year and otherwise falls back to the entry date. 8e-3 consumes its year for instance resolution; 8e-5 uses it for the committed event date/year (D-108). This function writes nothing; the raw label remains only in the preserved extraction audit data.

### One schema, three outputs

`lib/ai/extractionSpec.ts` defines `ExtractedEventSchema` once. The tool definition sent to the model, the runtime validator, and the TypeScript type are all derived from it, so they cannot drift apart. Never hand-write a second schema or type for extracted events.

### Provider call and log-before-validate runner

`runExtraction()` in `lib/orchestrator/ai.ts` is the orchestration seam between the sync pipeline and the AI provider. It:

1. Selects the provider implementation with `getProvider(settings.aiProvider)`.
2. Calls `provider.extract(request, { model, apiKey })`. If the provider throws (transport failure), the error propagates immediately — no usage log is written.
3. If the provider returns and `usage` is non-null, writes one `ApiUsageLog` to IndexedDB via `addApiUsageLog` **before** validation, so a billed call is never lost (D-067).
4. Validates `raw.events` against `z.array(ExtractedEventSchema)` and returns the parsed events with the normalized token counts from that response, or null usage when counts are absent. A validation failure throws after the usage log has already been written.

`getProvider` selects Anthropic or OpenAI from Settings. Each adapter translates the extraction request into its own wire format. OpenAI maps `input_schema` to `parameters` (D-103). The adapters fetch and parse responses. Database access and validation belong to the orchestrator (invariant I-3). The separation mirrors the weather split: `fetchWeatherForDate` is network-only, the orchestrator writes.

### API keys and provider config

API keys are entered in Settings and stored in `Settings.apiKeys` in IndexedDB. They leave the device only as the Authorization header on a request from the browser to the provider. There is no proxy. Provider and model are Settings values, never hard-coded.

---

## 6. Service worker and offline

Next's static export does not produce a service worker. `scripts/build-sw.mjs` builds it after `next build`: Workbox's `injectManifest` fills in the precache list from `out/`, then Rollup bundles the result into a single `out/sw.js`. Every precached URL is prefixed with `BASE_PATH`. Registration happens in production only (`app/sw-register.tsx`).

Runtime strategy:

- **Precache everything.** The app works fully offline after first load.
- **One app shell.** Navigations are served from the precached `index.html`, except paths under `/_next/` and `/api/`.
- **No runtime caching.** Open-Meteo, AI provider, and geocoding requests are never cached and need the network.

### Sharp edges

- **`skipWaiting` is not called.** A newly deployed worker installs but waits until every window of the app is closed, so users see new code only after closing and reopening the app. Whether this is deliberate is tracked in [#18](https://github.com/apoorva89/garden-journal/issues/18).
- **The navigation denylist has edge cases** with the static export's URL structure. Test navigation on-device before changing it (D-082).

---

## 7. Platform notes

### iOS storage (D-079)

On iOS, Safari and the installed home-screen app use separate storage sandboxes, even for the same origin. Data written in one is invisible to the other.

The two also differ in durability. Safari deletes a site's script-writable storage, IndexedDB included, after seven days of Safari use without interaction with the site. Home-screen apps are exempt and have their own usage counter. All data lives in IndexedDB with no server copy, so the installed app is the only safe way to use Garden Journal on iOS. Test on-device only in the installed app.

### Base path and installed copies (D-077)

`start_url` and `scope` in `app/manifest.ts` are both `BASE_PATH + '/'`. Changing the base path breaks installed copies of the app.

---

## 8. Testing, errors, and build

### Testing

Tests sit at two boundaries, plus manual checks.

- **`lib/` (Vitest).** Node environment; no DOM is needed. `openGardenDB` takes an `IDBFactory` parameter, and each test passes a fresh `fake-indexeddb` instance, so every test gets an isolated in-memory database. These tests cover data-layer queries and cascades, schema parsing, and the weather client with `fetch` stubbed. They use no network.
- **UI (Playwright).** The e2e specs in `e2e/` run in Chromium and WebKit. They cover navigation, the entry and crop flows, settings, and the service worker.
- **On-device.** Manual, in the installed home-screen app, after each phase. Checks in a Safari tab don't count (§7).

### Error handling

Network failures degrade a feature; they never block saving. Save paths make no network calls.

- A failed weather fetch returns `null`. That entry gets no weather and sync continues.
- A failed or invalid AI response saves nothing and shows a Retry button. The code never retries automatically. Usage for a billed call is still logged (§4), so a failed call leaves nothing half-written.

### Build and deploy

`npm run build` runs `next build` (static export to `out/`), then `scripts/build-sw.mjs`. Both must succeed. CI (`.github/workflows/deploy.yml`) runs the unit and e2e tests, builds, and deploys `out/` to GitHub Pages at `/garden-journal/`. A failing test blocks deploy.

---

## 9. Invariants

These must not be violated. Coding agents should check this list before writing code that touches the relevant paths.

### Layering

1. Dependencies run one way: `app/` → `components/` → `lib/`. `lib/` never imports from `components/` or `app/`, and `components/` never imports from `app/`.
2. Only `lib/db.ts` touches IndexedDB.
3. Network-facing modules (`lib/weatherSync.ts`, `lib/orchestrator/geocode.ts`, AI providers) never touch the database. The sync orchestrator reads and writes; they only fetch.
4. Network calls originate in `lib/`.

### Storage

5. All writes go to IndexedDB first. Save paths make no network calls.
6. No migration code. The `upgradeneeded` handler creates all stores from scratch, with no version checks. A startup `isSchemaValid` check detects when the local DB is missing a store or index; it is not a migration (D-101). If it fails, the app blocks on a wipe prompt before any data is read.
7. A date edit updates the entry, all its photos' `entryDate`, and all its `GeneralNote` dates in one `readwrite` transaction spanning the stores (§3). If a `PendingExtraction` exists for the entry, the same transaction patches only `resolvedDate` on each pending card (via `resolveDate` per card; all other fields preserved) and advances `PendingExtraction.createdAt` (D-125).
8. `needsSync` is `1` or absent, never `0` or `false` (§3).
9. Photos are stored as `ArrayBuffer`; the store never contains a `Blob` (§3).
10. Queries use single-field indexes. Compound indexes may only enforce uniqueness (§3, D-134).
11. Every create, update, and delete function in `lib/db.ts` returns the affected record (D-036).

### Network, sync, and AI

12. No backend or proxy. External calls go directly from the browser to Open-Meteo, a geocoding API, and the AI provider.
13. Weather and AI calls happen only in the sync orchestrator, started by the user, never at save.
14. Nothing reaches `cropEvents`, `generalNotes`, or `CropType.lessons` until the user confirms that card.
15. The model never sees database IDs. `matchedRosterName` is a name and `linkedProblemRef` is an ephemeral label; app code resolves both after parsing.
16. User-written text in the extraction prompt (entry text, `nextSeasonNote`, crop names, problem excerpts) is wrapped in explicit data tags.
17. `ExtractedEventSchema` is the single source for extraction types. Derive the tool schema and the TypeScript type from it; never write a second one.
18. Provider and model are Settings values. No provider name or model ID appears in source code.
19. No automatic AI retries.
20. Geolocation is one-shot, requested only on user tap. `watchPosition` is never used.

### Modal dialogs

21. Every modal dialog and sheet uses the shared `<Modal>` in `components/Modal.tsx`. It locks background scrolling while open and restores the original page position on close. SchemaGuard replaces the page and is exempt (D-123).

### iOS viewport

22. All `<input>`, `<select>`, and `<textarea>` elements must render at ≥ 16 px (1 rem). Never apply `text-sm`, `text-xs`, or any arbitrary size below `1rem` directly to these elements — iOS Safari auto-zooms the viewport on focus and does not restore it on blur. Use `text-base` or larger. `app/globals.css` sets a `@layer base` fallback for elements without an explicit size class, but explicit Tailwind utilities override it, so the rule must be followed in source.
