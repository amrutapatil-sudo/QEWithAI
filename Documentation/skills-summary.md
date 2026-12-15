# Skills: Detailed Usage Guide

How the twelve skills in `.claude/skills/` work, how a human starts each one, which subagent it delegates to, what it produces, and where the repo refers to it.

---

## 1. What a skill is here

A skill is a slash-command workflow stored as `.claude/skills/<name>/SKILL.md`. A human types `/<name>` and Claude follows the steps in the file. A skill is the **"how do I start this step"** layer. It does not do the work itself. It validates prerequisites, delegates to a **subagent** (`.claude/agents/<agent>.md`), shows the result to the human, and commits the artifact.

Every `SKILL.md` has YAML front matter:

| Field | Used by all 12 skills? | Meaning |
|-------|:---:|---------|
| `name` | yes | The slash command (`/name`) |
| `description` | yes | One-line purpose, shown in the command list |
| `disable-model-invocation: true` | yes | Only a human can start the skill. Claude cannot trigger it on its own. This keeps approval gates under human control. |
| `argument-hint` | 6 of 12 | Hint shown while typing, passed to the skill as `$ARGUMENTS` |

Skills and the rest of the setup divide up the work like this:

| Layer | Location | Role |
|-------|----------|------|
| Skill | `.claude/skills/<name>/SKILL.md` | Entry point and procedure for the human |
| Subagent | `.claude/agents/<agent>.md` | Does the work for one step with limited tools |
| Agent instructions | `instructions/<agent>-agent-instructions.md` | The agent must read these first |
| Hooks | `.claude/hooks/*.ps1` | Enforce secrets, order, tracing and budgets automatically |

---

## 2. Skill map

| Skill | Step | Subagent | Output | `argument-hint` |
|-------|:---:|----------|--------|-----------------|
| `/create-stories` | 0 (optional) | `jira-story-writer` | `docs/jira-stories.md` plus Jira issues in `QWAC` | source path |
| `/requirements` | 1 | `requirements-analyst` | `docs/requirements.md` | path to user story |
| `/architecture` | 2 | `architect` | `docs/architecture.md` | none |
| `/design-review` | 3 | `design-reviewer` | `docs/design-review.md`, updates `architecture.md` | none |
| `/impl-plan` | 4 | `impl-planner` | `docs/impl-plan.md` | none |
| `/implement` | 5 | `implementer` | code in `src/`, tests | task ID, e.g. `T3` |
| `/code-review-checklist` | 6 | `code-reviewer` | `docs/code-review.md` | none |
| `/verify` | 7 | `verifier` | `docs/verification-report.md` | none |
| `/create-pr` | 8 | `pr-author` | PR plus `CHANGELOG.md` entry | none |
| `/orchestrate` | 0-8 | `orchestrator` (plus all of the above) | the whole pipeline | `--from <n> --trace-id <id>` |
| `/eval` | any | `eval-agent` | score table, `docs/evals/pipeline-summary.md` | step number or `all` |
| `/reset-pipeline` | recovery | none (orchestrator signal) | `CIRCUIT_HALF_OPEN` line in `pipeline.log` | `--trace-id <id>` |

Traceability chain the steps preserve: `QWAC-n` -> `S-n` -> `FR-n`/`NFR-n` -> component -> task `T-n` -> test -> PR.

---

## 3. The skills in detail

### 3.1 `/create-stories` (Step 0, optional)

**Prerequisite:** the Atlassian MCP server is authenticated (`/mcp` -> `atlassian`). If it is not, the skill tells the user to authenticate and stops.

**Procedure**
1. Find the source: `$ARGUMENTS`, else `docs/requirements.md`, else the newest file in `inputs/`.
2. Delegate to `jira-story-writer` in **DRAFT mode**. It writes `docs/jira-stories.md`.
3. Show the draft. Apply edits and let the user drop stories. **Wait for explicit approval.** Jira is not touched before this.
4. Delegate again in **CREATE mode**, stating that the human approved, for project `QWAC`.
5. Show the created keys and links (`https://rohan-mukherjee.atlassian.net/browse/<KEY>`).
6. Commit `docs: add jira stories`.

