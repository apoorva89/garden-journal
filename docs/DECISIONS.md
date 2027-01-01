# Decisions

This log records the product and technical decisions behind Garden Journal, including decisions that were later replaced. It is the project's design history: the build plan describes what is being built now, and this file explains why.

**How to read an entry**

- **ID** is stable and never renumbered. Superseded entries keep their ID and point to the entry that replaced them.
- **Type** is *Product* (scope, user-facing behavior) or *Technical* (how it's built).
- **Status** is one of: Current · Superseded by D-xxx · Deferred · Planned, not built · Out of scope for now.
- **Phase** is where the decision was made or first applied, or "Cross-cutting". "Screen spec" means the original screen specification that preceded the phased build plan.
- **Alternatives** lists only options that were actually considered at the time. "Not recorded" means none were written down.
- *(unverified)* marks an entry that describes built behavior but hasn't yet been checked against the code. Entries for behavior that isn't built yet, and superseded entries, don't carry the tag.

Entries written before this log existed have no dates. New entries include a **Date** field.

**Sections**

1. [Product scope](#product-scope)
2. [Data model](#data-model)
3. [Entry & crop UI](#entry--crop-ui)
4. [Sync & AI](#sync--ai)
5. [Infrastructure & testing](#infrastructure--testing)

---

## Product scope

### D-001 — Three bottom tabs: Journal, Crops, Next Season
**Type:** Product
**Status:** Superseded by D-003
**Phase:** Screen spec
**Context:** The original screen spec needed top-level navigation for a mobile-first app.
**Decision:** A bottom tab bar with three tabs: Journal, Crops, and Next Season. Settings had no tab.
**Why superseded:** Settings grew to hold AI provider configuration, API keys, location, and the database wipe control, and needed to be reachable from any screen.

### D-002 — Settings reached from a gear icon on the Journal header
**Type:** Product
**Status:** Superseded by D-003
**Phase:** 7c
**Context:** When the Settings screen was planned, the three-tab bar from D-001 was already in place.
**Decision:** Reach Settings through a gear icon in the Journal tab header, as a non-tab route, to avoid crowding the tab bar.
**Why superseded:** A gear icon on one screen makes Settings reachable only from that screen. A tab stays fixed at the bottom and is reachable from every screen.

### D-003 — Four bottom tabs: Journal, Crops, Next Season, Settings
**Type:** Product
**Status:** Current
**Phase:** 7c
**Context:** Settings needed a home once it held AI configuration and location (D-008).
**Decision:** The bottom tab bar has four tabs: Journal, Crops, Next Season, and Settings.
**Alternatives:** A gear icon on the Journal header (D-002).
**Consequences:** Settings is one tap away from any screen. The tab bar carries four items instead of three.

### D-004 — Core design principles
**Type:** Product
**Status:** Current
**Phase:** Screen spec
**Context:** The app needed a small set of principles to guide screen-level choices.
**Decision:** Five principles:
- **Photo-forward:** images are large and prominent throughout.
- **Offline-first:** every write goes to IndexedDB immediately, with no network dependency.
- **Free-form input:** no rigid forms; AI extracts the structure.
- **Verify before commit:** nothing reaches a crop timeline without the user's confirmation.
- **Crop roster as anchor:** the list of crops is used for photo tagging and as AI context.

**Alternatives:** Not recorded.
**Consequences:** Most later decisions trace back to one of these, especially offline-first (D-045, D-055) and verify before commit (D-064, D-069).

### D-005 — Single user, no auth, local-first
**Type:** Product
**Status:** Current
**Phase:** Cross-cutting
**Context:** The app is a personal garden journal used on one phone, and the first goal is a working MVP.
**Decision:** For the MVP: one user, no accounts or authentication, and all data stored locally on the device. Authentication may be added in a later phase.
**Alternatives:** Not recorded.
**Consequences:** No sign-in flow or server. Several simplifications depend on this, including no migrations (D-034) and an always-visible wipe button (D-081). Adding authentication later would likely need a server, which would reopen D-006.

### D-006 — No remote database
**Type:** Technical
**Status:** Current
**Phase:** Cross-cutting
**Context:** An earlier version of the project used Firebase.
**Decision:** No remote database. IndexedDB on the device is the only data store. Chosen for simplicity and because it costs nothing to run.
**Alternatives:** Firebase, which was used earlier and dropped because of reliability problems.
**Consequences:** Data can't be shared across devices. It exists only on one device, with no backup (D-017).

### D-007 — Settings holds location and last frost date only
**Type:** Product
**Status:** Superseded by D-008
**Phase:** Screen spec
**Context:** The original spec needed global configuration for weather lookups and reminder context.
**Decision:** Settings has two fields: a location, used for historical weather, and an optional last frost date, used as context when setting reminder dates.
**Why superseded:** Sync & Verify needs AI provider configuration and API keys, and the weather API needs coordinates rather than a place name (D-052). There was also no phase that built Settings at all, which blocked testing sync.

### D-008 — Expanded Settings fields
**Type:** Product
**Status:** Current
**Phase:** 7c
**Context:** Sync & Verify can't be tested without somewhere to enter AI configuration and a location.
**Decision:** Settings is a single record containing location name, latitude and longitude, optional last frost date, AI provider, AI model, and API keys per provider. Each field saves on blur; there is no Save button. The database wipe control also lives here (D-081).
**Alternatives:** A separate Save button, rejected to match the app's no-friction, save-immediately behavior elsewhere.
**Consequences:** Placement of the screen is covered by D-003. How location is captured is covered by D-054.

### D-009 — Last frost date is manual and optional
**Type:** Product
**Status:** Current
**Phase:** 7c addendum
**Context:** When location capture was improved (D-054), the last frost date field was reviewed alongside it.
**Decision:** Last frost date stays a plain, optional date input. It is never derived automatically.
**Alternatives:** Automatic derivation was explicitly excluded; the reasoning was not recorded.
**Consequences:** None beyond the field staying as it is.

### D-010 — Sync starts from a manual button
**Type:** Product
**Status:** Current
**Phase:** 8b
**Context:** The original spec had sync start either manually or automatically on wifi detection.
**Decision:** Sync starts only when the user taps a button.
**Alternatives:** Automatic trigger on wifi detection (screen spec).
**Consequences:** No network call happens without explicit user intent, which matches the retry policy (D-068).

### D-011 — Reminders through iOS Reminders deep links
**Type:** Product
**Status:** Deferred
**Phase:** Screen spec
**Context:** The original spec called for "Save as Reminder" on Crop Type lessons, "Set Reminder" on the Next Season tab, and recurring reminders on the Care tab, all through deep links into the iOS Reminders app.
**Decision:** All reminder UI is deferred until after the core loop is complete. When picked up, it will be designed in one pass across Next Season and Care. Recorded design notes:
- A `reminderSet` flag (or richer state) on `Lesson`, set optimistically when the deep link fires, with no check that the user saved the reminder.
- A shared `buildReminderDeepLink()` helper so each screen doesn't build its own URL.
- A decision on whether `CareTask` needs its own reminder state, since care reminders recur and lesson reminders are one-off.

**Alternatives:** Not recorded.
**Consequences:** The Crop Type screen was built without its reminder button.

### D-012 — Crop Timeline has three tabs: Timeline, Issues, Care
**Type:** Product
**Status:** Current
**Phase:** 9
**Context:** The Crop Timeline screen shows the full season for one crop instance. The original spec gave it three tabs. The first build plan described only Timeline and Issues, with Care as a separate later phase; the current plan restores Care as the third tab.
**Decision:** Three tabs:
- **Timeline:** all events, oldest to newest.
- **Issues:** Problem and Fix events grouped into threads, with unresolved problems first.
- **Care:** care tasks for this instance.

**Alternatives:** Not recorded.
**Consequences:** Not yet built. Care tab contents are deferred (D-013). Issues depends on the stored `resolved` flag (D-028).

### D-013 — Care tab purpose
**Type:** Product
**Status:** Deferred
**Phase:** 11
**Context:** Two different intents for the Care tab were recorded and never reconciled:
- **Informational:** editable cards per crop instance with name, free-text schedule, product, and dosage. No reminders, no calculation.
- **Care management:** tasks scheduled by interval or specific date, application history, a "Done, remind me again" action that computes the next due date, and reminder integration.

**Decision:** Deferred. The intent will be chosen when the Care tab is picked up.
**Alternatives:** The two intents above.
**Consequences:** The `CareTask` schedule format is deferred with it (D-040).

### D-014 — Next Season shows a "General" card for crop-less lessons
**Type:** Product
**Status:** Planned, not built
**Phase:** 10
**Context:** Some next-season thoughts don't name a crop. These are stored as `GeneralNote` records with `isLesson: true` (D-032).
**Decision:** The Next Season tab shows a "General" card at the top, listing `GeneralNote` lessons, above the lessons grouped by crop type.
**Alternatives:** Not recorded.
**Consequences:** This is required, not optional polish. A lesson event with no resolved crop also commits as a `GeneralNote` with `isLesson: true` (D-087).

### D-015 — Display for non-lesson general notes
**Type:** Product
**Status:** Deferred
**Phase:** 10
**Context:** Garden-wide observations with no crop are stored as `GeneralNote` records without `isLesson` (D-032).
**Decision:** No screen displays them yet.
**Alternatives:** Not recorded.
**Consequences:** These notes are stored but not visible anywhere in the app until a display is designed.

### D-016 — Crop card cover photos seeded from the internet
**Type:** Product
**Status:** Superseded by D-020
**Phase:** 2
**Context:** Crops tab cards need a background photo, including for crops the user hasn't photographed yet.
**Decision (considered):** Seed each crop type's cover photo from an internet image source.
**Why superseded:** Moving photos into their own store with a tag index (D-020) made it cheap to use the user's own most recent tagged photo. Crops without a photo fall back to a solid color picked deterministically from the crop name.

### D-017 — No export or backup during build and testing
**Type:** Product
**Status:** Current
**Phase:** Cross-cutting
**Context:** Data lives only on one device (D-006), and schema changes wipe it (D-034).
**Decision:** No export or backup feature while the app is being built and tested. To be revisited before the first release, together with the migration policy.
**Alternatives:** Not recorded.
**Consequences:** Accepted: the developer's own journal entries are lost on each wipe.

### D-018 — "Save as lesson" from timeline events
**Type:** Product
**Status:** Out of scope for now
**Phase:** 9
**Context:** The original spec included a "Save as lesson" button on Observation, Problem, Fix, and Harvest events in the Crop Timeline.
**Decision:** Not built for now. Lessons come from AI extraction, the "Notes for next season" field, and manual entry on the Crop Type screen.
**Alternatives:** Not recorded.
**Consequences:** If added later, it would write through `addLessonToCropType` like the other sources (D-033).

---

## Data model

### D-019 — Photos embedded in JournalEntry
**Type:** Technical
**Status:** Superseded by D-020
**Phase:** 2
**Context:** Journal entries have photos, each tagged with zero or more crop types.
**Decision:** Store photos as an array inside each `JournalEntry`. To find the latest photo for a crop type, scan entries newest-first and return the first photo with a matching tag.
**Why superseded:** Finding photos by crop required loading journal entries in bulk. A separate store with an index on crop tags finds them without loading any entries.

### D-020 — EntryPhoto is its own store, indexed by crop tag
**Type:** Technical
**Status:** Current
**Phase:** 2
**Context:** Crop cards and headers need the latest photo for a crop type.
**Decision:** `EntryPhoto` is its own object store. `JournalEntry` holds `photoIds[]`. A `multiEntry` index `by-cropTypeId` on the `cropTypeIds` array makes each photo reachable by any of its tags. Each photo has its own `createdAt` for sorting.
**Alternatives:** Photos embedded in the entry (D-019). Internet-sourced cover photos (D-016).
**Consequences:** `getLatestPhotoByCropType` reads only that crop's photos, then sorts in memory (D-037).

### D-021 — Track unsynced entries via index on `syncedAt`
**Type:** Technical
**Status:** Superseded by D-022
**Phase:** 2
**Context:** Sync & Verify needs to list entries not yet synced.
**Decision:** Index `JournalEntry.syncedAt`; `null` means unsynced.
**Why superseded:** IndexedDB doesn't index records whose key value is `null`, so this index can't return unsynced entries without a full table scan.

### D-022 — Sparse `needsSync` index
**Type:** Technical
**Status:** Current
**Phase:** 2
**Context:** Listing unsynced entries should not scan the whole journal.
**Decision:** New entries are written with `needsSync: 1`. The field is removed when the entry is synced. An index `by-needsSync` covers only records where the field exists, so `getUnsyncedEntries` reads only unsynced records. `syncedAt` is kept as a timestamp.
**Alternatives:** An index on `syncedAt` (D-021).
**Consequences:** When `needsSync` is cleared is covered by D-097.

### D-023 — IDs, test injection, and database singleton
**Type:** Technical
**Status:** Current
**Phase:** 2
**Context:** The data layer needed ID generation and a way to test against a fake IndexedDB.
**Decision:** IDs come from nanoid. `openGardenDB()` takes an injectable `IDBFactory`, defaulting to the browser's; tests pass a fresh fake-indexeddb factory per test. The app uses a module-level promise so the database opens once.
**Alternatives:** Not recorded.
**Consequences:** Each test gets a clean in-memory database.

### D-024 — `yearMonth` denormalized on JournalEntry
**Type:** Technical
**Status:** Current
**Phase:** 2
**Context:** The Journal tab shows one month at a time.
**Decision:** Each entry stores `yearMonth` (`YYYY-MM`), derived from `date` at write time and indexed.
**Alternatives:** Not recorded.
**Consequences:** `getEntriesByMonth` is a single index lookup. Any date edit must update `yearMonth` too (D-049).

### D-025 — `EntryPhoto.entryDate` denormalized
**Type:** Technical
**Status:** Current
**Phase:** 7
**Context:** Yearly instance cards on the Crop Type screen need a photo from that year, and photos didn't carry their entry's date.
**Decision:** Each `EntryPhoto` stores `entryDate`, copied from its entry at creation. `getLatestPhotoByCropTypeAndYear` filters on it. Older photos without `entryDate` are excluded rather than causing an error.
**Alternatives:** Not recorded.
**Consequences:** Editing an entry's date must update its photos' `entryDate` in the same transaction (D-049).

### D-026 — `CropEvent.year` denormalized
**Type:** Technical
**Status:** Current
**Phase:** 8a
**Context:** Open problems are scoped to one season (D-028).
**Decision:** Each `CropEvent` stores `year`, derived from `date` at write time.
**Alternatives:** Joining through `CropInstance` to find the year.
**Consequences:** Queries can filter by season without a second read.

### D-027 — Open problems are problems with no linked fix
**Type:** Technical
**Status:** Superseded by D-028
**Phase:** 2
**Context:** Sync & Verify needs a list of open problems so a new Fix can be linked to one.
**Decision:** `getOpenProblemsByType(cropTypeId)` returned Problem events that had no Fix event linked to them, computed by querying problems and fixes and comparing the two sets.
**Why superseded:** A linked fix doesn't mean the problem is resolved, because a fix can fail. The rule also needed two queries and a set comparison on every call.
**Note:** `getOpenProblemsByType` is still in the code but nothing calls it. Open-problem lookups use `getAllOpenProblems` (D-028).

### D-028 — Stored `resolved` flag, set only by the user
**Type:** Technical
**Status:** Current
**Phase:** 8a
**Context:** Problem status needs to be reliable for linking fixes and for the Issues tab.
**Decision:** Problem events store `resolved`, defaulting to `false`. It becomes `true` only through explicit user action: the checkbox when confirming a Fix (D-071) or a toggle on the Issues tab. `getAllOpenProblems(year)` reads the `by-type` index for problems and filters in memory to unresolved ones from that year. Problems don't carry across seasons.
**Alternatives:** Inferring resolution from a linked fix (D-027).
**Consequences:** One index read per call. Problems can be resolved without any fix, and reopened.

### D-029 — `JournalEntry.updatedAt`
**Type:** Technical
**Status:** Superseded by D-085
**Phase:** 8a
**Context:** An entry can be edited after its AI extraction has been run.
**Decision:** Each entry stores `updatedAt`, bumped on any change to text or photos.
**Alternatives:** Not recorded.
**Consequences:** Used to detect a stale pending extraction (D-073).
**Why superseded:** The detail view (D-049) adds editing of `nextSeasonNote` and `date`, both of which should bump `updatedAt`. Photo and tag changes were excluded from the staleness signal.

### D-030 — PendingExtraction persists review state
**Type:** Technical
**Status:** Superseded by D-086
**Phase:** 8a
**Context:** Reviewing extracted events can be interrupted, and each extraction is a paid API call.
**Decision:** A `PendingExtraction` record per entry holds the extraction, token usage, and `createdAt`. Per-event review state (`EventReview`) is embedded in it as an array; `EventReview` has no store of its own. Reopening an entry resumes the saved review instead of calling the API again.
**Alternatives:** Not recorded.
**Consequences:** Closing the app mid-review loses nothing, and never causes a second charge.
**Why superseded:** The Done transaction now deletes the `PendingExtraction`. `EventReview.extracted` is nullable to support manually added cards. A new `acknowledged` field supports the Keep option in stale reviews.

### D-031 — ApiUsageLog
**Type:** Technical
**Status:** Current
**Phase:** 8a
**Context:** API usage should be recorded even though there is no usage UI yet.
**Decision:** An `ApiUsageLog` store records entry ID, date, provider, model, input and output tokens, and numeric provider usage fields in `rawUsage`. OpenAI records the top-level token counts and maps cached prompt tokens to `cache_read_input_tokens`. OpenAI reasoning-token details (`completion_tokens_details`) are omitted (D-109).
**Alternatives:** Not recorded.
**Consequences:** No pruning. At one user's scale, years of daily entries stay small.

### D-032 — GeneralNote for crop-less content
**Type:** Technical
**Status:** Superseded by D-087
**Phase:** 8a
**Context:** Some journal content doesn't concern any crop, but `CropEvent` requires a crop instance.
**Decision:** Crop-less content is stored as a `GeneralNote` (`id`, `entryId`, `date`, `text`, optional `isLesson`). `CropEvent.cropInstanceId` stays required.
**Alternatives:** Making the crop optional on `CropEvent`, or forcing the user to pick a crop. Neither was adopted.
**Consequences:** Lessons marked `isLesson` appear on Next Season (D-014). Other general notes have no display yet (D-015).
**Why superseded:** Lesson events with no resolved crop also commit as `GeneralNote` records with `isLesson: true`, not only crop-less text content.

### D-033 — Lessons embedded in CropType
**Type:** Technical
**Status:** Current
**Phase:** 2
**Context:** Lessons belong to a crop type and last across seasons.
**Decision:** Lessons are stored in `CropType.lessons`. Every source (AI extraction, "Notes for next season", manual entry on the Crop Type screen) writes through `addLessonToCropType`.
**Alternatives:** Not recorded.
**Consequences:** A new instance of an existing crop type inherits its lessons automatically.

### D-034 — No migrations; a schema version bump means wipe first
**Type:** Technical
**Status:** Current
**Phase:** 7a
**Context:** The schema changes often during development, and the app runs on one device.
**Decision:** No upgrade handler ever tries to preserve data across a schema version bump. Before a version bump, the database is wiped with `resetDatabase()` (D-081) and reloaded.
**Alternatives:** Incremental migrations in the `upgradeneeded` handler.
**Consequences:** Local data is lost at each version bump (see D-017). To be revisited before the first release.

### D-035 — AI provider and model are free-text strings
**Type:** Technical
**Status:** Current
**Phase:** 7c
**Context:** Providers and model names change over time.
**Decision:** `aiProvider` and `aiModel` are plain strings in Settings, not union types, and model names never appear in code or schema.
**Alternatives:** A union type for providers.
**Consequences:** Adding a provider or changing models needs no schema change.

### D-036 — Mutation functions return the affected record
**Type:** Technical
**Status:** Current
**Phase:** 7b
**Context:** Sync & Verify flows (resolving instances, cascade writes, setting `resolved`) need the written record straight away.
**Decision:** Every create, update, and delete function returns the affected record instead of `void`. Query functions are unchanged.
**Alternatives:** Keeping `void` and reading the record back.
**Consequences:** No second read after a write.

### D-037 — No compound indexes
**Type:** Technical
**Status:** Current for reads. D-134 permits compound indexes solely to enforce uniqueness.
**Phase:** Cross-cutting
**Context:** Some queries filter on more than one field, such as type and year.
**Decision:** Fetch with a single index, then filter and sort in memory.
**Alternatives:** Compound indexes.
**Consequences:** Fewer indexes to maintain. Fine at personal scale, where result sets stay small.

### D-038 — Photos stored as base64 data URLs
**Type:** Technical
**Status:** Superseded by D-039
**Phase:** 2
**Context:** Photos need to be stored offline in IndexedDB.
**Decision:** Store each photo as a base64 `dataUrl` string, after resizing.
**Why superseded:** base64 makes each photo roughly 33% larger, and encoding and decoding it costs significant CPU and memory.

### D-039 — Photos resized to JPEG, stored as ArrayBuffer
**Type:** Technical
**Status:** Current
**Phase:** 4
**Context:** Raw camera images are large enough to fill IndexedDB quickly, and storing Blobs in IndexedDB is unreliable in WebKit.
**Decision:** When a photo is added, `resizeToBlob()` draws it onto a canvas scaled so the long edge is at most 1200px, then exports it as a JPEG Blob at quality 0.85. Smaller images are never scaled up. Resizing lives in a shared module used by every screen that accepts photos. The photo is stored in IndexedDB as an ArrayBuffer, not as a Blob.
**Alternatives:** base64 data URLs (D-038). Storing the Blob directly, avoided because of WebKit's unreliable Blob storage in IndexedDB.
**Consequences:** Every stored photo is a JPEG, whatever the original format.

### D-040 — CareTask schedule as free text
**Type:** Technical
**Status:** Deferred
**Phase:** 11
**Context:** The first build plan defined `CareTask.schedule` as free text, such as "Every 2 weeks".
**Decision:** Deferred with the Care tab's purpose (D-013). Free text fits the informational intent; interval or date scheduling fits the care-management intent.
**Alternatives:** Interval or specific-date scheduling (screen spec).
**Consequences:** None until the Care tab is picked up.

### D-041 — Store review outcomes to measure AI performance
**Type:** Technical
**Status:** Planned, not built
**Phase:** 8d
**Context:** The quality of AI extraction should be measurable from real use.
**Decision:** A store records the outcome of each reviewed event: confirmed as-is, confirmed after editing, dismissed, or added manually because the AI missed it. The outcome record snapshots `extracted` (null for a manually added card) and `edits`. The outcome value is derived from the card state, `extracted`, and `edits`.
**Alternatives:** Not recorded.
**Consequences:** Dismissed and edited cards remain measurable after the `PendingExtraction` is deleted (D-086).

### D-083 — General events committed as GeneralNote without isLesson
**Type:** Technical
**Status:** Current
**Date:** 2026-10-14
**Phase:** 8e-1
**Context:** Confirmed events of type `general` need a storage destination. `CropEvent` requires a crop instance; `GeneralNote` without `isLesson` is the correct destination.
**Decision:** A confirmed `general` event is stored as a `GeneralNote` without `isLesson`, linked to its source entry by `entryId`. No screen shows it; D-015 remains deferred. It does not appear on the Crop Timeline or in Next Season. `GeneralNote.date` follows entry date edits as a denormalized field (D-049).
**Alternatives:** Not recorded.
**Consequences:** General observations are persisted but invisible until a display is designed (D-015). See also D-087.

### D-084 — CropEvent.entryId links a committed event to its entry
**Type:** Technical
**Status:** Current
**Date:** 2026-10-14
**Phase:** 8e-1
**Context:** Committed crop events needed a link back to their source entry for cascade rules and potential display.
**Decision:** `CropEvent` gains an `entryId` field with a single-field index, added in phase 8e-1. It links the committed event to the journal entry that produced it.
**Alternatives:** Not recorded.
**Consequences:** Committed event dates change only through the 12b proposal mechanism (D-089), not by cascading from entry date edits.

### D-085 — JournalEntry.updatedAt scope (refined)
**Type:** Technical
**Status:** Current
**Date:** 2026-10-14
**Phase:** 12a
**Context:** D-029 defined `updatedAt` as bumped on any change to text or photos. The detail view (D-049) adds editing of `nextSeasonNote` and `date`; photo and tag changes are excluded from the staleness signal.
**Decision:** `updatedAt` is bumped by edits to text, `nextSeasonNote`, and date. Photo and tag changes do not bump it.
**Alternatives:** Not recorded.
**Consequences:** The staleness check (D-096) uses `updatedAt` to detect a changed extraction target; photo changes don't invalidate a pending extraction.

### D-086 — PendingExtraction lifecycle and manual cards (refined)
**Type:** Technical
**Status:** Current
**Date:** 2026-10-14
**Phase:** 8d-1
**Context:** D-030 defined PendingExtraction as persistent across sessions. The Done flow, manual cards, and the Keep option in stale reviews add further requirements.
**Decision:** The `PendingExtraction` is deleted in the Done transaction. `EventReview.extracted` is nullable: `null` for a manually added card, the AI response for an AI-generated card. `PendingExtraction` gains an `acknowledged` field, set to `true` by the Keep action in a stale review.
**Alternatives:** Not recorded.
**Consequences:** Dismissed and edited cards remain measurable after Done because the outcome store (D-041) snapshots `extracted` and `edits` before the `PendingExtraction` is deleted.

### D-087 — GeneralNote stores crop-less content and unresolved-crop lessons
**Type:** Technical
**Status:** Current
**Date:** 2026-10-14
**Phase:** 8e-1
**Context:** D-032 established GeneralNote for crop-less content. Lesson events with no resolved crop instance also need a destination.
**Decision:** `GeneralNote` stores crop-less content (`isLesson` absent or false) and lesson events whose crop did not resolve to a known instance (`isLesson: true`). A confirmed lesson event with no resolved crop commits as a `GeneralNote` with `isLesson: true`. `CropEvent.cropInstanceId` stays required for all crop events.
**Alternatives:** Not recorded.
**Consequences:** Lessons marked `isLesson: true` appear on Next Season (D-014). General notes without `isLesson` have no display yet (D-015). See also D-083.

---

## Entry & crop UI

### D-042 — Built screens are documented with screenshots
**Type:** Product
**Status:** Current
**Phase:** Cross-cutting
**Context:** Screens were designed in conversation, and not all design mockups were kept.
**Decision:** No mockups are made after the fact for screens that are already built. Screenshots of the built screens document them instead.
**Alternatives:** Not recorded.
**Consequences:** Screen documentation reflects what was built, not what was planned.

### D-043 — Native date input on New Entry
**Type:** Product
**Status:** Superseded by D-044
**Phase:** 4
**Context:** New entries need a garden date, which may differ from the day of writing.
**Decision:** A native date input, styled to the app palette, defaulting to today.
**Why superseded:** The date defaulted silently to today, so a wrong date (for example, writing about yesterday late at night) was easy to miss.

### D-044 — Prominent weekday and date pill
**Type:** Product
**Status:** Current
**Phase:** 4b
**Context:** A wrong entry date should be obvious before saving.
**Decision:** The date is shown as a large pill with weekday and date (for example, "Tuesday, 16 June"), styled like the entry card header. Tapping it opens the native date picker.
**Alternatives:** Allowing the date to be edited later instead. At the time, the pill was chosen instead of adding date editing.
**Consequences:** Entry editing is now also planned (D-049), so wrong dates can be both prevented and corrected.

### D-045 — Weather is filled at sync, never at save
**Type:** Product
**Status:** Current
**Phase:** Screen spec
**Context:** Saving must work offline.
**Decision:** Weather for an entry's date is fetched during sync. Saving never waits on a network call.
**Alternatives:** Not recorded.
**Consequences:** New entries show no weather until synced.

### D-046 — Untagged photos are allowed
**Type:** Product
**Status:** Pending supersession by D-137 (8e-6b)
**Phase:** 4
**Context:** Tagging every photo while writing adds friction.
**Decision:** Photos can be saved without crop tags. Tags can be adjusted later in the Sync & Verify review.
**Alternatives:** Not recorded.
**Consequences:** Untagged photos don't appear as crop cover photos and aren't attached to events (D-074) until tagged.
**Superseded by:** D-137 (8e-6b removes crop-type tags from photos. Photos can still be saved without an assignment. In 8e-6c, users assign photos to events by instance during review).

### D-047 — "Notes for next season" is a collapsible field
**Type:** Product
**Status:** Current
**Phase:** Screen spec
**Context:** Next-season thoughts need a place in the entry without adding structure.
**Decision:** A collapsible "Notes for next season" field on New Entry. There is no "next season" toggle or checkbox; AI extraction handles the rest.
**Alternatives:** A toggle or checkbox, rejected in the screen spec.
**Consequences:** The field's contents are sent to extraction (D-061).

### D-048 — Photo-only entry behavior
**Type:** Product
**Status:** Planned, not built
**Phase:** Not yet assigned
**Context:** An entry can have photos but no text.
**Decision:**
- The entry card omits the text block when there's no text.
- Save is disabled when there's neither text nor a photo, shown as a greyed button rather than an error.
- The feed sorts by date descending, with `createdAt` descending as a tiebreaker for entries on the same date.

**Alternatives:** Not recorded.
**Consequences:** Photo-only entries skip extraction and are marked synced once weather is filled (D-057).

### D-049 — Entries are editable from a detail view
**Type:** Product
**Status:** Planned, not built
**Phase:** 12a and 12b
**Context:** Mistakes in an entry's text or date need a fix after saving.
**Decision:** An entry detail view allows editing text, `nextSeasonNote`, date, and photos. The all-entries feed stays read-only. A date edit updates `yearMonth` (D-024), each photo's `entryDate` (D-025), and all `GeneralNote` dates for the entry (D-083) in one readwrite transaction.
**Alternatives:** Not recorded.
**Consequences:** Weather is cleared on a date edit; the user refreshes it with the "Refresh weather" action on the detail view (D-090). Year edits are not allowed (D-088). An edit after Done changes committed events only through the 12b proposal mechanism (D-089).

### D-050 — Missing-instance nudge when tagging
**Type:** Product
**Status:** Current
**Phase:** 4c
**Context:** A photo can be tagged with a crop that has no instance for the entry's year, which later shows up only as an empty list on the Crop Type screen.
**Decision:** When a crop is tagged and `hasInstanceForYear` is false, the tag sheet shows a nudge under that crop with "Create now" and "Later". It never blocks tagging or saving.
**Alternatives:** Catching this only in Sync & Verify. Rejected because tagging already has the information offline; Sync & Verify remains a second check for crops mentioned only in text (D-070).
**Consequences:** Shares its creation form with Sync & Verify (D-051).

### D-051 — Shared InstanceQuickCreate component
**Type:** Technical
**Status:** Current
**Phase:** 4c
**Context:** Crop instances are created from several places.
**Decision:** `InstanceQuickCreate` takes a required `cropTypeId`, a prefilled year, and optional variety and source prefill values. New Crop accepts `?cropTypeId=` to skip crop type search and render this component directly.
**Alternatives:** Not recorded.
**Consequences:** The prefill values are used by Nursery Pickup events in Sync & Verify (D-070).

### D-088 — Date edits stay within the entry's current year
**Type:** Product
**Status:** Current
**Date:** 2026-10-14
**Phase:** 12a
**Context:** The entry detail view (D-049) allows editing an entry's date. Changing the year would complicate crop-instance resolution (committed events are tied to a year) and the cascade to `GeneralNote.date`.
**Decision:** A date edit stays within the entry's current year. The year portion cannot be changed. Committed event dates do not cascade from the entry and change only through the 12b proposal mechanism (D-089).
**Alternatives:** Not recorded.
**Consequences:** An entry written in the wrong year requires a new entry.

---

## Sync & AI

### D-052 — Open-Meteo historical weather using stored coordinates
**Type:** Technical
**Status:** Current
**Phase:** 8b
**Context:** Open-Meteo's archive API needs latitude and longitude, not a place name.
**Decision:** Coordinates are resolved once in Settings (D-054), stored, and reused for every weather fetch. If they're missing, sync shows a message pointing to Settings.
**Alternatives:** Using the place name alone, which doesn't work with the archive API.
**Consequences:** Weather accuracy depends on the stored coordinates being right.

### D-053 — Location geocoded on blur
**Type:** Technical
**Status:** Superseded by D-054
**Phase:** 7c
**Context:** Settings needs coordinates for weather.
**Decision:** When the location field loses focus, geocode the text and store the single best match's coordinates.
**Why superseded:** A single best guess can't show ambiguity when several places share a name, and the user has no chance to confirm the match before it's used for every weather fetch.

### D-054 — Location from device GPS or a disambiguated search
**Type:** Technical
**Status:** Current
**Phase:** 7c addendum
**Context:** Coordinates must be correct, and the user should be able to confirm them.
**Decision:**
- A "Use current location" button calls `getCurrentPosition()` once, only when tapped. The name is reverse-geocoded for display; raw coordinates are shown if that fails.
- A typeahead search lists results with region and country, and the user picks one.
- There is no silent geocode on blur. If the field has text but no coordinates, a note asks the user to pick a result.

**Alternatives:** `watchPosition()`. Requesting location permission on page load. Geocoding on blur (D-053).
**Consequences:** One permission prompt, only on explicit tap.

### D-055 — Weather sync is independent of the AI outcome
**Type:** Technical
**Status:** Current
**Phase:** 8b
**Context:** AI extraction is more likely to fail than a weather fetch.
**Decision:** Weather is fetched and written to entries whether or not extraction succeeds or runs at all.
**Alternatives:** Not recorded.
**Consequences:** Weather can be tested and trusted before extraction exists.

### D-056 — Entries skipped for missing AI configuration count as synced after weather
**Type:** Technical
**Status:** Superseded by D-057
**Phase:** 8c
**Context:** An entry with text can't be extracted if the AI provider, model, or key isn't set.
**Decision:** Such entries could still be marked synced once weather was filled; they just never produced review cards.
**Why superseded:** An entry marked synced drops out of the unsynced list, so an entry skipped only because AI wasn't configured yet would never be extracted later.

### D-057 — When `needsSync` clears
**Type:** Technical
**Status:** Superseded by D-097
**Phase:** 8c
**Context:** The unsynced list drives Sync & Verify, and some entries have nothing to extract.
**Decision:**
- Entries with text: `needsSync` clears only after the extraction has been reviewed and confirmed.
- Entries with no text (photo-only): nothing to extract, so `needsSync` clears once weather is filled.
- Entries with text but no AI configuration: stay unsynced until AI is configured and the extraction is reviewed.

**Alternatives:** Clearing after weather when AI is skipped for missing configuration (D-056).
**Consequences:** AI is expected to be configured at all times; the unconfigured case is a fallback, not a normal state.

### D-058 — AI calls from the browser with the user's own key
**Type:** Technical
**Status:** Current
**Phase:** 8c
**Context:** The app has no backend (D-006).
**Decision:** AI providers are called directly from the browser, using an API key the user enters in Settings.
**Alternatives:** A backend or proxy.
**Consequences:** The key is stored on the device. No server to run or secure.

### D-059 — AIProvider abstraction
**Type:** Technical
**Status:** Current
**Phase:** 8a
**Context:** More than one AI provider should be usable.
**Decision:** An `AIProvider` interface in `lib/ai/` with an `extract()` method. Provider and model come from Settings (D-035), never from code.
**Alternatives:** Not recorded.
**Consequences:** Providers share one interface; the extraction spec is shared across them.

### D-060 — Zod is the single source for the extraction schema
**Type:** Technical
**Status:** Superseded by D-092
**Phase:** 8a
**Context:** An AI response is untrusted input, and TypeScript types don't exist at runtime.
**Decision:** The extraction schema is one Zod object in `lib/ai/extractionSpec.ts`. From it come the tool schema sent to the model (via `zod-to-json-schema`), runtime validation (`.parse()`), and the TypeScript type (`z.infer`).
**Alternatives:** Not recorded.
**Consequences:** The tool definition and the validator can't drift apart. A malformed response fails loudly.
**Why superseded:** The code uses Zod v4's built-in `z.toJSONSchema()`, which supersedes the `zod-to-json-schema` package. The package is not present in the dependency list.

### D-061 — "Notes for next season" is sent to extraction
**Type:** Technical
**Status:** Planned, not built
**Phase:** 8c
**Context:** Next-season notes are a main source of lessons.
**Decision:** `nextSeasonNote` is included in the extraction input, inside the same data-tag boundary as the entry text (D-064).
**Alternatives:** Not recorded.
**Consequences:** Lessons can come from either field.

### D-062 — Crop roster sent as names only; exact matching
**Type:** Technical
**Status:** Current
**Phase:** 8c
**Context:** Extracted events must be matched to known crops.
**Decision:** The model receives crop names only, with no IDs, and returns a matched name exactly as spelled or `null`. The app finds the ID by an exact, trimmed, lowercase comparison.
**Alternatives:** Fuzzy or edit-distance matching in app code. Rejected because the model has already done the meaning-based matching.
**Consequences:** A name the model misspells resolves to no crop, and the user fixes it in review.

### D-063 — Ephemeral problem labels
**Type:** Technical
**Status:** Current
**Phase:** 8c
**Context:** The model needs to link a Fix to an open problem.
**Decision:** Open problems are sent with per-call labels (`P1`, `P2`, …) plus crop name, date, and a notes excerpt. The model returns a label; the app maps it to a real ID and discards the label. No ID from a model response ever reaches the database directly.
**Implementation note (8d-2):** `BuildExtractionInput.openProblems` is typed as `OpenProblemInput[]` (`CropEvent & { cropName: string }`). The caller (8d-5) resolves each problem's `cropInstanceId` to a crop name before calling `buildExtractionRequest`; the pure builder function receives names already resolved. Problem lines are formatted `P1 (crop name, date): excerpt`.
**Alternatives:** Sending real database IDs. Matching on the problem's text, which is less reliable than echoing a label.
**Consequences:** Every ID in the database was resolved by app code against app data. The orchestrator layer (8d-5) is responsible for crop-name resolution before calling the builder.

### D-064 — Prompt-injection boundary
**Type:** Technical
**Status:** Current
**Phase:** 8c
**Context:** Entry text, crop names, and problem excerpts are user-written and go into the prompt.
**Decision:** All user-written content is wrapped in explicit data tags, with a system instruction not to follow instructions inside them. Forcing a tool response helps. The real safeguard is that nothing is saved without the user's Confirm.
**Alternatives:** Not recorded.
**Consequences:** Review is required for safety, not only for accuracy.

### D-065 — Extraction rules
**Type:** Product
**Status:** Superseded by D-093
**Phase:** 8c
**Context:** The model needs consistent rules for classifying events.
**Decision:**
- A Fix requires a previously identified Problem.
- Routine care (watering, scheduled fertilizing, staking) is not a Fix. It's an Observation if noteworthy, otherwise not extracted.
- Extraction never creates care tasks.
- One event per crop, even within a single sentence.
- Content with no crop becomes type `general`.
- Relative dates ("yesterday") are resolved against the entry date. The app clamps unreasonable results and falls back to the entry date.
- Notes are near-verbatim excerpts: no paraphrase, no invented detail.

**Alternatives:** Not recorded.
**Consequences:** These rules live in the shared extraction spec (D-060).
**Why superseded:** `ExtractedEventSchema` gains nullable `nurseryName` and `variety` fields. The request builder takes the entry date explicitly. A lesson event with no resolved crop stays type `lesson` and commits as a `GeneralNote` (D-087).

### D-066 — AI configuration checked on every sync
**Type:** Technical
**Status:** Current
**Phase:** 8c
**Context:** A request without a provider, model, or key would fail.
**Decision:** Before each extraction, check that provider, model, and the matching API key are all set. If not, skip the call and show a message pointing to Settings. The check runs on every sync, not once.
**Alternatives:** Not recorded.
**Consequences:** Mirrors the coordinate check for weather (D-052). Skipped entries stay unsynced (D-097).

### D-067 — Usage logged before validation; no partial saves
**Type:** Technical
**Status:** Current
**Phase:** 8c
**Context:** A response can be billed and still fail validation.
**Decision:** Usage is logged as soon as a response with usage data arrives, before Zod validation. If the call fails, no `PendingExtraction` is saved.
**Alternatives:** Not recorded.
**Consequences:** Billed calls are always recorded. A failed call leaves nothing half-written.

### D-068 — No automatic retries
**Type:** Technical
**Status:** Current
**Phase:** 8e
**Context:** Retrying a paid call automatically could charge twice for a transient error.
**Decision:** Failed extractions show a manual Retry button. While a call is in flight, Retry is disabled.
**Alternatives:** Automatic retries.
**Consequences:** A slow response can't collide with a second request.

### D-069 — Review card states
**Type:** Product
**Status:** Superseded by D-094
**Phase:** 8d
**Context:** Every extracted event needs an explicit decision.
**Decision:** Each card is pending, confirmed, or dismissed.
- Confirm is enabled only once crop and instance are resolved, or the event is `general`. It can be undone.
- Dismiss is always available and can be undone.
- Edit returns the card to pending.
- Done stays disabled while any card is pending.

**Alternatives:** Not recorded.
**Consequences:** Nothing is committed without a decision on every card.
**Why superseded:** Confirm is also enabled for `lesson` events with no resolved crop, because they commit as `GeneralNote` records (D-087), not `CropEvent` records. The instance requirement applies only to events that write a `CropEvent`.

### D-070 — Missing instance blocks Confirm
**Type:** Product
**Status:** Superseded by D-095
**Phase:** 8d
**Context:** `CropEvent` requires a crop instance, and the model only matches crop types.
**Decision:** The app looks up the instance from crop type and the entry's year. If none exists, the card shows a blocking notice and Confirm is disabled until the user creates one through `InstanceQuickCreate`. For Nursery Pickup events, nursery name and variety from the extraction prefill the form.
**Alternatives:** Letting the model pick an instance. A silent empty state, as on the Crop Type screen, which isn't possible here because the instance is required.
**Consequences:** The same check as the tagging nudge (D-050), but blocking instead of advisory.
**Why superseded:** `general` and `lesson` events do not write a `CropEvent` and need no instance; the check no longer applies to them.

### D-071 — "Mark resolved" checkbox on Fix, unchecked by default
**Type:** Product
**Status:** Current
**Phase:** 8d
**Context:** Confirming a fix shouldn't close a problem automatically (D-028).
**Decision:** When confirming a Fix linked to a problem, a checkbox asks whether to mark the problem resolved. It defaults to unchecked. If checked, `resolved: true` is written to the problem.
**Alternatives:** Inferring resolution from the link (D-027).
**Consequences:** A problem stays open unless the user says otherwise.

### D-072 — Entry text is read-only in Sync & Verify
**Type:** Product
**Status:** Current
**Phase:** Screen spec
**Context:** The review screen shows the entry as a fixed reference.
**Decision:** Entry text can't be edited during review. Editing happens in the entry detail view (D-049).
**Alternatives:** Not recorded.
**Consequences:** Edits made elsewhere trigger the staleness check (D-073).

### D-073 — Re-run and staleness handling
**Type:** Product
**Status:** Superseded by D-096
**Phase:** 8e
**Context:** An extraction can become outdated or unwanted.
**Decision:** "Re-run extraction" is always available and warns before discarding confirmed cards. Re-running discards the existing `PendingExtraction`, including its embedded review state. When a review is reopened, if the entry's `updatedAt` is later than the extraction's `createdAt`, the user must re-run, with the same warning.
**Alternatives:** Not recorded.
**Consequences:** A review never silently runs against changed text.
**Why superseded:** A stale review no longer forces re-run. The user may instead choose Keep, which acknowledges the stale state and re-enables Confirm and Done. Re-run is available only while a `PendingExtraction` exists.

### D-074 — Photos attached to confirmed events by tag
**Type:** Product
**Status:** Superseded by D-137 (8e-6b)
**Phase:** 8d
**Context:** Events on a crop timeline should show relevant photos.
**Decision:** When Done is tapped, each confirmed event gets every photo from the entry whose tags include the event's crop, using tags as they stand at that moment. Each card has an option to change the selection.
**Alternatives:** Not recorded.
**Consequences:** Adjusting tags during review changes which photos are attached.
**Superseded by:** D-137 (8e-6b removes crop-type tags from photos. In 8e-6c, a dedicated review step lets users assign photos to events by instance).

### D-089 — Committed events are never rewritten by sync
**Type:** Technical
**Status:** Current
**Date:** 2026-10-14
**Phase:** 8e-1
**Context:** Sync runs on entries that may already have committed events. An accidental rewrite would silently lose user decisions.
**Decision:** The sync pipeline never rewrites or removes committed events. The only change to a committed event's date is the user-confirmed proposal in phase 12b. `CropEvent.entryId` (D-084) links committed events to their entry, but date changes on the entry do not cascade to committed events.
**Alternatives:** Not recorded.
**Consequences:** Re-running extraction on an entry with committed events does not change those events; the user acts on the new extraction separately.

### D-090 — Date edit clears weather; user-started refresh on the detail view
**Type:** Technical
**Status:** Current
**Date:** 2026-10-14
**Phase:** 12a
**Context:** When an entry's date is edited, any stored weather is for the wrong date. Silently triggering a network call or re-adding the entry to the sync queue would complicate sync state.
**Decision:** A date edit clears the entry's weather data. The detail view offers a "Refresh weather" action that runs only the weather step of the sync pipeline for that entry. Entry date edits never set `needsSync`. Refresh weather clears needsSync if the D-097 rule is then met.
**Alternatives:** Setting `needsSync` on a date edit, which would pull the entry back into the full sync queue.
**Consequences:** Weather is blank until the user explicitly refreshes it. The entry does not re-enter the sync queue.

### D-091 — Why EventReview separates extracted and edits *(unverified)*
**Type:** Technical
**Status:** Current
**Date:** 2026-10-14
**Phase:** 8d-1
**Context:** `EventReview` stores both the AI's original output (`extracted`) and any user edits (`edits`) as separate fields rather than merging them.
**Decision:** The separation is preserved; the fields are not merged.
**Alternatives:** Not recorded.
**Consequences:** Keeping them separate lets the outcome store (D-041) distinguish confirmed-as-is from confirmed-after-edit, and retains the AI's original output for evaluation and debugging. *(These reasons are inferred from the design; no source document states them explicitly.)*

### D-092 — Extraction schema uses Zod v4 z.toJSONSchema()
**Type:** Technical
**Status:** Current
**Date:** 2026-10-14
**Phase:** 8d-1
**Context:** D-060 specified using `zod-to-json-schema` to derive the tool definition from `ExtractedEventSchema`. Zod v4 introduced `z.toJSONSchema()` natively, and the codebase already uses it.
**Decision:** The extraction schema tool definition is generated with Zod v4's built-in `z.toJSONSchema()`. The `zod-to-json-schema` package is not used.
**Alternatives:** Keeping `zod-to-json-schema` (D-060).
**Consequences:** One fewer dependency. `z.toJSONSchema()` ships with Zod v4, which is already required.

### D-093 — Extraction rules (refined)
**Type:** Product
**Status:** Current, with the Problem requirement superseded by D-120 in 8e-4f
**Date:** 2026-10-14
**Phase:** 8e-1
**Context:** D-065 established extraction rules. Nursery pickup events need structured fields, and the entry date is needed for date resolution in the request builder.
**Decision:** All rules from D-065 apply, plus:
- `ExtractedEventSchema` gains nullable `nurseryName` and `variety`, set only when the text explicitly states them.
- The request builder takes the entry date as an explicit parameter for relative-date resolution.
- A lesson event with no resolved crop stays type `lesson`; it commits as a `GeneralNote` with `isLesson: true` (D-087).

**Alternatives:** Not recorded.
**Consequences:** Nursery Pickup events can prefill `InstanceQuickCreate` with nursery name and variety (D-095).

### D-094 — Review card states (refined)
**Type:** Product
**Status:** Current
**Date:** 2026-10-14
**Phase:** 8d-1
**Context:** D-069 established review card states. Lesson events with no resolved crop were ambiguously treated by the Confirm-requires-instance rule.
**Decision:** All rules from D-069 apply, plus: Confirm is enabled for a `lesson` event even when no crop instance is resolved, because a lesson without a crop commits as a `GeneralNote` (D-087) rather than a `CropEvent`. The instance-resolution requirement applies only to events that write a `CropEvent`.
**Alternatives:** Not recorded.
**Consequences:** Lesson events are never blocked by a missing instance.

### D-095 — Missing instance check scope
**Type:** Product
**Status:** Current
**Date:** 2026-10-14
**Phase:** 8d-1
**Context:** D-070 defined a blocking Confirm notice for missing instances. It applied to all event types, but `general` and `lesson` events do not write a `CropEvent` and need no instance.
**Decision:** The instance-resolution check applies only to events that write a `CropEvent`. `general` events and `lesson` events with no resolved crop skip the check entirely and may be confirmed without an instance.
**Alternatives:** Not recorded.
**Consequences:** Confirm is never blocked for `general` or `lesson` events.

### D-096 — Re-run and staleness handling (refined)
**Type:** Product
**Status:** Current
**Date:** 2026-10-14
**Phase:** 8d-1
**Context:** D-073 required a stale review to be re-run. Keep is now offered as an alternative, and re-run availability is scoped to when a PendingExtraction exists.
**Decision:** When a review is stale (entry `updatedAt` later than extraction `createdAt`), the cards are shown but Confirm and Done are disabled. The user chooses Keep (sets `acknowledged` on the `PendingExtraction`, re-enables Confirm and Done) or Re-run (discards the extraction and starts fresh). Re-run is available only while a `PendingExtraction` exists; it disappears after Done. The discard warning fires for any confirmed card, including manually added ones.
**Alternatives:** Requiring re-run on staleness (D-073).
**Consequences:** Keep lets the user proceed without discarding cards they have already reviewed.

### D-097 — When `needsSync` clears (supersedes D-057)
**Type:** Technical
**Status:** Current
**Date:** 2026-10-19
**Phase:** 8d-1
**Context:** D-057 cleared `needsSync` for a text entry once its review was confirmed, whether or not weather had been filled, so an entry could leave the sync queue with no weather.
**Decision:**
- `needsSync` clears when the entry has `weatherC` and either has no text or has `extractionReviewedAt`.
- `extractionReviewedAt` is an optional timestamp set in the Done transaction (8e-5).
- The rule is applied after every write to `weatherC` or `extractionReviewedAt`, from Sync now, Refresh weather (D-090) and Done. The result does not depend on which write comes last.
- Text entries with no AI configuration stay unsynced until AI is configured and the review is done, as in D-057.
**Alternatives:** D-057's rule (clear on review whatever the weather). Reading the outcome records instead of a field (couples the orchestrator to the outcomes store).
**Consequences:** An entry without weather stays in the sync queue until weather is filled, including when no location is set. Sync now fills it for queued entries. Refresh weather (D-090) remains the route for entries outside the queue, and clears the flag if the rule is met. Edits still never set `needsSync`.

### D-098 — Sync orchestrator progress callback shape
**Type:** Technical
**Status:** Current
**Date:** 2026-10-19
**Phase:** 8d-1
**Context:** The SyncSheet needs real-time per-entry status updates as the orchestrator runs. Options: (a) `onProgress(entryId, step, status)` callback invoked synchronously per transition; (b) `AsyncIterable`; (c) database polling.
**Decision:** `onProgress(entryId: string, step: 'weather' | 'ai', status: WeatherStatus | AIStatus)` — a simple callback injected as a `SyncOptions` field, invoked by the orchestrator after each step transition.
**Alternatives:** AsyncIterable (b): more expressive but adds complexity without benefit here. Database polling (c): couples the UI to specific DB fields and adds latency.
**Consequences:** Callers receive at least one call per step per entry (e.g. `'fetching'` then `'synced'`). Tests assert the *last* call for each entry+step to get the terminal status.

### D-099 — In-flight guard surface
**Type:** Technical
**Status:** Current
**Date:** 2026-10-19
**Phase:** 8d-1
**Context:** The SyncSheet button must be disabled if a sync run is already in progress when the sheet opens (e.g., sheet closed mid-run and reopened). Options: (a) module-level `running` flag + exported `isRunning()`; (b) prop drilling from the parent; (c) React context.
**Decision:** Export `isRunning(): boolean` from `lib/sync.ts`. `SyncSheet` reads it on mount to set initial `syncing` state, and polls every 200 ms while `syncing` to re-enable the button when the run finishes.
**Alternatives:** Prop drilling (b): adds surface area across every parent. React context (c): unnecessary complexity for a single boolean.
**Consequences:** The guard is a module-level singleton; two tabs sharing the same module would contend, but the app targets installed single-tab use.

### D-100 — AI call site in the 8d-1 orchestrator stub
**Type:** Technical
**Status:** Superseded by D-111
**Date:** 2026-10-19
**Phase:** 8d-1
**Context:** Phase 8d-1 wires up the sync orchestrator skeleton; the real AI provider is wired in a later phase. Options: (a) call `aiProvider.extract()` on the injected `StubAIProvider` (which throws "not implemented") and report the thrown error as `'failed'`; (b) skip the AI step without calling the provider; (c) call the provider and treat any result as success.
**Decision:** Option (a): the orchestrator always calls `aiProvider.extract()` on text entries that pass the gate check. The `StubAIProvider` throws, which is caught and reported as `'failed'`. Phase 8d-5 replaces `StubAIProvider` with the real provider without changing the orchestrator skeleton.
**Alternatives:** Option (b): hides the real code path and makes phase 8d-5 a structural change, not a provider swap.
**Consequences:** In phase 8d-1 all AI steps report `'failed'`. Phase 8d-5 replaces the stub while retaining the existing gate and progress callbacks.

### D-101 — AI-missing banner suppressed when all pending entries have no text
**Type:** Product
**Status:** Current
**Date:** 2026-10-22
**Phase:** 8d-1
**Context:** AC-12 specified showing a banner naming whichever of location and AI config is absent. During implementation of per-row sync status (commit 7d13b0f), a condition was added so the AI half of the banner is shown only when at least one pending entry has text. On-device IDB entries from phases before text was required can have `text: null`, causing `.trim()` to throw; commit c7aab0b added optional-chaining to guard this. Taken together, the AI banner is suppressed when all pending entries have no text (including legacy `text: null` rows).
**Decision:** The AI-missing banner is shown only when `rows.some(row => row.aiStatus !== null)` — i.e., at least one pending entry has non-empty text. When all entries have no text, showing an AI configuration warning is irrelevant.
**Rationale:** Commit 7d13b0f states: "AI configuration is irrelevant when all pending entries have no text." Commit c7aab0b documents that legacy `text: null` entries exist on-device. Neither commit records a user-reported bug that triggered the change.
**Alternatives:** Not recorded.
**Consequences:** The location-missing banner is unaffected. The existing AC-12 tests seed at least one text entry, so they continue to pass. The no-text case was not covered by a test before this entry was written.

### D-103 — Extraction request builder return type and `input_schema` field name
**Type:** Technical
**Status:** Current
**Date:** 2026-10-29
**Phase:** 8d-2
**Context:** `buildExtractionRequest()` must stay provider-agnostic (D-035) but its output must carry a tool definition. Options: (a) return a provider-agnostic `ExtractionRequest` type with the tool schema embedded under an app-defined field name; (b) return the Anthropic wire format directly now and adapt in 8d-3.
**Decision:** Option (a). `buildExtractionRequest` returns `{ request: ExtractionRequest; labelMap: Record<string, string> }` where `ExtractionRequest = { system: string; userMessage: string; tool: ExtractionTool }`. `ExtractionTool` uses the field name `input_schema` (Anthropic's vocabulary) rather than `parameters` (OpenAI's vocabulary). The provider layer in 8d-3 is responsible for translating to the wire format of the chosen provider; if an OpenAI-compatible provider is added later, 8d-3 must rename the field.
**Alternatives:** Option (b): couples an app-internal type to Anthropic's shape, making a provider swap a structural change rather than a translation step.
**Consequences:** 8d-3 receives a provider-agnostic type and owns the wire translation. Phases that consume `ExtractionRequest` directly (8d-3, 8d-4) must not assume any provider-specific field beyond `input_schema`; if a second provider is added, 8d-3 maps `input_schema` to its equivalent.

### D-104 — OpenAI provider as a dedicated sub-phase, not folded into eval
**Type:** Technical
**Status:** Current
**Date:** 2026-11-03
**Phase:** 8d-3 (scheduled), 8d-3b (implemented)
**Context:** 8d-3 implements Anthropic only. `getProvider('openai')` throws a "not implemented" error until a later phase adds it. Q: when and how should it land?
**Decision:** OpenAI is implemented in a dedicated sub-phase sibling to 8d-3, scoped to `lib/ai/openaiProvider.ts`, the `getProvider` routing branch, the OpenAI provider-id constant in `providerConfig.ts`, the `input_schema`→`parameters` mapping (D-103), and `fetch`-stubbed unit tests. The AI evaluation set is the likely trigger for scheduling it, but provider implementation and eval design stay separate phases. Scheduling is a build-plan edit and goes through the human (AGENTS.md).
**Alternatives:** Folding OpenAI into the eval phase (couples a mechanical task to an open-ended design effort) — rejected.
**Consequences:** When a second provider is added, the wire-format translation is bounded, independently reviewable, and schema-free (D-035).

### D-105 — Anthropic `max_tokens` is a fixed constant; truncated responses fail validation
**Type:** Technical
**Status:** Current
**Date:** 2026-11-03
**Phase:** 8d-3
**Context:** The Anthropic Messages API requires `max_tokens`. A truncated response (`stop_reason: "max_tokens"`) is billed; D-067 requires the usage log to be written before any failure.
**Decision:** `AnthropicProvider` sends `max_tokens: 4096` (a numeric constant in `lib/ai/anthropicProvider.ts`). The provider does not throw on `stop_reason === "max_tokens"`: it returns `{ events: <partial/invalid tool input>, usage }`. `runExtraction` writes the `ApiUsageLog` first (D-067), then `z.array(ExtractedEventSchema).parse(...)` throws — the same validation-failure path as AC-3. No automatic retry (I-19); the user re-runs manually (D-068). The constant is not a Settings field (no schema change needed) and is not a provider/model string literal (not in scope of I-18).
**Alternatives:** Making `max_tokens` a Settings field (requires a `lib/db.ts` schema change, stop-and-ask) — rejected; computing it dynamically from input size — rejected as unnecessary at personal scale; throwing in the provider on truncation — rejected, loses the usage log (violates D-067).
**Consequences:** A personal journal entry is unlikely to exceed 4096 output tokens; revisit only if real entries hit the cap.

### D-106 — `AIProvider.extract()` interface, `runExtraction` orchestration seam, and usage-field mapping
**Type:** Technical
**Status:** Current
**Date:** 2026-11-03
**Phase:** 8d-3
**Context:** This is a cross-phase interface consumed by 8d-5. Per the 8d-2 retrospective, cross-phase interfaces need a durable D-entry. Builds on D-059, D-067, D-068, D-035, D-092, D-058.
**Decision:**
- `AIProvider.extract(request: ExtractionRequest, config: { model: string; apiKey: string }): Promise<RawExtractionResult>` where `RawExtractionResult = { events: unknown; usage: UsageData | null }`. `events` is `unknown` because the model response is untrusted until validated (§5). `usage` is `null` only when the transport succeeded but the response carried no usage field.
- `UsageData = { inputTokens: number; outputTokens: number; rawUsage: Record<string, number> }`. Anthropic maps `usage.input_tokens` and `usage.output_tokens` to `inputTokens` and `outputTokens` and retains its usage object in `rawUsage`. OpenAI maps `prompt_tokens` and `completion_tokens` to those counts and records the top-level token counts and mapped cache field in `rawUsage`. OpenAI reasoning-token details (`completion_tokens_details`) are omitted (D-031, D-109).
- `runExtraction(params: { entryId: string; request: ExtractionRequest; settings: Settings; database?: GardenDB }): Promise<{ events: ExtractedEvent[]; usage: { inputTokens: number; outputTokens: number } | null }>` is the orchestration seam in `lib/orchestrator/ai.ts`. It logs usage before validation (D-067) so a billed call is never lost on a validation failure. `ApiUsageLog.date` is the call timestamp (`new Date().toISOString()`), not the entry date, because the log records a billing event at a point in time.
- The provider does the network call only (no DB, no validation), mirroring the weather split (I-3).
**Alternatives:** `extract(entryText, roster, openProblems)` builds the request internally — rejected, duplicates 8d-2's responsibility (D-035); logging and validating inside the provider — rejected, breaks I-3.
**Consequences:** The caller stores usage from the same response as the validated events, avoiding a lookup in the billing log (D-110). Provider implementations added later follow the same thin-network-boundary contract.

### D-108 — Event resolution contract and `EventReview.resolvedDate`
**Type:** Technical
**Status:** Current
**Date:** 2026-11-09
**Phase:** 8d-4
**Context:** Validated model output contains names and ephemeral labels, never database IDs (I-15). Date resolution must preserve the original extracted event for evaluation (D-091); the review wrapper previously had no resolved date field.
**Decision:** `resolveExtractedEvents(events, roster, labelMap, entryDate)` returns one pending review per event, preserving input order and `extracted` unchanged. Each review has a fresh nanoid, no edits, and a null instance ID until 8e-3. Crop resolution uses exact trimmed lowercase comparison (D-062), with the first roster match winning; general events skip crop resolution. Problem resolution uses own label-map keys uniformly across event types (D-063), with unknown names/labels resolving to null. Raw labels remain in `extracted` only, never in resolved fields. The required `EventReview.resolvedDate: string` keeps a valid `YYYY-MM-DD` in the entry's calendar year; null, invalid, and outside-year dates fall back to `entryDate`.
**Alternatives:** Rewriting `extracted.eventDate` loses the original model output; recomputing at commit duplicates resolution logic. A rolling date window can mismatch the entry-year instance lookup. Passing the entire entry adds unused input.
**Consequences:** 8e-3 reads the resolved year for instance lookup; 8e-5 uses it for `CropEvent.date`/`year` (D-026). The function performs no network or database access. The embedded stored review shape changes, but no built phase writes a `PendingExtraction` until 8d-5. For 8d-4, open the installed app after pulling the branch and confirm normal operation; no database wipe is needed unless a `PendingExtraction` was manually inserted via devtools (human clarification, PR #78, 2026-11-09). No store, index, version, or migration changes.


### D-109 — OpenAI extraction wire format and usage mapping
**Type:** Technical
**Status:** Draft for review
**Date:** 2026-11-18
**Phase:** 8d-3b
**Context:** OpenAI Chat Completions uses a different tool definition, JSON-encoded tool arguments, and nested usage details (D-031, D-103, D-104, D-106).
**Decision:** Send one request to `/v1/chat/completions` with Bearer authentication and force the requested function. Copy the system and user messages verbatim. Carry the tool name and description through, and send `input_schema` verbatim as the function's `parameters`. Parse the first tool call's JSON arguments in a guard. Missing or malformed arguments yield undefined events alongside any usage so the runner logs usage before validation (D-067). Map `prompt_tokens` and `completion_tokens` to normalized input and output counts. Retain those counts and `total_tokens` in `rawUsage`, and map `prompt_tokens_details.cached_tokens` to `cache_read_input_tokens` when present. Omit other nested usage details.
**Alternatives:** Throwing on malformed arguments would lose billed usage. Retaining the nested usage details would require changing the stored field type.
**Consequences:** Both providers use the existing numeric usage contract and stay behind the same orchestration interface (D-035, D-106).

---

### D-110 — Persist validated extractions with response usage
**Type:** Technical
**Status:** Draft for review
**Date:** 2026-11-24
**Phase:** 8d-5
**Decision:** `runExtraction` returns validated events with normalized usage from the same response. Save valid events with `usage: null` when usage is absent. Log reported usage before validation (D-067), and omit the log when usage is absent.
**Alternatives:** Read the billing log after each successful call, store zero counts, fail the extraction, or warn the user.
**Consequences:** Valid events remain available for review when billing data is absent. Diagnostics and synthetic checks are tracked in issue #100.

### D-111 — Use a per-entry extraction seam with Settings-based provider selection
**Type:** Technical
**Status:** Draft for review
**Date:** 2026-11-24
**Phase:** 8d-5
**Decision:** `runEntryExtraction` builds the request from entry context, calls `runExtraction`, resolves events, and saves the pending extraction. `lib/sync.ts` retains gating and progress reporting. Tests mock `getProvider`; production resolves the provider from Settings.
**Alternatives:** Inline the pipeline in sync, expose a provider override, or stub fetch in sync tests.
**Consequences:** Retry and Re-run can reuse the per-entry seam. The stub and its unused override are removed (D-100).

If an open problem's crop instance or crop type cannot be found, use “General” as its crop name in the request. This preserves the problem as a candidate for link resolution and keeps internal IDs out of the request.

The PR owner approved updating the Anthropic and OpenAI live integration specs to verify the returned usage and its agreement with the billing log under the new result contract.

### D-112 — Use a query parameter for the read-only extraction review
**Type:** Technical
**Status:** Draft for review
**Date:** 2026-11-24
**Phase:** 8d-5
**Decision:** Direct review URLs use `/journal/sync?id=<entryId>`. SyncSheet adds `#sync`, which gives a loaded review a “Back to Sync” link to `/journal#sync`. Journal opens the sheet when that fragment is present and removes it when the sheet closes. Direct reviews link to `/journal` with the sheet closed. If either stored record is missing, show “No extraction to review” and link to `/journal` regardless of the fragment.
**Alternatives:** A dynamic path enumerated at build time, browser-history navigation, or additional query parameters (`from=sync` and `sync=open`).
**Consequences:** IDs generated after deployment work with the static export. Fixed destinations work independently of browser history. The fragment stays in the browser, so the service worker can match the precached review and Journal pages on offline reload.

### D-113 — Concrete ReviewOutcome record shape
**Type:** Technical
**Status:** Current
**Date:** 2026-12-01
**Phase:** 8e-1
**Context:** D-041 defined the outcome store's semantics but not its stored shape. 8e-5 writes
one record per reviewed card and the eval phase reads them, so the shape is a cross-phase
contract.
**Decision:** The `reviewOutcomes` store holds `ReviewOutcome` records:
`{ id: string; entryId: string; outcome: ReviewOutcomeValue; extracted: ExtractedEvent | null;
edits?: Partial<ExtractedEvent> }`, where
`ReviewOutcomeValue = 'confirmed_as_is' | 'confirmed_after_edit' | 'dismissed' | 'added_manually'`.
`extracted` is null only for `added_manually`. The outcome value is derived by the writer (8e-5)
from the card state, `extracted`, and `edits` (D-041); it is then stored, not recomputed on read.
**Alternatives:** Storing only the card state and recomputing the outcome on read (rejected: the
`PendingExtraction` is deleted on Done (D-086), so the card state is gone).
**Consequences:** Dismissed and edited cards stay measurable after the `PendingExtraction` is
deleted (D-086). A `by-entryId` index is deferred (§8 Q-1 of the 8e-1 plan).

---

### D-114 — Defer review outcome indexing and review card linkage
**Type:** Technical
**Status:** Current
**Date:** 2026-12-02
**Phase:** 8e-1
**Context:** Phase 8e-5 writes outcomes for AI evaluation. The outcome ID, source entry ID, and snapshots support the measurements defined in D-041. Done deletes the pending extraction (D-086).
**Decision:** Start evaluation reads through `lib/db.ts` using `getAll` and filter by `entryId` in memory. Add a single-field `by-entryId` index only if the evaluation workload demonstrates a need. Revisit `eventReviewId` only if evaluation needs to join outcomes to a separately retained record keyed by review card ID. [Approval in issue #113](https://github.com/apoorva89/garden-journal/issues/113).
**Alternatives:** Add the `by-entryId` index in 8e-1 before the evaluation workload is known, or persist `eventReviewId` in 8e-1 before there is a retained record to join.
**Consequences:** The initial evaluation queries scan the outcome store. Adding an index later would require a database wipe (D-034, D-101).

### D-115 — Review card-state predicates live in `lib/review/cardState.ts`
**Type:** Technical
**Status:** Current
**Date:** 2026-12-04
**Phase:** 8e-2
**Context:** Phase 8e-2 adds Confirm/Dismiss/undo and the Done gate. The Confirm-enable rule
(D-094, D-095) and the Done gate are referenced again by 8e-3 (instance condition) and 8e-4
(manual cards and the `edits` overlay), so the rule needs one home rather than being duplicated
in the component across sub-phases.
**Decision:** The rules are pure functions in `lib/review/cardState.ts`:
- `canConfirm(review: EventReview): boolean` reads the effective event type from the extraction
  overlaid with edits. General and lesson cards can be confirmed directly. Other types require a
  resolved crop and instance. Through 8e-4d, a Fix (renamed Treatment in 8e-4d) also requires
  a linked Problem (D-118). Starting in 8e-4e, D-120 supersedes only that link requirement.
- `isReviewComplete(events: EventReview[]): boolean` returns true when no event has status
  `pending` (vacuously true for an empty array).

  Later phases extend these predicates. Phase 8e-4c adds requirements for manual cards.
**Alternatives:** Inline the rule in `SyncReview.tsx` — rejected: not unit-testable without a DOM
and duplicated as each sub-phase adds a condition.
**Consequences:** The Confirm-enable and Done-gate rules have a single unit-tested source that
successive 8e sub-phases build on.

### D-116 — `InstanceQuickCreate` shared component contract
**Type:** Technical
**Status:** Current
**Date:** 2026-12-07
**Phase:** 8e-3
**Context:** D-051 specified a shared `InstanceQuickCreate` component but it was not realized in
code. Phase 8e-3 needs it in the review view to create a crop's instance for the entry's year, and
8e-4 ("create a new crop inline") and a future phase-4c nudge retrofit will reuse it.
**Decision:** `components/crops/InstanceQuickCreate.tsx` is the shared instance-creation form. Its
props are a required `cropTypeId: string`, a display `cropName: string`, and a prefilled
`year: number`; optional `variety?: string` and `nurseryName?: string` prefill (source defaults to
Nursery when a nursery name is supplied and Seed otherwise); and callbacks `onCreated(instance: CropInstance): void | Promise<void>` and
`onCancel()`. It creates exactly one `CropInstance` via `createCropInstance` and never updates an
existing one. It performs no crop-type search or crop-type creation; the `cropTypeId` is fixed by
the caller.
**Alternatives:** Inline the instance form per consumer (duplicates logic across the review view,
8e-4, and 4c); extend `NewCropForm` (couples a quick-create to a full screen with crop-type search).
**Consequences:** The review view (8e-3), the Edit Event screen's inline create (8e-4), and a future
4c retrofit share one creation form and prefill contract.

### D-117 — `general` event type is reserved for content with no crop
**Type:** Product
**Status:** Current
**Date:** 2026-12-09
**Phase:** 8e-4a
**Context:** D-065 states "content with no crop becomes type `general`." The model was applying this rule only in one direction: crop-specific activities such as "Planted okra" were being classified as `general` rather than `observation`. D-065 defines what must become `general` but does not explicitly prohibit `general` for crop-specific content.
**Decision:** The system instruction is tightened to state the rule in both directions: `general` is only used when the content has no specific crop; any crop-specific activity that does not fit a more specific type (`problem`, `fix`, `nursery_pickup`, `harvest`, `lesson`) uses `observation`.
**Alternatives:** Leave D-065 as-is and treat misclassification as a model quality issue. Rejected: the ambiguity is in the prompt, not the model, and the fix is a one-line clarification.
**Consequences:** Implementers writing the system instruction for 8e-4a must state the bidirectional rule. Existing test fixtures are unaffected; only future extractions change.

### D-118 — Edit model: nullable `extracted`, the edits overlay, and the Fix Confirm gate
**Type:** Technical
**Status:** Current, with the Problem requirement superseded by D-120 in 8e-4e
**Date:** 2026-12-09
**Phase:** 8e-4a
**Context:** The Edit Event screen lets the user change a reviewed event. Edits must be stored
beside the AI's extraction, never overwriting it, so a confirmed-as-is card can be distinguished
from a confirmed-after-edit one (D-041), and 8e-4c needs cards with no AI extraction at all.
**Decision:** `EventReview.extracted` is `ExtractedEvent | null`. A card's effective values are
`extracted` overlaid with `edits` (a `Partial<ExtractedEvent>`); an edited field wins, and when
`extracted` is null the values come from `edits`. The effective-value helper and the Confirm-enable
predicate live in `lib/review/cardState.ts`. `canConfirm` reads the effective event type; an
effective `fix` event is not confirmable until it links a committed open problem
(`resolvedLinkedProblemId !== null`), in addition to the existing crop+instance requirement.
Problem linkage is stored in `resolvedLinkedProblemId` (a resolved `CropEvent` id), not in `edits`.
When an edit changes the effective type away from `fix`, Save clears `resolvedLinkedProblemId` to
null so no stale problem link is left on a non-fix card; when the type stays `fix` with the linked
problem unchanged, Save preserves `resolvedLinkedProblemId`, and when the user selects a different
open problem Save stores the new id (the link can be corrected). This extends the `canConfirm` contract of
D-115 (which anticipated that later phases would extend, not replace, the predicates); D-115 stays
Current for the predicate-location decision. Making `extracted` nullable adds/removes no store or
index and needs no DB wipe (existing records are non-null and stay valid).
**Alternatives:** Overwrite `extracted` on edit (rejected — loses the as-is vs. edited distinction,
D-041); store the problem link as a label in `edits` (rejected — places a resolved id where a model
label belongs, I-15); keep `extracted` non-null and model manual cards differently (rejected —
duplicates the card shape for 8e-4c).
**Consequences:** 8e-4c sets `extracted` null for manually added cards; 8e-5 derives the outcome
value and the committed event from `extracted` + `edits`; 8e-4b adds crop editing that feeds the
same overlay.

### D-119 — Crop editing on the Edit Event screen

**Type:** Technical
**Status:** Current
**Date:** 2026-12-10
**Phase:** 8e-4b
**Context:** D-118 anticipated crop editing in the Edit Event dialog. The crop drives instance resolution in 8e-3 and the commit in 8e-5.
**Decision:** The Edit Event dialog offers a searchable picker over existing crop types for every event type except `general`. Inline creation saves a `CropType` immediately, including when the user later cancels the edit. The existing missing-instance notice opens `InstanceQuickCreate` where an instance is required (D-116). Save stores the crop in `EventReview.resolvedCropTypeId`, sets it to null for `general`, and preserves the original extraction. On a crop change, Save clears `resolvedInstanceId` and resolves it for the selected crop and the entry’s year only for events that write a `CropEvent`. Saving a lesson clears any instance because lessons belong to the crop type or are filed as general lessons. The picker lives inside the Edit dialog (D-082, D-118).
**Alternatives:** Storing the crop ID in the model-shaped `edits` overlay would duplicate a resolved field. Creating an instance inside the picker would duplicate the 8e-3 flow. Retaining the old instance ID could send the wrong crop instance to the commit.
**Consequences:** The manually added cards in 8e-4c and the commit in 8e-5 can use the existing resolved fields. A crop edit leaves those fields consistent.

## Infrastructure & testing

### D-075 — next-pwa for the service worker
**Type:** Technical
**Status:** Superseded by D-076
**Phase:** 1
**Context:** The app needs a service worker to work offline as an installed PWA.
**Decision:** Use next-pwa with static export.
**Why superseded:** next-pwa is no longer maintained. Workbox offers cleaner abstractions and more control over configuration.

### D-076 — Workbox `injectManifest` with a custom build script
**Type:** Technical
**Status:** Current
**Phase:** 1
**Context:** The service worker needs explicit control over what is cached, and next-pwa was no longer maintained.
**Decision:** Workbox in `injectManifest` mode, run by `scripts/build-sw.mjs` after the static export:
- `injectManifest` injects the precache list into `src/sw.js`, writing a temporary file. The list covers HTML, text files, `_next/static` JS and CSS, images, fonts, and `manifest.json` from `out/`, with every URL prefixed by the base path.
- Rollup then bundles that file with the Workbox packages into a single IIFE at `out/sw.js`, and the temporary file is deleted. Injecting before bundling means the manifest placeholder appears exactly once when Workbox scans the source.

At runtime, `src/sw.js`:
- Precaches the build output, ignoring the `id` and `_rsc` query parameters when matching requests to cached files.
- Serves every navigation from the precached `index.html` app shell, except paths matching `_next` or `/api/`.
- Deletes caches left by older Workbox versions.
- Calls `clientsClaim()`, so a newly activated worker controls open pages immediately.
- Registers no runtime routes. Requests outside the precache, including Open-Meteo and AI calls, go to the network and are never cached.

**Alternatives:** next-pwa (D-075).
**Consequences:**
- The app loads fully offline from the precache.
- Weather and AI responses are never served from cache.
- The worker doesn't call `skipWaiting()`. A newly deployed version installs but only activates once every window of the app has been closed.

### D-077 — Fixed `start_url`; install from Safari
**Type:** Technical
**Status:** Current
**Phase:** 1
**Context:** The app is hosted under a subpath and installed on iPhone.
**Decision:** `start_url` stays `/garden-journal/`. On iOS the app installs from Safari only.
**Alternatives:** Not recorded.
**Consequences:** Changing the path would break installed copies.

### D-078 — GitHub Pages artifact deploy
**Type:** Technical
**Status:** Current
**Phase:** 1
**Context:** The static export needs hosting and a CI pipeline.
**Decision:** GitHub Actions runs Vitest, then the build, then deploys a Pages artifact.
**Alternatives:** A `gh-pages` branch.
**Consequences:** A failing test blocks deployment.

### D-079 — Test only in the home-screen app
**Type:** Technical
**Status:** Current
**Phase:** Cross-cutting
**Context:** On iOS, Safari and the installed home-screen app keep separate storage, even for the same origin.
**Decision:** On-device testing happens only in the installed home-screen app.
**Alternatives:** Not recorded.
**Consequences:** Data entered in Safari isn't visible in the installed app, and the reverse.

### D-080 — Testing approach
**Type:** Technical
**Status:** Current
**Phase:** Cross-cutting
**Context:** Different parts of the app fail in different ways.
**Decision:**
- Vitest with fake-indexeddb, test-first, for data-layer query functions and AI schemas.
- Playwright end-to-end tests.
- Manual on-device checks after each phase.

**Alternatives:** Component tests with Testing Library, rejected because they would mostly assert behavior the browser already guarantees.
**Consequences:** Simple CRUD functions don't get their own tests.

### D-081 — Database wipe button, always visible, first in Settings
**Type:** Technical
**Status:** Current
**Phase:** 7a, 7c
**Context:** Schema bumps require a wipe (D-034), including on the deployed app.
**Decision:** `resetDatabase()` deletes and recreates the database. A "Wipe local database" button is the first item in Settings, always visible, and asks for confirmation before running.
**Alternatives:** Hiding the button in production builds. Rejected because it would disappear on the deployed app, exactly where on-device testing happens. A temporary developer-only route was used before Settings existed.
**Consequences:** One tap plus a confirmation erases all local data.

### D-082 — Navigation denylist in the service worker
**Type:** Technical
**Status:** Current
**Phase:** 1
**Context:** The `NavigationRoute` in `src/sw.js` serves the precached `index.html` shell for any navigation not already matched by the precache. A denylist exempts `/_next/` and `/api/` paths from that fallback.
**Decision:** Keep the denylist patterns as `[/^\/_next\//, /\/api\//]`. Do not modify them without testing navigation on-device.

The patterns appear mismatched to the app's URL structure at first glance: all precached assets are prefixed with the base path (`/garden-journal/_next/static/…`), so the anchored pattern `/^\/_next\//` would not exclude a navigation to `/garden-journal/_next/…`. However, this mismatch is harmless in practice: `_next/static/` JS and CSS files are loaded as subresource fetches, not navigation requests, so they never reach `NavigationRoute` at all. The patterns work empirically, but the interaction between the base-path prefix and the regex anchoring is subtle enough that changes carry real risk on iOS Safari.

**Alternatives:** Not recorded.
**Consequences:** Navigation to all app pages works offline. The exact mechanism depends on this specific regex/base-path interaction; any edit must be verified on-device before merging.

### D-101 — Runtime schema check for stale local databases
**Type:** Technical
**Status:** Current
**Date:** 2026-10-22
**Phase:** schema-guard
**Context:** The app wipes the database instead of migrating it (D-034). When a phase adds a new store, a tester on an old local DB hits runtime errors with no indication that a wipe is needed.
**Decision:** On startup, before any data is read, check that the local DB contains the stores and indexes the code expects. If it does not, show a blocking screen asking the user to wipe the database. The check never migrates or automatically wipes; the user must confirm.
**Alternatives:** Incrementing the DB version to trigger a migration (D-034 rejects migrations). A non-blocking warning banner (easily missed).
**Consequences:** A tester on a stale DB sees the blocking screen immediately. Legacy data shapes — a field holding an unexpected value — are not detectable by this check.

### D-102 — Provider and model lists live in a single config module
**Type:** Technical
**Status:** Current
**Date:** 2026-10-28
**Phase:** issue-32
**Context:** ARCHITECTURE.md §9 invariant 18 and D-035 state that provider and model come from Settings, never from code. In practice the Settings page contained a hardcoded `['anthropic', 'openai']` array, making it impossible to enforce this invariant by test. The same strings would have to be updated in multiple places when a provider is added.
**Decision:** A single module `lib/ai/providerConfig.ts` holds the canonical list of `ProviderConfig` entries (ID, label, model names, key placeholder). The Settings page imports from this module; no other source file names a provider ID or model string as a literal. A structural literal scan test (AC1) enforces this mechanically. Provider IDs and model names in `lib/db.ts` are TypeScript property key names (not string literals) and are excluded from the scan; schema changes to `lib/db.ts` remain out of scope per D-035.
**Alternatives:** Keeping the inline array (no enforcement). A union type for providers (rejected by D-035).
**Consequences:** Adding a provider or model requires editing only `lib/ai/providerConfig.ts`. The structural scan fails the build if a string literal escapes into other source files.

### D-120 — Treatments can stand alone
**Type:** Product
**Status:** Current
**Phase:** 8e-4d, 8e-4e, 8e-4f, 8e-5
**Context:** A gardener may record an intervention before identifying the cause or reviewing the entry that describes it. “Treatment” also leaves the outcome open.
**Decision:** Rename Fix to Treatment throughout the app, including the stored and extracted value `treatment`, under the pre-release reset policy (D-034). Remove the required link in review (D-118), then in extraction (D-093). Keep AI suggestions using D-063. The picker offers committed open Problems for the entry year, same crop first. The gardener can choose, change or clear a link.
**Consequences:** Pending cards never serve as link targets. Done needs no special write order. Only linked Treatments offer “Mark resolved”, unchecked by default (D-071). Other confirmation and routine-care rules remain in force.

### D-121 — Edit Treatment links on the crop timeline
**Type:** Product
**Status:** Current
**Phase:** 9a, 9a-1, 9b
**Context:** A related Problem may be committed later, even when both events came from one entry.
**Decision:** Show every Treatment on its crop timeline. Reuse the review picker there to add, change or remove a saved link. Issues shows Treatments only within their linked Problem’s thread (D-012).
**Consequences:** The gardener can connect events after review without coordinating pending cards. Link changes alone never resolve or reopen a Problem (D-028).

### D-122 — Manually added review cards and their Confirm gate
**Type:** Technical
**Status:** Current, with the mandatory Fix/Treatment link requirement superseded by D-120 in 8e-4e.
**Date:** 2026-12-14
**Phase:** 8e-4c
**Context:** The review loop showed only events the AI extracted; a gardener needs to add an event
the model missed. D-118 made `EventReview.extracted` nullable as groundwork and D-113 reserved the
`added_manually` outcome; D-115 anticipated that 8e-4c adds requirements for manual cards.
**Decision:** “Add missed event” opens Edit Event on a pending `EventReview` with a fresh ID.
The crop, instance and linked problem IDs and `extracted` are null. The card starts without
`edits` and takes the entry date as `resolvedDate` because the dialog has no date field.
The first Save appends the card to the entry’s `PendingExtraction`. Closing before that
discards the draft. Cancelling a later edit preserves the saved card.

Manual cards take their values from `edits` alone. Confirm requires an event type and notes
that contain non-whitespace text. The notes check applies only when `extracted === null`.
The existing rules still apply. Fix requires a linked problem, and every type except general
and lesson requires a resolved crop and instance. The Edit dialog and instance resolution
work unchanged (D-116, D-118, D-119).

**Alternatives:** Saving immediately and deleting on Cancel could leave orphan cards after
navigation. Requiring notes on all cards would change the rules for AI cards. A separate
manual editor would duplicate the existing support for null extractions.

**Consequences:** In 8e-5 the commit uses the entry date for the event date and year and
records an `added_manually` outcome with `extracted` null.

### D-123 — Share scroll locking across modal dialogs and sheets

**Context** — A swipe on the native dialog backdrop could scroll the journal behind
Add missed event and Edit. Native backdrop touches can target the dialog itself.
Restoring the page position on close can hide the movement from tests.

**Decision** — Use `components/Modal.tsx` for every modal dialog and sheet.
Its `useScrollLock` hook locks the page root, blocks background touches and
restores the previous overflow and scroll position on cleanup. Keep long content
scrollable within the modal and contain overscroll at both ends. SchemaGuard
renders in place of the application, so there is no underlying page to lock.

**Alternatives** — Calling the hook separately in every dialog would leave each
new caller responsible for remembering it.

**Consequences** — ESLint flags direct dialog usage and common dimmed backdrops.
Reviewers check custom overlays too. Browser tests must measure page position
during backdrop gestures while the modal is still open.

### D-124 — Share the Treatment link picker’s read and ordering helpers

**Type:** Technical\
**Status:** Current\
**Phase:** 8e-4e\
**Date:** 2026-12-21

**Context** — Review and timeline editing (9a-1, D-121) need the same eligible Problems
and crop ordering. The gardener can change crops while the picker is open.

**Decision** — `getOpenProblemsForLinking(targetYear, database?)` in `lib/db.ts` returns
the entry year’s committed open Problems as `ProblemForLink[]`. Each is a `CropEvent` with
a read-time `resolvedCropTypeId: string | null`. A missing instance yields null.
`orderProblemsForLink(problems, selectedCropTypeId)` in `lib/review/problemLink.ts`
puts matches first, preserving source order within both groups. With no selected crop,
it preserves the entire source order.

**Alternatives** — Sorting each group newest first would add a date rule beyond D-120.

**Consequences** — Both screens can reorder the same results when the crop changes
without another database read or a stored crop type field on events.

---

### D-125 — Date edit with a pending extraction: silent re-resolution
**Type:** Product
**Status:** Current
**Date:** 2026-12-22
**Phase:** 12a, 8f-3

**Context:** D-096 makes a review stale when `entry.updatedAt` is later than
`pendingExtraction.createdAt`. D-085 bumps `updatedAt` on date edits. The entry
date is passed to `buildExtractionRequest` for relative-date resolution (D-093);
if the date changes, extracted events with relative date references resolve
differently against the new date. Currently there is no UI for a user to manually
set a card's `resolvedDate`; it is always system-set.

**Decision:** When an entry's date is edited and a `PendingExtraction` exists for
that entry, the date-save transaction calls `resolveDate` on each pending card's
`extracted.eventDate` against the new entry date and patches only `resolvedDate`
on the existing card. All other `EventReview` fields (status, edits,
`resolvedCropTypeId`, `resolvedLinkedProblemId`, `resolvedInstanceId`) are
preserved as-is. `PendingExtraction.createdAt` is advanced to match the new
`entry.updatedAt`, so the D-096 staleness check does not fire for the date
change alone. No stale prompt is shown and no AI call is made.

**Alternatives:** Treating a date edit as making the review stale (adds Keep/Re-run
friction for a non-text change). Scanning the entry text for relative date keywords
before deciding whether to re-resolve (heuristic, fragile, and unnecessary given
`resolveDate` is a cheap pure function). Calling `resolveExtractedEvents` in full
would silently discard status, edits, and resolved IDs on existing cards because
that function returns fresh reviews with new IDs; `resolveDate` per card is the
correct scope. `labelMap` is also not stored in `PendingExtraction`, so the full
function cannot be called without rebuilding it.

**Consequences:** 8f-3's Done-when list gains one criterion covering the date-edit
case. 12a's date-save transaction must patch `resolvedDate` on pending cards and
advance `PendingExtraction.createdAt`. If a card date-editing UI is ever added, a
flag distinguishing user-set from system-set `resolvedDate` will be needed before
this rule can be safely maintained.

---

### D-126 — 12b committed-event proposal is a separate step after the date save
**Type:** Product
**Status:** Current
**Date:** 2026-12-22
**Phase:** 12b

**Context:** When an entry's date is edited and the entry has committed events,
those events carry dates from the old entry date. D-089 restricts committed event
date changes to the 12b proposal mechanism. The choice was between an atomic
save-and-proposal (Option A) and a separate step after the save (Option B).

**Decision:** Option B. The entry date saves immediately, including any pending-
extraction re-resolution (D-125). The 12b committed-event date proposal appears as
a separate step afterward. Cancelling the proposal leaves the entry date updated
and the committed events on their old dates. If the entry also has a pending
extraction, the date save re-resolves it (D-125) before the proposal is shown —
the two flows do not overlap.

**Alternatives:** Option A (atomic): cleaner cancel semantics, but adds significant
complexity to the save path for an operation expected to be rare.

**Consequences:** Date edits on entries with committed events leave a brief window
where the entry date and event dates are mismatched. This is acceptable given the
infrequency. The entry's `updatedAt` is updated by the date save, before the
proposal appears.

---

### D-127 — Done commits in one transaction via `commitReview`
**Type:** Technical
**Status:** Current
**Date:** 2026-12-22
**Phase:** 8e-5
**Context:** Tapping Done must commit every confirmed review card, record an outcome per card,
finalize the entry, and delete the `PendingExtraction`, with an all-or-nothing guarantee
(build plan 8e-5; D-041, D-086, D-097). The commit spans six stores and includes a lesson append,
which `addLessonToCropType` (D-033) normally performs in its own transaction.
**Decision:** `commitReview` in `lib/db.ts` performs the whole commit in one `readwrite`
transaction over `cropEvents`, `generalNotes`, `cropTypes`, `journalEntries`, `pendingExtractions`,
and `reviewOutcomes`. It reads the entry and `PendingExtraction` inside the transaction, writes a
`CropEvent`/`GeneralNote`/lesson for each confirmed card by its effective event type, writes one
`ReviewOutcome` per card, sets `extractionReviewedAt` and reapplies the D-097 `needsSync` rule,
deletes the `PendingExtraction`, and returns every affected record — the updated entry, the created
`CropEvent`/`GeneralNote`/`ReviewOutcome` records, any `CropType` updated by a lesson append, any
problem `CropEvent` marked resolved, and the deleted `PendingExtraction` (invariant 11, D-036). The lesson append
is performed inside this transaction, not by calling `addLessonToCropType`, so it rolls back with
the rest. The outcome value is derived by the pure `reviewOutcomeValue(review)` in
`lib/review/cardState.ts` (extending the D-115 module): `dismissed` for a dismissed card,
`added_manually` for a confirmed card with null `extracted`, `confirmed_after_edit` for a confirmed
card with `edits`, else `confirmed_as_is`. Committed `CropEvent`s carry `photos: []` (8e-6) and
null weather.
**Alternatives:** Chaining existing single-store mutators — rejected, each opens its own
auto-commit transaction, so a mid-chain failure leaves a partial commit. Changing
`addLessonToCropType` to take an external transaction — rejected, needless churn to a shared
function. A separate `lib/review/reviewOutcome.ts` module — rejected, one small pure function fits
in `cardState.ts`.
**Consequences:** Done is atomic; dismissed and edited cards stay measurable via the outcome store
after the `PendingExtraction` is deleted (D-086). 9a reads committed events by `CropEvent.entryId`.

---

### D-128 — Defer Timeline weather beyond 9a
**Type:** Product
**Status:** Current
**Date:** 2026-12-22
**Phase:** 8e-5
**Context:** Done can run before weather arrives (D-097). A later sync can fill in the
journal entry’s weather, and an event may have a different date from its entry.
**Decision:** Keep weather on journal entries. At commit, leave both `CropEvent.weatherC`
and `CropEvent.weatherIcon` null. Defer Timeline weather beyond 9a.
**Alternatives:** Copy weather at Done or display linked entry weather in 9a.
**Consequences:** If the Timeline later shows weather, read it from the linked entry
only when weather is available and the entry and event dates match.

---

### D-129 — Sowing, transplanting and the Crop Timeline season summary
**Type:** Product
**Status:** Current
**Date:** 2026-12-23
**Phase:** 9a-a
**Context:** The Timeline needs distinct dates for starting seeds, collecting nursery plants
and planting out (issue #156).
**Decision:** Use `sown` for seeds placed in soil or trays and `transplanted` for a nursery
sapling or indoor seedling moved to its final outdoor location. Reserve `nursery_pickup` for
collecting a sapling from the nursery and `observation` for crop activity with no better fit.
**Alternatives:** Inferring planting dates from observation or pickup text is unreliable.
A single `planted` type loses the distinction between sowing and transplanting.
**Consequences:** Both new values appear in `ExtractedEventSchema` and `CropEvent.type`.
They require a resolved crop instance and commit through the same path as harvest and pickup.

In 9a-b, show up to four separate season summary boxes using event dates.

- For nursery plants, show Picked up, First harvest and Last harvest. Insert Transplanted
  after Picked up only if the transplant date differs from the pickup date.
- For crops grown from seed, show Sowed, then Transplanted if present, then First harvest
  and Last harvest.
- With no planting event, show only the two harvest boxes. With no events, hide the summary.

### D-130 — Crop Timeline season-summary harvest boxes and layout selection
**Type:** Product
**Status:** Current
**Date:** 2026-12-27
**Phase:** 9a-b
**Context:** D-129 defines the season-summary boxes but is silent on (a) how the two harvest
boxes render when an instance has planting events but zero or one harvest events, and (b) what
selects the planting layout when events are missing or do not match the recorded origin.
**Decision:** When an instance has any events, always render both harvest boxes (`First
harvest`, `Last harvest`), using `—` for a missing date: a single harvest shows its date as
`First harvest` and `—` as `Last harvest`; no harvest events shows both as `—`. Origin boxes
(Sowed/Picked up/Transplanted) are still omitted when their event is absent. The summary is
hidden only when the instance has zero events. Select the planting layout from the required
`CropInstance.source.type` — `seed` → Sowed/Transplanted, `nursery` → Picked up/Transplanted —
never from event presence, with no unknown fallback. Planting events that do not match the
chosen layout still appear in the timeline event list; only the summary's origin box is
affected.
**Alternatives:** Show harvest boxes only when ≥1/≥2 harvest events and suppress the summary
when the box set is empty — rejected in favour of stable headline dates. Choose the layout from
event precedence — rejected; `source.type` is the instance's recorded origin and more reliable
than a possibly-stray event.
**Consequences:** `lib/timeline/seasonSummary.ts` takes the instance's `source` and its
`CropEvent[]`. D-129 remains the source of the box definitions; D-130 only refines the
harvest-box rendering and the layout selection.

### D-131 — Review instance picker; instance source shown as context only
**Type:** Product
**Status:** Current
**Date:** 2026-12-28
**Phase:** 9a-c
**Context:** When the AI matched an event to a crop type, `resolveInstances` auto-selected the
earliest instance for that crop type and year, silently picking the wrong one when a crop type
has several instances in a year (issue #159).
**Decision:** `resolveInstances` sets `resolvedInstanceId` only when exactly one instance
matches the card's crop type and year. Two or more matches leave the card unresolved and the
review shows a picker listing each instance by label, optional variety, year and source, with a "Create new
instance" action; zero matches keep the existing single quick-create gate. When exactly one
instance matches it is auto-selected with no picker, but the card displays that resolved
instance's label, optional variety and year so the gardener can see which instance will receive the event (issue
#166 display half); no picker affordance is shown in the single-instance case because there is
nothing to change to. Confirm stays
blocked while the instance is unresolved (existing `canConfirm` rule). The instance `source` is
shown only as selection context to help the user tell instances apart; the review never
suggests, overrides or warns about the event type based on source. Resolving, selecting,
switching or creating an instance preserves the extracted type and any explicit Edit override,
which is what commits. No `source` value and no instance id is ever sent to the AI (invariant
15).
**Alternatives:** Keep auto-selecting the earliest instance — rejected, it silently
mis-associates events. Suggest a planting type from the instance source (silent edit, Edit
prefill, or an accept/dismiss prompt) — rejected, source is context only with no suggestions,
warnings or automatic edits. Send `source` to the AI to disambiguate — rejected, source stays
client-side (issue #159).
**Consequences:** `resolveInstances` moves to a pure `lib/` module (`lib/resolveInstances.ts`)
and gains unit tests. `ARCHITECTURE.md §2` gains a row.

### D-132 — Manual planting-date events with a nullable `entryId` and a planting-type selector
**Type:** Product + Data
**Status:** Current
**Date:** 2026-12-28
**Phase:** 9a-c
**Context:** The Crop Timeline season summary has no action when an instance has no planting
event (issue #159). Recording one needs a `CropEvent` that did not come from a journal entry.
**Decision:** `CropEvent.entryId` becomes `string | null`. When the summary is visible and
no `sown`, `transplanted`, or `nursery_pickup` event exists, its first stat box offers
"Add planting date". Manual choices follow D-130 exactly. Seed offers Sown (`sown`, default)
and Transplanted (`transplanted`). Nursery offers Nursery pickup (`nursery_pickup`, default)
and Transplanted (`transplanted`). This restriction applies only to manual creation.
Existing event display and sync review (D-131) are unchanged. On explicit confirm it writes one `CropEvent` directly to
`cropEvents` with `entryId: null`, the chosen date and type, the instance id, empty notes, a
null problem link and empty photos. Cancel/dismiss writes nothing. A manually-created event's
timeline card renders normally with no source-entry link (none exists on the card today). This
write bypasses the extraction review path but is a deliberate, explicitly-confirmed user create
action, consistent with invariant 14's intent.
**Alternatives:** Offering all three types for either source would allow saves with no
corresponding D-130 origin box. A fixed source default would prevent recording Transplanted.
Keep `entryId` required
and synthesise a placeholder entry — rejected, it pollutes the journal. Defer the CTA — rejected,
it is the 9a-c deliverable.
**Consequences:** No store or index change and no wipe (see §6). The `by-entryId` index omits
null-keyed records. `ARCHITECTURE.md §3` `CropEvent.entryId` row notes the nullability.

### D-133 — Shared provisional date-picker component (issue #171)
**Type:** Technical + Product
**Status:** Current
**Date:** 2026-12-28
**Phase:** 9a-c
**Context:** The iOS native `<input type="date">` dismisses after a month change, forcing the
user to reopen it to pick the day (issue #171). The new "Add planting date" CTA must not inherit
this regression.
**Decision:** A reusable in-app date-picker component lets the user set day, month and year in
one interaction, keeps changes provisional until an explicit Confirm, discards them on Dismiss,
uses no `autoFocus`, and preserves the `interactiveWidget: resizes-visual` viewport behaviour.
When changing the month or year makes the currently selected day invalid for the destination
month, the picker adjusts the provisional day to the last valid day of that month (February 28
or 29 as appropriate) rather than clearing it, blocking Confirm, or closing; it stays open until
the user explicitly confirms or dismisses. If presented as an overlay or sheet it uses the shared
`<Modal>` (invariant 21). 9a-c wires it to the Add planting date CTA only.
**Alternatives:** Reuse the native date input for the CTA — rejected, it reproduces #171 on a
new surface. Add a third-party date-picker dependency — rejected, no new dependency is
warranted.
**Consequences:** The component is built now and reused by the #171 follow-up, which will
retrofit the existing New Entry date pill and the Entry Detail date edit. That retrofit replaces
the native picker those surfaces use today and therefore reverses D-044 ("Tapping it opens the
native date picker"); it requires human approval and is out of scope here. This phase does not
change D-044, because it adds a new CTA and does not touch the New Entry pill.

### D-134 — Identify crop instances by crop type, label, variety and year
**Type:** Technical
**Status:** Approved for 8e-6a. Refines D-037.
**Phase:** 8e-6a
**Context:** A gardener can grow the same variety twice in one year. A label distinguishes those plantings even when the variety is unknown. One bed can also contain several varieties of the same crop in the same year.
**Decision:** Require a trimmed, nonblank `CropInstance.label` and make `variety` optional. Enforce uniqueness with the unique `by-cropType-label-variety-year` index on `['cropTypeId', 'label', 'varietyKey', 'year']`. Each create and update derives `varietyKey` from trimmed variety, preserving case. For missing or blank input, omit `variety` and store an empty key string. Permit compound indexes solely to enforce uniqueness. Reads continue to use one single-field index and filter or sort in memory (D-037).
**Alternatives:** Requiring unique varieties would exclude repeated plantings. A separate pre-save check can race with another write. Indexing optional variety directly would let missing values bypass uniqueness.
**Consequences:** IndexedDB rejects duplicate writes atomically. `createCropInstance` propagates `ConstraintError` so both forms can name the conflicting variety when supplied. Crop Detail, Timeline, the picker and the resolved review card show the label followed by variety when present. Events stay linked by instance ID. The implementation updates ARCHITECTURE §3 and §9 invariant 10 and requires a database wipe under D-034.

### D-136 — Leave the label empty for nursery pickups
**Type:** Product
**Status:** Approved on 2026-12-30.
**Phase:** 8e-6a
**Context:** The extraction schema has no label field. Gardeners choose labels to distinguish plantings of the same variety (D-134).
**Decision:** When a gardener opens quick-create from a `nursery_pickup` review card, prefill `variety` and `nurseryName` from the extraction. Leave `label` empty and disable Create until the gardener enters a nonblank label.
**Alternatives:** Copying the variety would give repeated plantings the same default label. Copying the nursery name would identify the supplier. Both values already have their own fields.

### D-137 — Derive cover photos from crop events
**Type:** Architecture
**Status:** Current
**Phase:** 8e-6b
**Supersedes:** D-046 and D-074
**Context:** A gardener can grow several instances of one crop in the same year. A crop tag and a year cannot identify which planting a photo shows.
**Decision:** Save entry photos without crop tags. For each cover, read events by crop type or instance, order by descending event date and use the first photo ID on the first event with photos. A single-field `cropEvents.by-cropTypeId` index uses the immutable crop type copied from the instance on creation. Instance covers use `by-cropInstanceId`. The storage-only event type `photo` allows a photo assignment without an extracted observation. The extraction schema stays unchanged.
**Alternatives:** Looking up each instance separately would require multiple event queries per grid tile. Keeping tags would duplicate the assignment and still leave same-year plantings ambiguous.
**Consequences:** The schema requires a wipe (D-034). Covers fall back to colour swatches until the review transaction writes photo assignments and crop type IDs in 8e-6c.
