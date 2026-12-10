---
name: reset-pipeline
description: Reset an open circuit breaker (3 consecutive step failures) so the pipeline can resume with one half-open probe step. Human-only recovery command.
disable-model-invocation: true
argument-hint: "[--trace-id <id>]"
---

# Reset Pipeline (circuit breaker recovery)

Implements the human reset described in `instructions/agent-config.md` (circuit breaker),
`instructions/signals.md` (CIRCUIT_OPEN) and `instructions/workflows.md` (WF-10).
Used when `/orchestrate` halts with `[CIRCUIT OPEN]`.

This skill does **not** fix the cause of the failures and does **not** run any step.

## Procedure

1. **Check state.** Read `docs/traces/pipeline.log` and find the latest `CIRCUIT_OPEN` event
   and any `CIRCUIT_HALF_OPEN` / `CIRCUIT_CLOSED` after it. If there is no unresolved
   `CIRCUIT_OPEN`, say "No open circuit. Nothing to reset." and stop.
2. **Diagnose.** Show the human the step number, the `failure_count`, and the last three
   `STEP_FAILED` lines for that step (timestamp, agent, error). Do not print secrets
   (R-02); redact anything that looks like a credential.
3. **Ask for approval.** Ask whether the cause has been fixed or a manual fix is approved.
   Anything other than a clear "yes" means do not reset; stop.
4. **Enter half-open.** Append one line to `docs/traces/pipeline.log` (tab-separated, format
   in `instructions/observability.md`):

   `<UTC timestamp>  INFO  <trace-id>  orchestrator  CIRCUIT_HALF_OPEN  {"step": <n>}`

   Use `$ARGUMENTS` `--trace-id` if given, else the trace ID of the `CIRCUIT_OPEN` line.
   Append only; never edit or delete existing log lines.
5. **Report.** Tell the human that one probe step is now allowed, then run
   `/orchestrate --from <n>` (or the single step skill) to retry step `<n>`.
   - Probe succeeds: the orchestrator appends `CIRCUIT_CLOSED` and the failure counter
     resets to 0.
   - Probe fails: the circuit stays open; run this skill again only after a new fix.

## Rules

- Never reset automatically; only on a human `/reset-pipeline` command.
- Never skip the diagnosis or approval step.
- Never modify artifacts, source code or Jira.