**Done when** approved stories exist in Jira, their keys are recorded in the file, and it is committed. This is the only skill that writes to Jira.

---

### 3.2 `/requirements` (Step 1)

1. Locate sources: `docs/jira-stories.md` (only `Created` stories and their `QWAC-n` keys) plus the user story from `$ARGUMENTS` or the newest file in `inputs/`. If the stories file is missing, tell the user to run `/create-stories` first, or continue from `inputs/` only if they confirm.
2. Delegate to `requirements-analyst` to extract goals and produce clarifying questions.
3. Show the questions and **wait for answers** (uses `AskUserQuestion` for choices).
4. Re-run the analyst with the answers to write `docs/requirements.md`.
5. Show the result, apply edits, commit `docs: add requirements`.

**Done when** the user has approved the file and it is committed.

---

### 3.3 `/architecture` (Step 2)

**Prerequisite:** `docs/requirements.md` exists and is approved.

1. Delegate to `architect`.
2. Present components, responsibilities, technology choices and data flow. Ask about real trade-offs.
3. Check `docs/architecture.md` has Mermaid component and data-flow diagrams and the FR/NFR traceability table.
4. Commit `docs: add architecture`.

---

### 3.4 `/design-review` (Step 3)

**Prerequisite:** `docs/architecture.md` exists.

1. Delegate to `design-reviewer`.
2. Walk the user through High and Medium findings and get **accept / reject / defer** for each.
3. Confirm `docs/design-review.md` records findings and decisions, and that `architecture.md` was updated for accepted items.
4. Commit `docs: add design review and update architecture`.

**Gate:** no production code may be written until this step is complete. The `validate-agent-output.ps1` hook enforces this (R-14).

---

### 3.5 `/impl-plan` (Step 4)

**Prerequisite:** `docs/architecture.md` and `docs/design-review.md` exist.

1. Delegate to `impl-planner`.
2. Verify tasks are ordered by dependency, a "Blocked tasks" section exists, and every FR/NFR is covered by a task.
3. Review with the user and adjust priorities.
4. Commit `docs: add implementation plan`.

The planner also tags independent tasks with `parallel-group` labels, which `/orchestrate` uses in Step 5.

---

### 3.6 `/implement` (Step 5)

**Prerequisite:** `docs/impl-plan.md` exists. Accepts a task ID in `$ARGUMENTS`.

1. Pick the given task, or the next unblocked one in dependency order.
2. Delegate to `implementer`. It must **propose** changes first. Show the proposal and wait for approval.
3. Tests must accompany the code and pass: happy path plus `Not Found`, missing-field, empty-repo and API-failure cases.
4. Update the task status in `impl-plan.md`. Commit per task: `feat(<component>): <task>`.
5. Repeat until all tasks are done.

This is the only skill that writes production code. It relies on the secret-blocking and scanning hooks, permissions, plan mode for risky tasks and the standards in `CLAUDE.md`.

---

### 3.7 `/code-review-checklist` (Step 6)

1. Delegate to `code-reviewer` to produce `docs/code-review.md`.
2. Present each FAIL with its proposed fix. After approval, apply fixes (through `/implement` or directly) and **re-run the review until no High findings remain**.
3. Commit `docs: add code review` plus any fix commits.

Checklist areas: Correctness, Security, Error Handling, Test Coverage, Code Clarity, DRY Principle, Dependency Safety.

---

### 3.8 `/verify` (Step 7)

1. Delegate to `verifier`.
2. It runs the full test suite and the tool against a normal repo, an empty repo and a repo with missing files. Then it inspects the generated docs for accuracy, `Not Found` usage and absence of secrets.
3. Confirm `docs/verification-report.md` contains raw test output and the FR/NFR -> test matrix.
4. Run the gate: `npm run test:gate` (`tests/check-pass-rate.mjs`). The pass rate must be above 80% to advance. Otherwise return to `/implement`.
5. If anything fails, go back to `/implement`. If not, commit `docs: add verification report`.

