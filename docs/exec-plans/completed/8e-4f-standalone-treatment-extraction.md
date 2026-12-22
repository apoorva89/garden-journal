# Exec plan: Standalone Treatment extraction

Build plan: docs/BUILD_PLAN.md, phase 8e-4f
Approved: 2026-12-21, user

Rules for this file:

- Sections 1 to 8 are the approved contract. Do not change them without an approved plan change (section 11).
- Sections 9 to 11 are living. Update them as work proceeds.
- Write "None" for any section with nothing to record. Do not invent entries.
- Checklists appear only in section 9.

## 1. Purpose

Finish the D-120 progression that lets a Treatment stand on its own. 8e-4e removed the mandatory Problem link in review; this phase removes it from the extraction instructions so the model may emit a Treatment with a null problem reference when no matching open Problem exists, while still suggesting a committed open-Problem label when one matches (D-063). It also covers the resulting review cards with test responses. Touches `ARCHITECTURE.md` §5 (request building / AI trust boundary). No schema change.

## 2. Scope

### In scope

- Change `SYSTEM_PROMPT` in `lib/ai/requestBuilder.ts`: remove the rule "A Treatment event requires a previously identified Problem. Do not create a Treatment without a linked open Problem." Replace it with guidance that a Treatment is permitted with a null `linkedProblemRef` when no listed open Problem matches, and that the model should suggest the matching open-Problem label when one does match (D-063 suggestion behaviour retained per D-120). Exact wording is the implementer's choice.
- Keep every other extraction rule unchanged: routine care is not extracted unless noteworthy; one event per crop per sentence; `observation` vs `general` per D-117 (with the `observation` rule stated before the `general` rule); notes near-verbatim; `nurseryName`/`variety` only when stated.
- Replace the existing `requestBuilder.test.ts` assertion of the now-superseded mandatory-link rule with assertions of the new behaviour, preserving its coverage of the other rules (D-117 ordering, routine care, near-verbatim, nursery fields).
- Add test coverage of the resulting review cards by feeding Treatment extraction responses through `resolveExtractedEvents`: a null `linkedProblemRef` reaches review unlinked; a valid label resolves to the committed ID; an unknown label stays unlinked.

### Out of scope

- Any change to `ExtractedEventSchema` or the `EventReview` type. `linkedProblemRef` is already nullable (schema built in 8d-2/8d-4), so no schema work is needed and I-17 is untouched.
- Any change to `resolveExtractedEvents` source. The resolver already maps a null or unknown `linkedProblemRef` to `null` and a known label to the committed ID via `labelMap` (8d-4). AC-2 and AC-3 are therefore regression coverage that documents existing resolver behaviour under the new prompt; their tests are expected to pass on first run, and only AC-1 drives a source change. This is called out so the reviewer does not read the passing-first tests as a missing change.
- Review-UI link behaviour (keep/change/clear/add a link): delivered in 8e-4e.
- Commit on Done, including the "Mark resolved" checkbox on a linked Treatment: phase 8e-5.
- Provider adapters (`anthropicProvider.ts`, `openaiProvider.ts`) and the orchestrator: unchanged.

## 3. Files

Single reviewable PR; the prompt change and its tests are tightly coupled.

- `lib/` — `lib/ai/requestBuilder.ts`: edit `SYSTEM_PROMPT` only. [STOP-ASK: extraction spec — pre-approved by build plan 8e-4f and D-120]
- `tests/` —
  - `lib/__tests__/requestBuilder.test.ts`: replace the `Treatment retains the Problem rule` test with the AC-1 and AC-4 assertions. The mandatory-link assertions are removed because D-120 supersedes that rule; the other assertions in that test (D-117 ordering, routine care, near-verbatim, `nurseryName`/`variety`) are retained so no coverage is lost.
  - `lib/__tests__/eventResolver.test.ts`: add the AC-2 and AC-3 Treatment-card cases.

Docs:

