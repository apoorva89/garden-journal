# PR #130 iPhone test checklist

Run in the installed Garden Journal app from the Home Screen. Record the build, iPhone model, iOS version, and any **Fail** or **Blocked** results. No Mac, Web Inspector, or database wipe is needed.

## Recorded iPhone results

- **Passed — button reachability.** Save and Cancel were both reachable with the keyboard open in the installed app.
- Background scrolling in Sync and tap-through in the instance creation dialog are tracked in [issue #131](https://github.com/apoorva89/garden-journal/issues/131).

## Setup in the app

1. While online, set **Location** and configure a working AI provider and model in **Settings**. Record the provider and model without the key.
2. In **Crops**, add an **Okra** instance for 2026 if you need one. For missing-instance checks, use a crop in your roster with an instance in another year only.
3. In **Journal**, create the entries below on separate unused dates in 2026. Open **Journal → Sync → Sync Now**, then **Review →** for each entry. Keep the reviews available for testing.

| Entry notes | Use |
| --- | --- |
| `Planted okra` | Exact live prompt. Expect **Observation** linked to **Okra**. |
| `Cleaned and sharpened the garden tools.` | If the provider extracts an event, expect **General** with no specific crop. |
| `Harvested six okra pods this morning. Found aphids on the underside of the okra leaves this afternoon.` | Multi-card review. Enter both sentences as one paragraph. Expect a Harvest and a Problem card. If fewer than two cards appear, record the extraction result and mark the multi-card UI checks blocked for this entry. |
| `Checked the [crop] leaves.` | Replace `[crop]` with the roster crop that has no 2026 instance. Use a crop-specific Observation for the instance checks. |

Record the actual live cards before editing. **Planted okra** yielding General or missing its Okra link is a failure. If Sync cannot get a provider response, or you cannot produce a prerequisite card for a later check, record the affected test as blocked with the reason.

## Editing and review

- [ ] **Open and revert.** Open **Edit**. Type and Notes match the card, Crop is read-only, and Save is disabled. Check all seven types (Observation, Problem, Fix, Nursery pickup, Harvest, Lesson, General). Change and restore the type, then the notes. Save enables for each change and disables when restored. Fix and Lesson show their respective fields immediately and hide them when you switch away.
- [ ] **Save and reopen.** In a multi-card review, change one card’s type to Lesson and enter distinct multiline notes. Save. The same card shows the edits and **Pending**. Reopen Edit, then go **Back to Sync** and reopen Review. The edits persist. Other cards and the original journal text retain their values. On the crop page, verify that saving the review edit did not file a lesson.
- [ ] **Cancel and save on decided cards.** Run once after Confirm and once after Dismiss. Open Edit with no changes and check Save is disabled. Change the type and notes, then Cancel. Reopen to verify the saved values and status are intact. Make a real change and Save. The card returns to **Pending**, with Confirm and Dismiss shown again.
- [ ] **Undo and Done.** With two or more cards, decide just one. **Done** stays disabled while any card is pending. Decide the rest and check Done enables. Undo a confirmation, then repeat with a dismissal. Each Undo returns its card to Pending and disables Done. Decide all again, edit and save one, and check Done disables again. This is a button-state check.

## Crop, instance, and Lesson

- [ ] **Lesson destinations.** Edit a crop-free General card to Lesson and verify **Filed as a general lesson**. Save and check Confirm stays enabled. Change it to Observation and check Confirm disables. On a crop-linked card, Lesson shows **Filed under [crop]**. Changing a crop-linked card to General keeps the crop visible and allows Confirm.
- [ ] **Instance notice and lookup.** With a crop-linked Observation missing an instance, check the notice appears and Confirm is disabled. Save as Lesson, then back as Observation. The notice disappears and returns, and Confirm updates both times. Tap **Create instance**, create a Seed instance, and check the notice clears and Confirm enables. To check lookup on Save, change a crop-linked General card to Observation once with a matching instance and once without (use separate crops or save before creating the instance). Confirm and the notice reflect the result immediately.

## Fix empty state

- [ ] **Empty state and Confirm.** On an Observation with a resolved crop and instance, save as Fix without linking. Confirm disables. If there are no committed open problems for the entry year, Edit shows **No open problems for [year].** and a disabled picker.


## Layout and offline

- [ ] **Keyboard and scrolling.** In light and dark mode, open Edit, select Fix, focus Notes, and enter several lines. Swipe toward Save and Cancel with the keyboard open. Repeat in landscape if supported, or with larger text. Check readability, picker access, the Home indicator, and that the background stays still. Dismiss the keyboard and verify the draft survives. Record whether controls are reachable with the keyboard open, only after dismissal, or still clipped after dismissal. Save once and repeat with Cancel.
- [ ] **Offline save and reopen.** Open Journal and Review online first. With a pending review open, turn on Airplane Mode and verify Wi‑Fi is off. Edit and save notes. Return via **Back to Sync** and reopen Review. Then fully close and relaunch the installed app while still offline and verify the edited notes and Pending status. Record launch or navigation failures separately from edit or persistence failures.
