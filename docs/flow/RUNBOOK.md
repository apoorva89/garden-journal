# Workflow Runbook

All commands run from the **Garden Journal repo root**. After completing each step, stop and ask
the user which step to run next before proceeding. Claude Code remains the interactive
orchestrator; only individual execution providers change.

> **Stop after every step.** The orchestrator must stop and await user confirmation before
> proceeding to any numbered step. No step runs automatically after the previous step completes.

## Setup

- Node 20 on PATH
- Authenticated `claude` CLI (run `claude --version` to verify)
- `codex` CLI on PATH if using `FLOW_PROVIDER=codex`
- `gh auth status` succeeds

Choose `export FLOW_PROVIDER=claude` (default) or `export FLOW_PROVIDER=codex` before any
agent step. Both providers use the same commands and `.result` consumers below.

A nonzero runner exit means stop: inspect the diagnostic path before proceeding.
The latest link retains an earlier successful run on failure; do not consume that stale
result as the output of the failed invocation. No workflow command merges a PR.

**Orchestration breaks log.** When any of the following occur, append an entry to
`.flow/orchestration-breaks.md` immediately before continuing:
- An agent emits an unrecognized marker (any value not listed in this document's check commands)
- A step exits non-zero and you decide to proceed anyway
- A session is interrupted (timeout, limit hit) and you resume or restart it
- You make a judgment call not covered by the instructions in this document

Use this command, filling in the step number and a one-line description:

```bash
echo "- $(date -u +%Y-%m-%dT%H:%M:%SZ) [step N] <what happened and what you decided>" >> .flow/orchestration-breaks.md
```

---



## Step 0 — (re)generate combined prompts

Run at the start of every run (combined prompts are always generated fresh from the repo-local
source):

```bash
mkdir -p .flow/combined
for f in tools/flow/prompts/*.md; do
  role=$(basename "$f" .md)
  cat docs/flow/context.md "$f" > .flow/combined/${role}-combined.md
done
printf '\n---\n## Run %s\n' "$(date -u +%Y-%m-%dT%H:%M:%SZ)" >> .flow/orchestration-breaks.md
```

---



## Step 0.5 — set phase and slug

Ask the user for the phase, slug, and one-line description separately:

- "What is the phase? (e.g. `8d-2`)"
- "What is the slug? (e.g. `extraction-request-builder`)"
- "What is the one-line description for the task prompt? (e.g. `build the extraction request builder`)"

Once you have all three, replace every occurrence of `<phase>` with the phase value, every
occurrence of `<slug>` with the slug value, and every occurrence of `<one-line description>`
with the description value in the commands below before running any further step.

Also set `<plan-slug>` to the same value as `<slug>`. `<plan-slug>` is used only in plan file
paths (`docs/exec-plans/active/<phase>-<plan-slug>.md`) and never changes — even in multi-unit
runs. `<slug>` is used for branch names, task descriptions, and the runs log.

**Multiple PR units.** If §4 of the approved plan defines PR units (sub-headings of the form
`### Unit N — <label>`), run Steps 0.6 through 9 once per unit in dependency order. For each
unit run, ask: "What is the unit number and label? (e.g. `1 — data layer`)" Append `-unit-<n>`
to `<slug>` only (e.g. `extraction-request-builder-unit-1`). Do not change `<plan-slug>` — it
stays as the original slug throughout all unit runs. Pass the unit label in the task prompts for
Steps 4a, 4b, and 4c. After each unit merges, return here with the next unit's number and label
before running Step 0.6 again.

For intermediate units (not the last), Step 9's `git mv`, `git add` for the plan file, and the
`sed` build-plan updates must be skipped — the plan stays in `active/` and the build plan is not
marked Done until the last unit completes.

---



## Step 0.6 — create feature branch

```bash
git fetch origin main
git checkout main
git checkout -b feat/<phase>-<slug>
```

---



## Step 1 — plan-writer (initial draft)

```bash
node scripts/flow/run.mjs --provider "${FLOW_PROVIDER:-claude}" \
  --role plan-writer --plan "docs/exec-plans/active/<phase>-<plan-slug>.md" \
  --task "Task: Write the plan for phase <phase> — <one-line description>."
```

Check the outcome:

```bash
jq -r '.result' .flow/plan-writer-run-latest.json | grep "^PLAN-WRITER:"
```

If `PLAN-WRITER: DONE`, ask the user: "The plan draft is ready — please review
`docs/exec-plans/active/<phase>-<plan-slug>.md`. Confirm when you are ready to proceed to Step 2
(plan-reviewer)." Wait for the user's confirmation before continuing. If `PLAN-WRITER:
NEEDS-HUMAN`, stop and address the stated blocker before continuing. If neither value appears,
log an orchestration break and stop.

---



## Step 2 — plan-reviewer

```bash
node scripts/flow/run.mjs --provider "${FLOW_PROVIDER:-claude}" \
  --role plan-reviewer --plan "docs/exec-plans/active/<phase>-<plan-slug>.md" \
  --task "Task: Review the plan at docs/exec-plans/active/<phase>-<plan-slug>.md."
```

Check the outcome:

```bash
jq -r '.result' .flow/plan-reviewer-run-latest.json | tr -d '`' | grep "^PLAN-REVIEW:"
```

If output is `PLAN-REVIEW: CLEAN`, proceed to Step 3.5. If `PLAN-REVIEW: ISSUES`, run Step 3.
If the output matches neither value, log an orchestration break and stop — do not proceed.

If the human provides comments alongside the plan review output, record them separately in `.flow/<phase>-human-plan-review.md` and pass them to the plan-writer alongside the reviewer output in Step 3.

---



## Step 3 — plan-writer (address-review loop)

Run only if step 2 ended with `PLAN-REVIEW: ISSUES`.

**Passing the reviewer output:** pass the reviewer output exactly as returned by
`jq -r '.result' …`. Do not add, remove, or reframe it. Use the runbook command
verbatim — do not substitute a custom wrapper.

```bash
node scripts/flow/run.mjs --provider "${FLOW_PROVIDER:-claude}" \
  --role plan-writer --plan "docs/exec-plans/active/<phase>-<plan-slug>.md" \
  --artifact-name plan-writer-revise \
  --task "The plan is at docs/exec-plans/active/<phase>-<plan-slug>.md.
Address the following review comments:

$(jq -r '.result' .flow/plan-reviewer-run-latest.json)
$([ -f .flow/<phase>-human-plan-review.md ] && printf '\nHuman comments on the plan review:\n' && cat .flow/<phase>-human-plan-review.md)"
```

Check the outcome:

```bash
jq -r '.result' .flow/plan-writer-revise-run-latest.json | grep "^PLAN-WRITER:"
```

If `PLAN-WRITER: DONE`, return to Step 2. If `PLAN-WRITER: NEEDS-HUMAN`, stop and address the
stated blocker before returning to Step 2. If neither value appears, log an orchestration break
and stop.

Return to Step 2. Repeat Steps 2–3 until Step 2 ends with `PLAN-REVIEW: CLEAN`.

---



## Step 3.5 — question-resolver (conditional — skip if §8 is empty)

The question-resolver is responsible for creating GitHub issues for §8 questions and tagging each
entry with `(Issue: <url>)`. The plan-writer may pre-tag questions with `(Issue: TBD)`; the
question-resolver handles both formats. Check whether §8 has any open questions first.

**First check** — look for unresolved questions tagged `(Issue:`:

```bash
awk '/^## 8\. /,/^## 9\./' docs/exec-plans/active/<phase>-<plan-slug>.md | grep "(Issue:"
```

If the first check has output, proceed to Pass 1 below.

**Second check** — if the first check has no output, look for any remaining non-empty §8 content:

```bash
awk '/^## 8\. /,/^## 9\./' docs/exec-plans/active/<phase>-<plan-slug>.md \
  | grep -v "^$" | grep -v "^## [89]\."
```

If the second check has output (e.g., questions self-resolved and marked "Not expected to become
an Issue"), surface it to the human: show the content and ask "§8 has content not tagged
`(Issue:` — is it fully resolved, or are these open questions that need GitHub issues?" If the
human confirms the content is fully resolved, skip to Step 4. If the human says these are open
questions, proceed to Pass 1 below — the question-resolver treats entries with no `(Issue:`
suffix as `(Issue: TBD)` and will create their issues. Only skip to Step 4 if both checks
produce no output or the human confirms all content is resolved.

### Pass 1 — create issues and post proposals

```bash
node scripts/flow/run.mjs --provider "${FLOW_PROVIDER:-claude}" \
  --role question-resolver --plan "docs/exec-plans/active/<phase>-<plan-slug>.md" \
  --artifact-name question-resolver-pass1 \
  --task "Task: Resolve all open questions in §8 of docs/exec-plans/active/<phase>-<plan-slug>.md."
```

Check the outcome:

```bash
jq -r '.result' .flow/question-resolver-pass1-run-latest.json | grep "^QUESTIONS-RESOLVED:"
```

If `QUESTIONS-RESOLVED: NEEDS-HUMAN`, the agent has posted its proposals and is waiting for
human input — proceed to the Human Gate below. If `QUESTIONS-RESOLVED: DONE`, §8 was already
empty — skip to Step 4. If neither value appears, log an orchestration break and stop.

### Human gate

Before reviewing the issues, verify: a GitHub issue is created for each §8 question and its URL
is recorded in §8; a proposal comment is posted on each issue; §11 is not yet modified.

Review each GitHub issue comment and approve, modify, or reject the proposal directly in the
issue thread.

### Pass 2 — write ratified decisions

```bash
node scripts/flow/run.mjs --provider "${FLOW_PROVIDER:-claude}" \
  --role question-resolver --plan "docs/exec-plans/active/<phase>-<plan-slug>.md" \
  --artifact-name question-resolver-pass2 \
  --task "Task: Resolve all open questions in §8 of docs/exec-plans/active/<phase>-<plan-slug>.md."
```

Check the outcome:

```bash
jq -r '.result' .flow/question-resolver-pass2-run-latest.json | grep "^QUESTIONS-RESOLVED:"
```

If `QUESTIONS-RESOLVED: DONE`, the question-resolver has written every ratified decision to §11,
removed the questions from §8, and closed their issues — proceed. If `QUESTIONS-RESOLVED: NEEDS-HUMAN`,
repeat Pass 2 after the human has responded on the remaining issues. If neither value appears,
log an orchestration break and stop.

If the question-resolver's output notes that §7 items are now answered by decisions in §11,
run plan-writer once more to clear §7:

```bash
node scripts/flow/run.mjs --provider "${FLOW_PROVIDER:-claude}" \
  --role plan-writer --plan "docs/exec-plans/active/<phase>-<plan-slug>.md" \
  --artifact-name plan-writer-clear-s7 \
  --task "Task: Clear §7 items now answered by decisions in §11 for docs/exec-plans/active/<phase>-<plan-slug>.md."
```

---



## Step 4a — test-writer

```bash
node scripts/flow/run.mjs --provider "${FLOW_PROVIDER:-claude}" \
  --role test-writer --plan "docs/exec-plans/active/<phase>-<plan-slug>.md" \
  --task "Task: Write the failing tests for <phase>-<slug>."
```

If the plan defines PR units, scope the task to the current unit:

```bash
  --task "Task: Write the failing tests for Unit <UNIT_LABEL> in <phase>-<slug>."
```

Check the outcome:

```bash
jq -r '.result' .flow/test-writer-run-latest.json | grep "^TEST-WRITER:"
```

If `TEST-WRITER: DONE`, proceed to Step 4b. If `TEST-WRITER: NEEDS-HUMAN`, stop and address the
stated blocker before returning to Step 4a. If neither value appears, log an orchestration break
and stop.

---



## Step 4b — test-reviewer and human gate

```bash
(
node scripts/flow/run.mjs --provider "${FLOW_PROVIDER:-claude}" \
  --role test-reviewer --plan "docs/exec-plans/active/<phase>-<plan-slug>.md" \
  --task "Plan: docs/exec-plans/active/<phase>-<plan-slug>.md
Tests diff:
$(git diff main...HEAD)"
)
```

Show the reviewer output to the user:

```bash
jq -r '.result' .flow/test-reviewer-run-latest.json
```

Check the marker:

```bash
jq -r '.result' .flow/test-reviewer-run-latest.json | grep "^TEST-REVIEW:"
```

Present the output to the user and ask: "Do you approve the tests, or should the test-writer
revise them?"

- If **approve**: proceed to Step 4c regardless of the marker value.
- If **revise**: re-run the test-writer with the reviewer findings:

```bash
node scripts/flow/run.mjs --provider "${FLOW_PROVIDER:-claude}" \
  --role test-writer --plan "docs/exec-plans/active/<phase>-<plan-slug>.md" \
  --artifact-name test-writer-revise \
  --task "Task: Revise the tests based on the following review:

$(jq -r '.result' .flow/test-reviewer-run-latest.json)"
```

Then return to Step 4b. Repeat until the user approves the tests.

Once the user approves the tests, capture the test SHA:

```bash
export TEST_SHA=$(git rev-parse HEAD)
```

---



## Step 4c — implementer

```bash
node scripts/flow/run.mjs --provider "${FLOW_PROVIDER:-claude}" \
  --role implementer --plan "docs/exec-plans/active/<phase>-<plan-slug>.md" \
  --task "Task: Implement the approved plan at docs/exec-plans/active/<phase>-<plan-slug>.md."
```

If the plan defines PR units, scope the task to the current unit:

```bash
  --task "Task: Implement Unit <UNIT_LABEL> of the approved plan at docs/exec-plans/active/<phase>-<plan-slug>.md."
```

---



## Step 4.5 — Open PR

Check the implementer outcome before opening a PR:

```bash
jq -r '.result' .flow/implementer-run-latest.json | grep "^IMPLEMENTER:"
```

If `IMPLEMENTER: STOPPED`, do not proceed — stop and ask the human to review the blocker
described in the report. If `IMPLEMENTER: DONE`, proceed. If neither value appears, log an
orchestration break and stop.

```bash
jq -r '.result' .flow/implementer-run-latest.json | grep -v "^IMPLEMENTER: DONE" > .flow/pr-body.md
git diff main...HEAD --name-only | grep "docs/exec-plans/active/<phase>-<plan-slug>.md" \
  || { echo "ERROR: exec plan not committed — commit it before opening the PR"; exit 1; }
git push -u origin $(git branch --show-current)
export PR_URL=$(gh pr create --title "<phase>: <slug>" --body-file .flow/pr-body.md)
export HEAD_SHA=$(git rev-parse HEAD)
echo "PR_URL=$PR_URL HEAD_SHA=$HEAD_SHA"
```

Verify: the PR description matches the implementer's output (minus the marker line); the diff is
visible on GitHub.

CI starts automatically on push and runs concurrently with Steps 5 and 6. If CI fails before
the reviewers finish, address the failure before proceeding to Step 7.

```bash
git fetch origin main
```

---



## Step 4.6 — device-test-writer

> Steps 5 and 6 may be launched concurrently with Step 4.6 — the device test writer's output
> does not affect the code reviewers.

```bash
node scripts/flow/run.mjs --provider "${FLOW_PROVIDER:-claude}" \
  --role device-test-writer --plan "docs/exec-plans/active/<phase>-<plan-slug>.md" \
  --task "Task: Write the device test plan for <phase>-<slug>.
PR URL: $PR_URL
Base branch: main
Head SHA: $HEAD_SHA
Diff:
$(git diff main...$HEAD_SHA)"
```

Check the outcome:

```bash
jq -r '.result' .flow/device-test-writer-run-latest.json | grep "^DEVICE-TEST-WRITER:"
```

If `DEVICE-TEST-WRITER: DONE`, note the issue URL posted as a PR comment and proceed to Steps 5
and 6. If the marker does not appear, log an orchestration break and stop.

---



## Step 5 — pr-reviewer-a

Steps 5 and 6 must be launched concurrently — start both in the same step, do not wait for one to complete before starting the other. Each invocation fetches
the current PR description from GitHub before starting the reviewer and stops if
that fetch fails. Re-reviews include the fix report as separate context.

### Initial run (after step 4.5)

```bash
(
  PR_BODY=$(gh pr view "$PR_URL" --json body --jq .body) || exit $?
node scripts/flow/run.mjs --provider "${FLOW_PROVIDER:-claude}" \
  --role pr-reviewer-a --plan "docs/exec-plans/active/<phase>-<plan-slug>.md" \
  --task "Plan: docs/exec-plans/active/<phase>-<plan-slug>.md
PR URL: $PR_URL
Base branch: origin/main
Head SHA: $HEAD_SHA
The following diff contains approved tests — reviewed and approved by a human. Do not raise findings for code in this section.
$(git diff origin/main...$TEST_SHA)

Implementation diff (review this section):
$(git diff $TEST_SHA...$HEAD_SHA)
PR body:
$PR_BODY"
)
```



### Re-run (after step 7 fix)

```bash
(
  PR_BODY=$(gh pr view "$PR_URL" --json body --jq .body) || exit $?
node scripts/flow/run.mjs --provider "${FLOW_PROVIDER:-claude}" \
  --role pr-reviewer-a --plan "docs/exec-plans/active/<phase>-<plan-slug>.md" \
  --task "Plan: docs/exec-plans/active/<phase>-<plan-slug>.md
PR URL: $PR_URL
Base branch: origin/main
Head SHA: $HEAD_SHA
The following diff contains approved tests — reviewed and approved by a human. Do not raise findings for code in this section.
$(git diff origin/main...$TEST_SHA)

Implementation diff (review this section):
$(git diff $TEST_SHA...$HEAD_SHA)
PR body:
$PR_BODY

Fix report:
$(cat .flow/fix-report.txt)"
)
```

Post the output as a PR comment:

```bash
jq -r '.result' .flow/pr-reviewer-a-run-latest.json > .flow/pr-reviewer-a-output.txt
gh pr comment $PR_URL --body-file .flow/pr-reviewer-a-output.txt
```

---



## Step 6 — pr-reviewer-b

Steps 5 and 6 must be launched concurrently — start both in the same step, do not wait for one to complete before starting the other. Each invocation fetches
the current PR description from GitHub before starting the reviewer and stops if
that fetch fails. Re-reviews include the fix report as separate context.

### Initial run (after step 4.5)

```bash
(
  PR_BODY=$(gh pr view "$PR_URL" --json body --jq .body) || exit $?
node scripts/flow/run.mjs --provider "${FLOW_PROVIDER:-claude}" \
  --role pr-reviewer-b --plan "docs/exec-plans/active/<phase>-<plan-slug>.md" \
  --task "Plan: docs/exec-plans/active/<phase>-<plan-slug>.md
PR URL: $PR_URL
Base branch: origin/main
Head SHA: $HEAD_SHA
The following diff contains approved tests — reviewed and approved by a human. Do not raise findings for code in this section.
$(git diff origin/main...$TEST_SHA)

Implementation diff (review this section):
$(git diff $TEST_SHA...$HEAD_SHA)
PR body:
$PR_BODY"
)
```



### Re-run (after step 7 fix)

```bash
(
  PR_BODY=$(gh pr view "$PR_URL" --json body --jq .body) || exit $?
node scripts/flow/run.mjs --provider "${FLOW_PROVIDER:-claude}" \
  --role pr-reviewer-b --plan "docs/exec-plans/active/<phase>-<plan-slug>.md" \
  --task "Plan: docs/exec-plans/active/<phase>-<plan-slug>.md
PR URL: $PR_URL
Base branch: origin/main
Head SHA: $HEAD_SHA
The following diff contains approved tests — reviewed and approved by a human. Do not raise findings for code in this section.
$(git diff origin/main...$TEST_SHA)

Implementation diff (review this section):
$(git diff $TEST_SHA...$HEAD_SHA)
PR body:
$PR_BODY

Fix report:
$(cat .flow/fix-report.txt)"
)
```

Post the output as a PR comment:

```bash
jq -r '.result' .flow/pr-reviewer-b-run-latest.json > .flow/pr-reviewer-b-output.txt
gh pr comment $PR_URL --body-file .flow/pr-reviewer-b-output.txt
```

---



## Step 6.5 — Human review gate

Before running the fix-agent, surface both reviewer outputs so the human can weigh in. This is
the right moment to add scope clarifications, flag manual-check changes, or adjust what the
fix-agent should focus on.

Show the reviewer outputs:

```bash
cat .flow/pr-reviewer-a-output.txt .flow/pr-reviewer-b-output.txt
```

Ask the user: "Do you want to add any comments before the fix-agent runs?" If yes, post them:

```bash
gh pr comment $PR_URL --body "<user's comments>"
```

Then check whether any reviewer output or the user's comments mention scope changes or updates
to manual-check items. If so, fetch the PR body and update it before proceeding:

```bash
gh pr view $PR_URL --json body --jq .body > .flow/pr-body-current.md
# edit .flow/pr-body-current.md to reflect the current scope and manual-check state, then:
gh pr edit $PR_URL --body-file .flow/pr-body-current.md
```

If neither the reviewer outputs nor the user's comments mention scope or manual-check changes,
skip the PR body update.

Finally, ask: "Should the fix-agent proceed, or do you need to clarify anything further on the
PR first?" Proceed to Step 7 only when the user confirms.

---



## Step 7 — fix-agent

Run if step 5 or 6 posted blocking comments. After blocking items are addressed, a human gate
below lets you decide whether non-blocking items should also be fixed before re-review.

**Before running the fix-agent:** if any reviewer comment or human instruction includes an
approved change to plan §1–8, commit that change to the plan file now. The fix-agent cannot
edit §1–8 and will be blocked if a fix depends on a §3 scope update that hasn't been committed.
Also, if the human has provided findings outside the PR (e.g. device test results, direct
messages), post them as a PR comment before proceeding, so the fix-agent’s input and the PR
record are in sync.

Fetch the full PR comment thread first:

```bash
gh pr view $PR_URL --comments > .flow/pr-comments.txt
```

Then run the fix-agent:

```bash
node scripts/flow/run.mjs --provider "${FLOW_PROVIDER:-claude}" \
  --role fix-agent --plan "docs/exec-plans/active/<phase>-<plan-slug>.md" \
  --task "Plan: docs/exec-plans/active/<phase>-<plan-slug>.md
PR URL: $PR_URL
PR comments (all, in chronological order):
$(cat .flow/pr-comments.txt)"
```

Push the new commits and post the fix report as a PR comment:

```bash
git push
jq -r '.result' .flow/fix-agent-run-latest.json > .flow/fix-report.txt
gh pr comment $PR_URL --body-file .flow/fix-report.txt
```

Check the fix-agent marker:

```bash
jq -r '.result' .flow/fix-agent-run-latest.json | grep "^FIX-RESULT:"
```

If neither `FIX-RESULT: DONE` nor `FIX-RESULT: NEEDS-HUMAN` appears, log an orchestration break
and stop — do not re-run reviewers.

If the marker is `FIX-RESULT: DONE`:

Ask the user to review `.flow/pr-comments.txt` for any remaining non-blocking items and confirm:
"Should the fix-agent address these before re-review, or proceed as-is?"

- If **yes**: re-run Step 7 with a scoped task — insert the line
`"Task: Address only non-blocking comments from the review. Blocking items are already resolved — do not re-address them."` before the `Plan:` line
in the fix-agent command — then continue.
- If **no**: proceed.

Then capture the new HEAD SHA before re-running steps 5 and 6:

```bash
export HEAD_SHA=$(git rev-parse HEAD)
```

Repeat until both reviewers emit `FLOW-VERDICT ... verdict=APPROVED`. Confirm with:

```bash
jq -r '.result' .flow/pr-reviewer-a-run-latest.json | grep "^FLOW-VERDICT"
jq -r '.result' .flow/pr-reviewer-b-run-latest.json | grep "^FLOW-VERDICT"
```

Each line must contain `verdict=APPROVED` or `verdict=BLOCKING`. If a line is missing or contains
neither value, log an orchestration break and stop — do not proceed to Step 7.5.

If the marker is `FIX-RESULT: NEEDS-HUMAN`, review the unresolved items in the fix report and
post your guidance as a PR comment:

```bash
gh pr comment $PR_URL --body "<your guidance on the unresolved items>"
```

Then re-run step 7 — the fix-agent will pick up your comment and retry the unresolved items.

---



## Step 7.5 — Human signoff

> **Do not solicit a merge.** Output the PR URL and the fix report and stop. Merging is the
> human's decision.

Ask the user: "What is your verdict on the PR — APPROVED or BLOCKING?"

**If APPROVED:** post the verdict comment:

```bash
HEAD=$(git rev-parse HEAD)
gh pr comment $PR_URL --body "FLOW-VERDICT reviewer=human sha=${HEAD} verdict=APPROVED"
```

Verify: all three `FLOW-VERDICT` comments (reviewer=a, reviewer=b, reviewer=human) are present
on the PR and reference the same SHA:

```bash
gh pr view $PR_URL --comments | grep "FLOW-VERDICT"
```

If any SHA values differ, re-run the reviewer step whose SHA is stale (Step 5 or 6) with the
current `$HEAD_SHA` before asking for the human verdict again.

**If BLOCKING:** ask the user for their comments, then post them as a blocking finding:

```bash
HEAD=$(git rev-parse HEAD)
gh pr comment $PR_URL --body "FLOW-VERDICT reviewer=human sha=${HEAD} verdict=BLOCKING

<user's comments>"
```

Return to Step 7 so the fix-agent can address the blocking findings. After the fix-agent
completes, re-run Steps 5 and 6 before requesting another human verdict.

**Do not prompt the human to merge the PR.** Merging is the human's decision.

### Advance gate — required before Step 8

Before emitting a "proceed to Step 8" instruction, check all three items:

- [ ] `FLOW-VERDICT reviewer=a … verdict=APPROVED` is recorded on the PR
- [ ] `FLOW-VERDICT reviewer=b … verdict=APPROVED` is recorded on the PR
- [ ] `FLOW-VERDICT reviewer=human … verdict=APPROVED` is recorded on the PR

Verify with:

```bash
gh pr view $PR_URL --comments | grep "FLOW-VERDICT"
```

All three lines must be present and show `verdict=APPROVED`. If any are missing or show a different verdict, complete the remaining approval steps before advancing. Only once all three are confirmed may you report completion and proceed to Step 8.

---



## Step 8 — retro-writer

Fetch the full PR comment thread and CI check results first:

```bash
gh pr view $PR_URL --comments > .flow/pr-comments.txt
gh pr checks $PR_URL > .flow/ci-results.txt 2>/dev/null || echo "(not available)" > .flow/ci-results.txt
```

Then run the retro-writer:

```bash
node scripts/flow/run.mjs --provider "${FLOW_PROVIDER:-claude}" \
  --role retro-writer --plan "docs/exec-plans/active/<phase>-<plan-slug>.md" \
  --task "Plan: docs/exec-plans/active/<phase>-<plan-slug>.md
Base branch: main
Head SHA: $HEAD_SHA
PR comment history:
$(cat .flow/pr-comments.txt)

Orchestration breaks:
$(cat .flow/orchestration-breaks.md 2>/dev/null || echo 'None recorded.')

CI check results:
$(cat .flow/ci-results.txt)"
```

Check the outcome:

```bash
jq -r '.result' .flow/retro-writer-run-latest.json | grep "^RETRO-WRITER:"
```

If `RETRO-WRITER: STOPPED`, address the stated blocker and re-run Step 8 before continuing. If
`RETRO-WRITER: DONE`, proceed. If neither value appears, log an orchestration break and stop.

Portfolio tracking runs as part of the retro-writer (Step 8). No separate portfolio-tracker step is needed.

---



## Step 8.5 — retro-reviewer (manual step)

Tell the user to run the following command in their terminal:

```bash
claude --append-system-prompt "$(cat .flow/combined/retro-reviewer-combined.md)" \
  --allowedTools "Read,Edit,Write,Bash(git diff *),Bash(git log *),Bash(git show *),Bash(git status *)"
```

And start the session with:

```
Plan: docs/exec-plans/active/<phase>-<plan-slug>.md
```

Work through the process change recommendations in §12, confirming each edit before it is
applied. When all recommendations are addressed, exit the session and let the orchestrator know.

---



## Step 8.6 — Commit process changes (human gate)

Review what changed during the retro-reviewer session:

```bash
git status
git diff
```

Ask the user: "These files changed during the retro-reviewer session. Which should be staged
and committed?" Pay particular attention to files outside docs/exec-plans/ — the
retro-reviewer may have changed ARCHITECTURE.md, docs/DECISIONS.md, or .flow/ files.
Stage only the confirmed files, then commit:

```bash
git add <confirmed files>
git commit -m "docs(retro): apply process changes from retrospective"
```

---



## Step 9 — commit, log run, and push

**Multi-unit phases:** if this is an intermediate unit (not the last), skip the `git mv`, the
`git add` for the plan file, and the `sed` build-plan updates below. Append the runs-log entry,
commit, and push only. The plan stays in `active/` and the build plan is not marked Done until
the last unit completes.

Move the plan to the completed plans directory, append a run log entry, commit, and push:

```bash
git mv docs/exec-plans/active/<phase>-<plan-slug>.md docs/exec-plans/completed/<phase>-<plan-slug>.md
printf '| %s | %s |\n' \
  "$(date -u +%Y-%m-%d)" "<phase>-<slug>" >> docs/flow/runs-log.md
sed -i '' "/| <phase> |/s/| [0-9]* |/| — |/" docs/BUILD_PLAN.md
sed -i '' "/| <phase> |/s/| Next |/| Done |/" docs/BUILD_PLAN.md
sed -i '' "s/\*\*Status:\*\* Next/\*\*Status:\*\* Done/" docs/BUILD_PLAN.md
git add docs/exec-plans/completed/<phase>-<plan-slug>.md docs/flow/runs-log.md docs/BUILD_PLAN.md
git commit -m "docs(plan): retrospective"
git push
```

---



## Step 9.5 — clean up run artifacts

Remove temporary working files that accumulated in `.flow/` during this session:

```bash
rm -f .flow/pr-body.md .flow/pr-body-current.md \
       .flow/pr-comments.txt .flow/fix-report.txt \
       .flow/pr-reviewer-a-output.txt .flow/pr-reviewer-b-output.txt
```

Timestamped run artifacts (`.flow/*-run-*.json`, `.flow/logs/`) are **kept** for retrospectives.
They are excluded from Git by `.gitignore`. The `*-run-latest.json` symlinks remain and continue
to point to the most recent successful run for each role.