- `ARCHITECTURE.md`: no change. §5 describes the data-tag boundary and the `general`/`observation` rule (D-117) but does not state the Treatment-link extraction rule, so removing it creates no contradiction. §4 already records that Treatment cards can be confirmed without a link (D-120).
- `docs/DECISIONS.md`: no change. D-120 is Current and already says "Remove the required link in review (D-118), then in extraction (D-093)"; D-093's status line already reads "superseded by D-120 in 8e-4f". No new or edited D-entry is needed.

## 4. Acceptance criteria

| ID   | Observable behaviour | Level | Test file and name |
| ---- | -------------------- | ----- | ------------------ |
| AC-1 | `SYSTEM_PROMPT` no longer forbids a Treatment without a linked Problem, and instructs that a Treatment with no matching open Problem uses a null problem reference. The system text contains no sentence requiring a Treatment to have a linked/previously identified Problem, and it still instructs the model to suggest the matching open-Problem label when one does match (D-063 suggestion behaviour retained). | unit | `lib/__tests__/requestBuilder.test.ts` › `system prompt permits a standalone Treatment with a null problem reference and still suggests a matching open-Problem label` |
| AC-2 | A Treatment extraction response with `linkedProblemRef: null` resolves to one pending `EventReview` whose `resolvedLinkedProblemId` is `null` (reaches review unlinked), with `extracted` preserved. | unit | `lib/__tests__/eventResolver.test.ts` › `standalone treatment response with a null ref reaches review unlinked` |
| AC-3 | A Treatment extraction response with a label present in the call's `labelMap` resolves `resolvedLinkedProblemId` to that committed ID; a response with a label absent from `labelMap` resolves it to `null`. | unit | `lib/__tests__/eventResolver.test.ts` › `treatment response resolves a known label to its committed id and leaves an unknown label unlinked` |
| AC-4 | `SYSTEM_PROMPT` still carries the unchanged rules: routine care is not extracted unless noteworthy; the `observation` rule precedes the `general`-only rule (D-117); notes are near-verbatim; `nurseryName`/`variety` only when explicitly stated. | unit | `lib/__tests__/requestBuilder.test.ts` › `system prompt retains routine care and the other extraction rules` |

**First-run results for AC-2 and AC-3.** Write and run both regression tests before changing source. When updating §9, record each test’s actual first result. If it passes, record “passed on first run” and explain which existing resolver behaviour it covers. This entry replaces the failing-test entry for that criterion. Do not change the resolver to force a failure. If either test fails, record the failure and investigate before proceeding. Resolver changes remain out of scope. Record the results again after the prompt change.

`manual` is allowed only for behaviour that cannot be automated. None here.

## 5. Invariant check (ARCHITECTURE §9)

| Invariant | Touched | How it is held | Test or check |
| --------- | ------- | -------------- | ------------- |
| 14. Nothing reaches `cropEvents`, `generalNotes`, or `CropType.lessons` until the user confirms that card. | no | Confirm/commit paths are untouched; this phase only changes extraction instructions and resolver test coverage. Nothing in this phase writes to those stores. | No write to those stores is added; existing review/commit tests unchanged. |
| 15. The model never sees database IDs. `matchedRosterName` is a name and `linkedProblemRef` is an ephemeral label; app code resolves both after parsing. | yes | The edited prompt continues to reference only crop names and ephemeral `P#` labels; no database ID is introduced into the prompt. Resolution still happens in app code via `labelMap`. | `requestBuilder.test.ts` › `no database IDs in request` (existing) stays green. |
| 16. User-written text in the extraction prompt (entry text, `nextSeasonNote`, crop names, problem excerpts) is wrapped in explicit data tags. | no | The data-tag wrapping code and the system instruction not to follow in-tag instructions are unchanged; only the extraction-rules block is edited. | `requestBuilder.test.ts` › `roster and problems in data tags; system contains boundary instruction` and `instruction-like entry text appears verbatim inside data tag` (existing) stay green. |
| 17. `ExtractedEventSchema` is the single source for extraction types. Derive the tool schema and the TypeScript type from it; never write a second one. | no | No schema or type change; `linkedProblemRef` is already nullable. | `extraction.test.ts` › `tool schema derived from ExtractedEventSchema` and `treatment replaces fix...` (existing) stay green. |