---

### 3.9 `/create-pr` (Step 8)

**Prerequisite:** `docs/verification-report.md` shows all tests passing.

1. Delegate to `pr-author`.
2. **Confirm with the user before pushing and opening the PR.**
3. The description must include Summary, Jira Stories (`QWAC-n` keys delivered), Changes Made, Test Evidence, Known Limitations and a Reviewer Checklist.
4. Update `CHANGELOG.md`. Return the PR URL. **Never merge.**

Merging is also blocked by `permissions.deny` in `settings.json`.

---

### 3.10 `/orchestrate` (full pipeline)

Wraps the `orchestrator` subagent and adds routing, eval gates and observability. Arguments: `--from <step>` to start mid-pipeline and `--trace-id <id>`.

**Pre-flight (once)**
1. Find the current step by scanning which gate artifacts exist in `docs/`, or use `--from`.
2. Generate a trace ID such as `run-travel-booking-<YYYYMMDD>[-<seq>]` and export it as `CLAUDE_TRACE_ID`.
3. Check `docs/traces/pipeline.log` for an open circuit breaker (`CIRCUIT_OPEN` with no `CIRCUIT_CLOSED`). If found, halt.
4. If Step 0 will run, confirm the Atlassian MCP server is connected.
5. Surface any unhandled `EVAL_BELOW_THRESHOLD` or `STEP_FAILED` signals from the last session.

**Routing:** Steps 0-4 and 6-8 are sequential. **Step 5 runs in parallel** by `parallel-group`, one `implementer` per group (WF-12), with a sequential fallback for a failed group (WF-13).

**Per-step loop:** confirm the previous gate, build an `AgentMessage`, dispatch the subagent, emit `STEP_COMPLETE`, run `eval-agent` (WF-01), present a summary to the human, commit on approval, advance. On `STEP_FAILED` it checks the retry count (WF-03/WF-04).

**Context slices (R-09):** each agent gets only what it needs, e.g. Step 2 gets `requirements.md`, Step 3 gets requirements and architecture, Step 5 gets one task row plus the relevant architecture section. Raw conversation history is never passed.

**Signals checked before each step:** `CIRCUIT_OPEN`, `EVAL_BELOW_THRESHOLD`, `SECRET_DETECTED` without `SECRET_REDACTED`, `APPROVAL_REQUIRED` past its deadline.

**Ends when** the PR URL is given to the human, a circuit breaker opens, or the human stops it. It always finishes by printing a progress summary in the same format as `check-step-artifacts.ps1`.

---

### 3.11 `/eval` (quality audit)

Runs `eval-agent` on one or all artifacts. It never modifies the artifacts.

```
/eval          all existing artifacts
/eval 1        docs/requirements.md only
/eval 3        docs/design-review.md only
/eval all      same as no argument
```

**Procedure:** pick artifacts, dispatch `eval-agent` for each with `task_type: "eval"`, the artifact path and a reference source (the PRD for Step 1, `requirements.md` for Steps 2-8), `context_budget_tokens: 6000` and `timeout_ms: 300000`. Then print a score table and mark any FAIL with the metrics that missed. When evaluating all steps, write `docs/evals/pipeline-summary.md`.

| Metric | Minimum |
|--------|---------|
| Accuracy | 0.85 |
| Precision | 0.85 |
| Recall | 0.80 |
| Relevance | 3 (integer) |
| Completeness | 0.85 |

On a FAIL it recommends which step to re-run but **never re-runs automatically**. It always asks the human first.

---

### 3.12 `/reset-pipeline` (circuit breaker recovery)

Used when `/orchestrate` halts with `[CIRCUIT OPEN]` after 3 consecutive step failures. It runs no step and fixes nothing itself.

