# Hooks: Detailed Usage Guide

How the six PowerShell hooks in `.claude/hooks/` work, when each one fires, what it reads, what it writes, and how it ties into the rest of the repo.

---

## 1. What a hook is here

A hook is a script that Claude Code runs automatically on a lifecycle event. It is not called by a skill or agent. The harness runs it and passes it a JSON description of the tool call on **stdin**. The script answers with its **exit code**:

| Exit code | Meaning |
|-----------|---------|
| `0` | Allow. Anything on stderr is only informational. |
| `2` | **Block.** The stderr text is fed back to Claude so it can correct itself. |

For a **PreToolUse** hook, exit 2 stops the tool before it runs. For a **PostToolUse** hook the tool has already run, so exit 2 does not undo the write. It tells Claude to fix the problem.

Typical stdin payload (fields the scripts use):

```json
{ "tool_name": "Write",
  "tool_input":    { "file_path": "...", "content": "..." },
  "tool_response": { ... } }
```

All six scripts begin with `Set-Location` to the project root, so relative paths such as `docs/traces/pipeline.log` work from any working directory. Each one exits 0 silently if stdin is not valid JSON, so a malformed payload never breaks a session.

---

## 2. Registration (`.claude/settings.json`, `hooks` block)

Every script runs as:
`powershell -NoProfile -ExecutionPolicy Bypass -File "$CLAUDE_PROJECT_DIR/.claude/hooks/<name>.ps1"`

| Event | Matcher | Scripts (run in this order) |
|-------|---------|-----------------------------|
| `PreToolUse` | `Read\|Edit\|Write\|Bash` | `block-secrets.ps1` |
| `PostToolUse` | `Write\|Edit` | `scan-written-secrets.ps1`, then `validate-agent-output.ps1` |
| `PostToolUse` | `Read\|Write\|Edit\|Glob\|Grep\|Bash\|Agent` | `trace-tool-use.ps1`, then `enforce-budget.ps1` |
| `Stop` | none (every turn end) | `check-step-artifacts.ps1` |

A `Write` or `Edit` call matches **both** PostToolUse groups, so it passes through four hooks. A `Read`, `Glob`, `Grep`, `Bash` or `Agent` call passes through two.

### Life of a tool call

```
Claude decides to call a tool
   |
   v
PreToolUse   --> block-secrets.ps1              (exit 2 => tool never runs)
   |
   v
Tool executes
   |
   v
PostToolUse  --> scan-written-secrets.ps1       (Write/Edit only)
             --> validate-agent-output.ps1      (Write/Edit only)
             --> trace-tool-use.ps1             (all listed tools)
             --> enforce-budget.ps1             (all listed tools)
   |
   v
...turn ends...
Stop         --> check-step-artifacts.ps1       (prints progress checklist)
```

---

## 3. The hooks in detail

### 3.1 `block-secrets.ps1` (PreToolUse, guard)

**Purpose:** stop Claude from reading, writing or printing secret files (rule R-02).

**How it works**
1. Collects `tool_input.file_path`, `tool_input.path` and `tool_input.command`.
2. Matches each against a regex for: `.env` and `.env.*`, `*.pem`, `*.key`, `*.pfx`, `*.p12`, `id_rsa`, `credentials.json`, and `secret/` or `secrets/` directories. The name must start at a path separator, whitespace or a quote.
3. Allows `.env.example` and `.env.sample`.
4. On a match it writes `Blocked: '<target>' looks like a secret/credential file...` to stderr and exits 2.

**Examples**
- `Read .env` is blocked.
- `Bash: cat config/secrets/db.json` is blocked, because the command text is scanned too.
- `Read .env.example` is allowed.

**Relationship to `permissions.deny`:** `settings.json` also denies `Read(.env)`, `Read(.env.*)`, `Read(**/*.pem)`, `Read(**/*.key)` and `Read(**/secrets/**)`. The hook is the second layer. It also covers Write, Edit and Bash, which the deny list does not.