This phase adds no field derived from another field. It does not add or change any modal/sheet.

## 6. Dependencies and stop-and-ask triggers

- New packages: none.
- lib/db.ts schema or store changes: none.
- Service worker, manifest, or base path changes: none.
- AI provider behaviour or extraction spec changes: yes [STOP-ASK] — the extraction system prompt is changed to permit standalone Treatments. Pre-approved by build plan entry 8e-4f and D-120 ("Remove the required link ... then in extraction (D-093)"). `ExtractedEventSchema` and provider adapters are unchanged. The resolver is unchanged (see §2).
- Build plan edits: none.

## 7. Decisions needed before approval

None. D-120 settles the design (standalone Treatments permitted, D-063 suggestion retained). Exact prompt wording is left to the implementer. This phase defines no new type or interface for downstream phases and adds no pure function.

## 8. Open questions

None.

## 9. Progress

- 2026-12-21 19:58 PST — Before editing source, AC-1 failed on the mandatory link and missing guidance. AC-2 passed on first run because the resolver preserves the extraction and leaves a null reference unlinked. AC-3 passed on first run because the resolver maps known labels to committed IDs and leaves unknown labels unlinked. AC-4 passed.
- 2026-12-21 20:01 PST — Committed the prompt change in e6c8c6d. AC-1 and AC-4 passed. AC-2 again preserved the unlinked card and AC-3 again resolved only the known label. All 22 focused tests and 193 full-suite unit tests passed, along with lint, typecheck, static export and service worker build.

- 2026-12-21 20:01 PST — Recorded verification in this plan. Playwright passed 314 tests in development. Both production-only registration cases passed against the static export (4/4 service worker tests).
- 2026-12-22 — PR created from commit 0d9a38a. CI passed: test gate (6m24s, job 157347786735) and deploy gate (11s, job 157351031792), run 50968479652.
- 2026-12-22 — Reviewer A: APPROVED. Two non-blocking observations: (1) `serve` not in PATH in the production test server run — workaround recorded in §10, worth verifying CI has `serve`; (2) `expect.soft` assertions in AC-1 test are coupled to specific prompt wording patterns — a benign reword could fail the suggestion-clause match, by design per plan §2.
- 2026-12-22 — Reviewer B: APPROVED. No findings. Confirmed scope, invariants (I-15, I-16, I-17), decision documentation (D-120, D-093), no new dependencies, security (data-tag boundary intact), and working rules (single-line SYSTEM_PROMPT edit, no DB access).
- 2026-12-22 — Human signoff: APPROVED.

## 10. Surprises & discoveries

- 2026-12-21 — Resolved. The production test server initially exited 127 because serve was missing from PATH. Used the cached serve executable for that command without installing a dependency.

## 11. Decision log

- 2026-12-21: Implement the standalone-Treatment change in the extraction prompt only; make no change to `resolveExtractedEvents`. Reason: the resolver already maps a null or unknown `linkedProblemRef` to `null` and a known label to its committed ID (8d-4), so standalone Treatments need no resolver change; AC-2 and AC-3 are regression coverage. Alternatives: adding a resolver branch for Treatments (rejected — no behaviour differs by event type for link resolution per D-063). Within §1–8 scope.
- 2026-12-21: Make no edit to `docs/DECISIONS.md` or `ARCHITECTURE.md`. Reason: D-120 is already Current and records removing the link "in extraction (D-093)"; D-093's status line already reads "superseded by D-120 in 8e-4f"; `ARCHITECTURE.md` §5 never stated the Treatment-link extraction rule and already records the review-side change (D-120). Alternatives: adding a fresh D-entry (rejected — duplicates D-120). Within §1–8 scope.
- 2026-12-21: Replace the `Treatment retains the Problem rule` test rather than keep it. Reason: it asserts the mandatory-link rule that D-120 supersedes; its remaining assertions (D-117 ordering, routine care, near-verbatim, nursery fields) move into AC-4 so coverage is not lost. Alternatives: leaving it and adding a contradicting test (rejected — leaves a stale, failing assertion). Within §1–8 scope.