1. Read `docs/traces/pipeline.log`. If there is no unresolved `CIRCUIT_OPEN`, say so and stop.
2. Show the failed step, `failure_count` and the last three `STEP_FAILED` lines (secrets redacted).
3. Ask the human whether the cause is fixed. Anything but a clear yes stops the skill.
4. Append `CIRCUIT_HALF_OPEN` to `pipeline.log` (append only).
5. Tell the human to retry with `/orchestrate --from <n>`. One probe step is allowed: success appends `CIRCUIT_CLOSED`, failure keeps the circuit open.

Arguments: `--trace-id <id>`. Human-only like the other skills (`disable-model-invocation: true`).

---

## 4. How to use them

**Manual, step by step** (the human approves every artifact):

```
/create-stories   ->  /requirements  ->  /architecture  ->  /design-review
   ->  /impl-plan  ->  /implement (repeat)  ->  /code-review-checklist
   ->  /verify     ->  /create-pr
```

**Automatic:** `/orchestrate` runs the same chain with eval gates, retries and parallel implementation. It still stops for human approval at each gate.

**At any time:** `/eval [step]` audits quality.

**Common patterns**
- Resume after a break: `/orchestrate --from 4`.
- Re-run one task: `/implement T3`.
- Verification failed: go back to `/implement`, then `/verify` again.

---

## 5. How skills connect to the rest of the repo

| Concern | Skill involvement | Enforced by |
|---------|-------------------|-------------|
| Human approval | Every step waits for approval before committing | Rule R-03, `disable-model-invocation: true` |
| Step order | Each skill states a prerequisite artifact | `check-step-artifacts.ps1` (reporting), `validate-agent-output.ps1` (R-14) |
| Secrets | Hooks run during every skill | `block-secrets.ps1`, `scan-written-secrets.ps1` |
| Jira writes | Only `/create-stories`, only after approval | `permissions.deny` for edit and transition tools |
| Never merge | `/create-pr` | `permissions.deny` for merge commands |
| Observability | `/orchestrate` sets the trace ID | `trace-tool-use.ps1`, `enforce-budget.ps1` |
| Commits | One commit per step artifact | Skill procedures |

---

## 6. Where skills are referenced in the repo

| Location | What it says |
|----------|--------------|
| `.claude/skills/*/SKILL.md` | The 12 definitions |
| `CLAUDE.md` | Pipeline table (Steps 0-8), `/orchestrate`, `/eval`, and the layout |
| `README.md` (l.112-122) | Step table plus `/orchestrate` and `/eval` notes |
| `docs/claude-folder-guide.md` (section 3) | Table of every skill and what it delegates to |
| `inputs/project-summary.md` (l.109-119, 162) | Step table and the skills folder description |
| `inputs/README.md` | Tells the user to place a story in `inputs/` before running `/requirements` |
| `instructions/<agent>-agent-instructions.md` (line 3) | Names the matching skill for each of the 9 domain agents |
| `tests/check-pass-rate.mjs` | Prints "return to /implement" when the gate fails |

---

## 7. Known gaps and cautions

1. **`/reset-pipeline` (added).** It was referenced by `/orchestrate` and the instructions but missing. It now exists (section 3.12). `/orchestrate` was updated to treat `CIRCUIT_HALF_OPEN` as "allow one probe step".
2. **`/eval` has no per-agent instructions file** and neither does the orchestrator, unlike the nine domain agents. The details live in `instructions/evaluation-framework.md` and `workflows.md`.
3. **Step 0 reference for `/eval`.** The skill's reference source for Step 0 is described loosely ("source PRD"). Check this if Step 0 evals look wrong.
4. **Environment variables.** `/orchestrate` only sets `CLAUDE_TRACE_ID` "if possible". `CLAUDE_AGENT_NAME` and `CLAUDE_STEP` are not set by any skill, so the budget hook stays inactive. See `hooks-summary.md`.
5. **Skills only run on a human command.** `disable-model-invocation: true` means Claude will not start one on its own, even when the situation clearly calls for it.
6. **README table omits Step 0.** `README.md` lists Steps 1-8 only, although `/create-stories` exists and `CLAUDE.md` documents it.