**Referenced by:** `instructions/guardrails.md`, `rules.md` (R-02), `signals.md` (`SECRET_DETECTED`).

---

### 3.2 `scan-written-secrets.ps1` (PostToolUse on Write/Edit, detector)

**Purpose:** catch secrets that were written into a file despite the pre-check.

**How it works**
1. Takes `tool_input.file_path`. If it is missing or not an existing file, exits 0.
2. Reads the whole file and tests it against five patterns:
   - AWS access key: `AKIA` followed by 16 characters
   - GitHub token: `ghp_`, `gho_`, `ghu_`, `ghs_` or `ghr_` followed by 36 or more characters
   - `sk-` API keys with 20 or more characters
   - `-----BEGIN [RSA|EC|OPENSSH] PRIVATE KEY-----`
   - `api_key`, `secret`, `token` or `password` assigned a quoted string of 8 or more characters (case-insensitive)
3. On the first hit it writes `Possible hardcoded secret in <file> (pattern: ...). Remove it and read it from the environment instead.` and exits 2.

**Note:** because it runs after the write, the secret is already on disk when Claude is told. Claude must remove it before committing.

**Referenced by:** `guardrails.md`, `rules.md` (R-02), `signals.md`, `observability.md`.

---

### 3.3 `validate-agent-output.ps1` (PostToolUse on Write/Edit, gatekeeper)

**Purpose:** keep agents inside the pipeline's structure. It runs four checks in order and stops at the first block.

| # | Check | Result |
|---|-------|--------|
| 1 | **R-14 gate.** A write to `src/` requires both `docs/design-review.md` and `docs/impl-plan.md` to exist. | Exit 2, listing which file is missing |
| 2 | **Allowed paths.** The relative path must start with `docs/`, `src/`, `tests/`, `CHANGELOG.md`, `CLAUDE.md`, `.claude/`, `instructions/`, `.gitignore` or `.gitkeep`. | Exit 2 otherwise |
| 3 | **Required sections.** For known artifacts, every marker string must appear in the content (see table below). For an Edit, the script reads the file from disk. | Exit 2 if any marker is missing |
| 4 | **Test accompaniment (R-07).** A write to `src/**/*.{py,ts,js,java,go,cs,rb}` should have a matching test file under `tests/`. | **Warning only**, exit 0 |

Required markers (check 3):

| Artifact | Markers |
|----------|---------|
| `docs/jira-stories.md` | `As a`, `Acceptance criteria`, `Status`, `Jira key` |
| `docs/requirements.md` | `## Overview`, `## Functional`, `FR-`, `NFR-`, `## Assumptions` |
| `docs/architecture.md` | `## `, `graph `, `FR-`, `## Technology`, `## Error` |
| `docs/design-review.md` | `## Findings`, `\| ID \|`, `Severity`, `Recommendation`, `## Decisions` |
| `docs/impl-plan.md` | `\| ID \|`, `## Blocked`, `## Critical path`, `## Definition of done` |
| `docs/code-review.md` | `Correctness`, `Security`, `Error Handling`, `Test Coverage`, `DRY`, `## ` |
| `docs/verification-report.md` | `## Test results`, `FR-`, `## Coverage`, `## Failures` |

Files not in this table, such as this document, get no section check.

**Limitations worth knowing**
- The path is normalised by stripping everything up to `ClaudeCodeCapstoneProject/`. If the project folder is renamed or cloned elsewhere, absolute paths are no longer reduced to relative ones.
- Check 3 is a plain text match. A marker such as `FR-` is satisfied by that text appearing anywhere in the file.
- Check 4's test lookup is based on file-name patterns. The repo keeps backend tests in `src/backend/tests` and frontend tests beside the sources, which the `tests/` pattern may not match. Warnings can therefore appear even when tests exist.
- Check 2 would block writes to paths such as `README.md`, `package.json`, `eslint.config.mjs` and `inputs/`, because they are not in the allowed list.

**Referenced by:** `guardrails.md`, `rules.md` (R-14, plus the output-validation rules).