## 12. Outcomes & retrospective

### What was delivered

A single-bullet replacement in `SYSTEM_PROMPT` (`lib/ai/requestBuilder.ts`) removes the mandatory Treatment-Problem link rule and replaces it with guidance that permits a Treatment with `linkedProblemRef: null` when no open Problem matches, while still suggesting the matching open-Problem label when one does (D-063 retained). D-093 is superseded; D-120's extraction progression is complete on the extraction side. No schema, resolver, provider, or UI code changed. Four new unit-test assertions cover the new behaviour (AC-1, AC-4) and document the resolver's handling of standalone Treatment cards (AC-2, AC-3 regression coverage).

### What went well

- Scope was minimal and precisely bounded. The plan correctly pre-identified AC-2 and AC-3 as regression tests expected to pass on first run, so the TDD evidence showed exactly one source-driven failure (AC-1) before the fix — unambiguous for reviewers.
- Both automated reviewers found zero blocking items. Human approved immediately.
- CI test and deploy jobs passed. Local checks passed, including 193 unit tests, 314 development Playwright cases, the static export and the service worker build. After the server workaround described in §10, all four production service worker checks passed, including the two production-only cases.
- No documentation changes were needed: D-120 and D-093 were already aligned before the phase began.

### What was harder than expected

- Production test server exited 127 because `serve` was missing from PATH. Resolved with a cached-executable workaround in a single step, but recorded in §10 as a potential CI environment gap.
- Plan went through direct user correction at Step 3 rather than a full plan-reviewer cycle (Step 2 re-review waived; orchestration-breaks 2026-12-22T03:53:39Z). Minor variance; both automated reviewers confirmed the final plan in retrospect.

### Process changes

None. No entries in the orchestration-breaks log for this run are labeled `PROCESS IMPROVEMENT`.

### Workflow evidence

**Reviewer findings**
- Reviewer A, non-blocking (1): `serve` missing from PATH in production test run — noted as a CI environment gap worth verifying; local workaround used (§10). No code change required. **VERIFIED** (§10 entry; PR reviewer A comment)
- Reviewer A, non-blocking (2): AC-1's `expect.soft` assertions key on specific prompt wording patterns; a benign reword could fail the suggestion-clause match. Observation only; coupling is intentional per plan §2. No action taken. **VERIFIED** (PR reviewer A comment)
- Reviewer B: No findings. **VERIFIED** (PR reviewer B comment)

**Human calls**
- 2026-12-22T03:53:39Z: User approved the plan with direct inline corrections and waived the Step 2 re-review; changes were minor enough for direct approval. Both automated reviewers subsequently confirmed the plan in their verdicts. **VERIFIED** (orchestration-breaks)
- 2026-12-22T03:56:13Z: User accepted NEEDS-HUMAN on AC-2–AC-4 passing on first run and authorized proceeding to Step 4b. Plan §4 pre-documented this expected outcome; user approval confirmed it was not a coverage gap. **VERIFIED** (orchestration-breaks)
- Human FLOW-VERDICT: APPROVED. **VERIFIED** (PR human comment)

**Pre-merge manual testing**
None. §4 defines no manual ACs ("None here"); all four ACs are automated unit tests.

**Verification coverage**
None. All CI gates passed: test (pass, 6m24s, job 157347786735) and deploy (pass, 11s, job 157351031792), run 50968479652. **VERIFIED** (CI check results supplied in task)

**Improvements and follow-through**
None. No process changes proposed for this phase.
