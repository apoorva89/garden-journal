# Exec plan:

Build plan: docs/BUILD_PLAN.md, phase 
Approved: ,    (blank until approved)

Rules for this file:

- Sections 1 to 8 are the approved contract. Do not change them without an approved plan change (section 11).
- Sections 9 to 11 are living. Update them as work proceeds.
- Write "None" for any section with nothing to record. Do not invent entries.
- Checklists appear only in section 9.

## 1. Purpose

Two to four sentences: what this phase delivers and why now. Name the ARCHITECTURE.md sections it touches.

## 2. Scope

### In scope

- ...

### Out of scope

- ... (Name items someone could reasonably assume are included, and say why they are excluded. Link the GitHub Issue if one exists.)



## 3. Files

Expected files, grouped by layer (lib/db.ts, lib/, components/, app/, tests/, e2e/). Mark any file in a stop-and-ask area with [STOP-ASK].

List every file that may be touched, including incidental changes: `package.json` (for new scripts), config files (e.g. `playwright.*.config.ts`), and test-helper files. These often go unlisted because the changes feel mechanical, but an unlisted file touched in the PR is a scope violation caught in review.

Note: a new `lib/` module always requires (a) a row in `ARCHITECTURE.md §2` and (b) if it belongs to a named pipeline section in `ARCHITECTURE.md`, a mention there. List those doc updates here.

## 4. Acceptance criteria

Each criterion is a test case. Write the test first and confirm it fails for the right reason. The criterion is covered only by a test that asserts the observable outcome the criterion describes, for example the stored record after an edit. A test that only checks that code runs, that a component renders, or that a function was called does not count.


| ID   | Observable behaviour | Level               | Test file and name |
| ---- | -------------------- | ------------------- | ------------------ |
| AC-1 | ...                  | unit / e2e / manual | ...                |


`manual` is allowed only for behaviour that cannot be automated. Manual items are checked on device and listed as pending in the PR.

## 5. Invariant check (ARCHITECTURE §9)


| Invariant | Touched  | How it is held | Test or check |
| --------- | -------- | -------------- | ------------- |
| <from §9> | yes / no | ...            | ...           |


Adds a field derived from another field: yes / no. If yes: the denormalized-fields table in ARCHITECTURE.md §3 is updated, and two tests are added and listed in section 4. One shows that a change to the source field updates every dependent field. The other shows that a failed second write rolls back the first. This is also a lib/db.ts change, so record it in section 6.
- Check every new or changed dialog, sheet and custom backdrop uses the shared `<Modal>`, including dynamically styled overlays that lint may miss. Verify background scroll stays locked and inner actions remain reachable. SchemaGuard replaces the page and is exempt.

If the phase requires changing an invariant in ARCHITECTURE §9, stop and ask before implementing.

## 6. Dependencies and stop-and-ask triggers

- New packages: none / list [STOP-ASK]
- lib/db.ts schema or store changes: none / describe [STOP-ASK]. If it adds or removes a store or index, or changes what any stored field can hold (type, nullability, allowed values, shape) then exec plan names the affected stores and fields, and add a manual AC to §4 requiring a DB wipe on test devices before testing — there is no migration path (D-034, D-081). 
- Service worker, manifest, or base path changes: none / describe [STOP-ASK]
- AI provider behaviour or extraction spec changes: none / describe [STOP-ASK]
- Build plan edits: none / describe [STOP-ASK]



## 7. Decisions needed before approval

Decisions the approver must make before implementation. Each has options and a recommendation. Once the plan is approved, these move into the Decision Log as resolved.

Also ask: does this phase define types or interfaces that downstream phases will consume? If so, plan a permanent D-entry in `docs/DECISIONS.md` now — a §11 entry alone is not sufficient for cross-phase interface decisions. For any new pure function, verify that its input type contains everything the function needs directly — not references the function would have to resolve. If the caller must transform or enrich data before calling, state that responsibility in §2.

- D-1: question. Options: (a) ... (b) ... Recommendation: ...



## 8. Open questions

Questions that do not block approval. Any that survive the phase become GitHub Issues.

- Q-1: ... (Issue #)



## 9. Progress

**§9 must remain empty until implementation begins. Plan-writers and plan-reviewers must not add, pre-fill, or edit any entry. Only the implementer may add entries, starting at step 3.**

Checklist, mandatory. Timestamped in UTC. Record the failing-test step as well as the passing step, so the order of work is visible.

- [ ] YYYY-MM-DD HH:MMZ: AC-1 test written, failing (reason: ...)
- [ ] YYYY-MM-DD HH:MMZ: AC-1 passing



## 10. Surprises & discoveries

Anything found during implementation that the plan did not anticipate. This includes failed attempts. After a test or error has failed twice, record each attempt with the change tried, the exact error text, and the agent's assessment of cause. After the third failure, stop and report here.

- YYYY-MM-DD HH:MMZ: ...



## 11. Decision log

Decisions made during implementation, with date, decision, reason, and alternatives considered. Plan changes go here too. Mark each one "requires approval" when it departs from sections 1 to 8, and record who approved it. Durable decisions are copied into docs/DECISIONS.md at merge.

- YYYY-MM-DD: Decision. Reason. Alternatives. [requires approval: approved by , ]



## 12. Outcomes & retrospective

Filled in at completion by the retro-writer: what was delivered, what differed from the plan and why, any follow-up Issues created, and a workflow evidence subsection (reviewer findings, human decisions, pre-merge manual testing, verification coverage, workflow friction, improvements and follow-through, and feature outcomes). The plan moves to docs/exec-plans/completed/ after merge.