---

### 3.4 `trace-tool-use.ps1` (PostToolUse, observability)

**Purpose:** build an audit trail of every tool call in `docs/traces/pipeline.log`. It never blocks (always exits 0).

**Context it reads from environment variables** (set by the orchestrator, with defaults):

| Variable | Default | Used for |
|----------|---------|----------|
| `CLAUDE_TRACE_ID` | `unknown-trace` | Correlating one pipeline run |
| `CLAUDE_AGENT_NAME` | `unknown-agent` | Which agent made the call |
| `CLAUDE_STEP` | `0` | Pipeline step number |

**What it records, by tool**

| Tool | Detail captured |
|------|-----------------|
| Read, Edit | `path` |
| Write | `path`, `chars_written` |
| Glob | `pattern` |
| Grep | `pattern`, `path` |
| Bash | `command`, with `api_key`, `secret`, `token` or `password` assignments replaced by `<redacted>`, truncated to 200 characters |
| Agent | `subagent`, `description` |

**Log line format** (tab-separated):
`timestamp  INFO  trace_id  agent  EVENT  {detail-json}`

**Other behaviour**
- **Rotation:** if `pipeline.log` is larger than 1 MB it is renamed to `pipeline-<traceId>.log` and a new one starts.
- **Event type:** `TOOL_COMPLETE` if a `tool_response` is present, otherwise `TOOL_CALL`. As a PostToolUse hook it normally always sees a response, so you will mostly see `TOOL_COMPLETE`.
- **Metrics:** if a `Write` carries a JSON object with `"event_type":"STEP_COMPLETE"`, that object is also appended to `docs/traces/metrics.jsonl`.
- Logging failures are swallowed, so tracing can never stop the pipeline.

**Referenced by:** `observability.md`, `rules.md`, `signals.md`.

---

### 3.5 `enforce-budget.ps1` (PostToolUse, cost control)

**Purpose:** keep each agent within its token budget (`instructions/agent-config.md §1`).

**Activation:** it does nothing unless `CLAUDE_AGENT_NAME` is set to a known agent name. The orchestrator is expected to set it.

**Budgets** (max input plus output tokens):

| Agent | Budget | Agent | Budget |
|-------|-------:|-------|-------:|
| orchestrator | 5,000 | code-reviewer | 15,000 |
| jira-story-writer | 12,000 | verifier | 15,000 |
| requirements-analyst | 12,000 | implementer | 20,000 |
| architect | 16,000 | pr-author | 9,000 |
| design-reviewer | 15,000 | eval-agent | 9,000 |
| impl-planner | 15,000 | | |

**How it works**
1. Estimates the cost of the call as `(length of tool_input JSON + length of tool_response JSON) / 4` tokens.
2. Adds that to a running total kept in `docs/traces/budget-<traceId>-<agent>.txt`.
3. At **80% or more** it logs `BUDGET_80` at WARN level and prints a hint to shrink context. It exits 0.
4. At **100% or more** it logs `BUDGET_EXCEEDED` and prints `Stop and return status=needs_human with partial output`. It exits 2.

The log line is `timestamp WARN trace agent SIGNAL {"used":N,"budget":M}`.

**Caveat:** the four-characters-per-token figure is a rough estimate. It counts only tool input and output, not the model's own reasoning or the prompt. Treat the numbers as a guide, not an exact meter.

**Referenced by:** `signals.md` (`BUDGET_80`, `BUDGET_EXCEEDED`), `agent-config.md §1`.

---

### 3.6 `check-step-artifacts.ps1` (Stop, progress report)

**Purpose:** at the end of every turn, show how far the SDLC pipeline has got. It is informational and always exits 0.

It checks whether these files exist under `docs/` and prints `[x]` or `[ ]` to stderr:

```
[x] Step 0 Jira stories          (docs/jira-stories.md)
[x] Step 1 Requirements          (docs/requirements.md)
[x] Step 2 Architecture          (docs/architecture.md)
[x] Step 3 Design review         (docs/design-review.md)
[x] Step 4 Implementation plan   (docs/impl-plan.md)
[ ] Step 6 Code review           (docs/code-review.md)
[ ] Step 7 Verify                (docs/verification-report.md)
```

Steps 5 (code in `src/`) and 8 (pull request) are not listed, because they have no single file under `docs/`.

The orchestrate skill (`.claude/skills/orchestrate/SKILL.md`, near the end) asks for a summary "in the same format". It prints its own and does not call this script.

**Referenced by:** `guardrails.md` (approval gates), `rules.md` (step order).

---

## 4. How the hooks work together

| Concern | Hooks involved | Behaviour |
|---------|----------------|-----------|
| **Secrets (R-02)** | `block-secrets` then `scan-written-secrets` | Prevent access first, then detect leaks in written content. Exit 2 maps to the `SECRET_DETECTED` signal. |
| **Pipeline order (R-14)** | `validate-agent-output` | No production code before design review and plan. |
| **Artifact quality** | `validate-agent-output` | Required sections and allowed paths. |
| **Audit and metrics** | `trace-tool-use` | Everything lands in `docs/traces/`. |
| **Cost control** | `enforce-budget` | Warns at 80%, halts at 100%. |
| **Visibility** | `check-step-artifacts` | Checklist at each stop. |

Things the hooks do **not** do: they do not commit, call Jira or GitHub, or merge anything. Merge is blocked separately by the `permissions.deny` entries (`git merge`, `gh pr merge`, `mcp__github__merge_pull_request`).

---

## 5. Files the hooks create

| Path | Written by | Notes |
|------|-----------|-------|
| `docs/traces/pipeline.log` | `trace-tool-use`, `enforce-budget` | Rotates at 1 MB. Git-ignored. |
| `docs/traces/pipeline-<traceId>.log` | `trace-tool-use` (rotation) | Archive of a full log |
| `docs/traces/metrics.jsonl` | `trace-tool-use` | Only for writes that embed a `STEP_COMPLETE` JSON object |
| `docs/traces/budget-<traceId>-<agent>.txt` | `enforce-budget` | Running token estimate per agent per run |

---

## 6. Where hooks are referenced in the repo

| Location | What it says |
|----------|--------------|
| `.claude/settings.json` | The only place hooks are registered |
| `CLAUDE.md` | Lists the six scripts in the layout and the observability section |
| `docs/claude-folder-guide.md` | Table of each hook with its trigger and blocking behaviour |
| `instructions/guardrails.md` | Secret handling, approval gates, output validation |
| `instructions/rules.md` | R-02, R-14 and others name the enforcing hook |
| `instructions/signals.md` | `SECRET_DETECTED`, `BUDGET_80`, `BUDGET_EXCEEDED`, tracing |
| `instructions/observability.md` | Log format and trace events |
| `.claude/skills/orchestrate/SKILL.md` | Progress summary format |
| `README.md`, `inputs/project-summary.md` | General mentions |

The `src/frontend/src/hooks/` folder (`useResultsQuery`, `useParamSetter`) holds React hooks and is unrelated.

---

## 7. Known gaps and cautions

1. **`enforce-budget` and useful traces depend on environment variables.** `CLAUDE_AGENT_NAME`, `CLAUDE_TRACE_ID` and `CLAUDE_STEP` must be exported by the orchestrator. Otherwise budgets are not enforced and logs show `unknown-agent`/`unknown-trace`.
2. **PostToolUse blocks are advisory.** The write has already happened when exit 2 is returned.
3. **The path allow-list is narrow.** Writing to `README.md`, `package.json` or `inputs/` will be blocked by `validate-agent-output`.
4. **The test-file check can raise false warnings** for the repo's real test layout.
5. **The project-root path stripping is tied to the folder name** `ClaudeCodeCapstoneProject`.
6. **Uncommitted changes.** At the start of this session all six scripts and `settings.json` showed as modified in git.
