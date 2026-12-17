<#
.SYNOPSIS
  Pipeline state manager: the single writer of docs/pipeline-state.json.

.DESCRIPTION
  Records per-step status, retry count, approval time and commit for SDLC Steps 0-8, so a new
  session can resume without guessing from which files exist. Enforces valid status
  transitions and step order (R-05). It records approvals; it never grants them.

  Commands:
    init  [-TraceId <id>]                     create the state file if missing (idempotent)
    show                                      print the status table
    current                                   print the first step that is not approved/skipped
    set   -Step <n> -Status <s> [-Note ..] [-Commit <sha>]

  Statuses: pending, in_progress, awaiting_approval, approved, failed, skipped, unverified
  'unverified' = artifact existed at init but no approval was ever recorded; the human must
  confirm it (set approved) or re-run the step.
#>
param(
    [Parameter(Position = 0)]
    [ValidateSet('init', 'show', 'current', 'set')]
    [string]$Command = 'show',
    [int]$Step = -1,
    [ValidateSet('pending', 'in_progress', 'awaiting_approval', 'approved', 'failed', 'skipped', 'unverified')]
    [string]$Status,
    [string]$TraceId,
    [string]$Note,
    [string]$Commit
)

# Always run from the project root, whatever the caller's working directory is.
Set-Location (Split-Path (Split-Path $PSScriptRoot -Parent) -Parent)

$StateFile = 'docs/pipeline-state.json'
$LogFile   = 'docs/traces/pipeline.log'
$Done      = @('approved', 'skipped')

$Catalog = @(
    @{ n = 0; name = 'Jira stories';        agent = 'jira-story-writer';    artifact = 'docs/jira-stories.md' }
    @{ n = 1; name = 'Requirements';        agent = 'requirements-analyst'; artifact = 'docs/requirements.md' }
    @{ n = 2; name = 'Architecture';        agent = 'architect';            artifact = 'docs/architecture.md' }
    @{ n = 3; name = 'Design review';       agent = 'design-reviewer';      artifact = 'docs/design-review.md' }
    @{ n = 4; name = 'Implementation plan'; agent = 'impl-planner';         artifact = 'docs/impl-plan.md' }
    @{ n = 5; name = 'Implementation';      agent = 'implementer';          artifact = 'src/backend/src/app.ts' }
    @{ n = 6; name = 'Code review';         agent = 'code-reviewer';        artifact = 'docs/code-review.md' }
    @{ n = 7; name = 'Verify';              agent = 'verifier';             artifact = 'docs/verification-report.md' }
    @{ n = 8; name = 'Pull request';        agent = 'pr-author';            artifact = 'CHANGELOG.md' }
)

$Allowed = @{
    pending           = @('in_progress', 'skipped')
    in_progress       = @('awaiting_approval', 'failed')
    awaiting_approval = @('approved', 'in_progress', 'failed')
    failed            = @('in_progress')
    unverified        = @('approved', 'in_progress', 'skipped')
    approved          = @('in_progress')
    skipped           = @('in_progress')
}

function Get-Stamp { (Get-Date).ToUniversalTime().ToString('yyyy-MM-ddTHH:mm:ssZ') }

function Fail([string]$Message) {
    [Console]::Error.WriteLine("pipeline-state: $Message")
    exit 1
}

function Save-State($State) {
    $State.updated_at = Get-Stamp
    $open = $State.steps | Where-Object { $Done -notcontains $_.status } | Select-Object -First 1
    $State.current_step = if ($open) { $open.step } else { $null }
    $json = $State | ConvertTo-Json -Depth 5
    [IO.File]::WriteAllText((Join-Path (Get-Location) $StateFile), $json + "`n", (New-Object Text.UTF8Encoding $false))
}

function Read-State {
    if (-not (Test-Path $StateFile)) { Fail "no $StateFile; run 'init' first." }
    Get-Content $StateFile -Raw | ConvertFrom-Json
}

function New-State([string]$Trace) {
    $stamp = Get-Stamp
    $steps = foreach ($s in $Catalog) {
        $present = Test-Path $s.artifact
        [ordered]@{
            step        = $s.n
            name        = $s.name
            agent       = $s.agent
            artifact    = $s.artifact
            status      = if ($present) { 'unverified' } else { 'pending' }
            retry_count = 0
            approved_at = $null
            commit      = $null
            note        = if ($present) { 'Artifact found at init; approval was not recorded.' } else { $null }
            updated_at  = $stamp
        }
    }
    [pscustomobject]([ordered]@{
        schema_version = 1
        trace_id       = $Trace
        updated_at     = $stamp
        current_step   = $null
        steps          = @($steps)
    })
}

function Write-TraceLine($State, [int]$StepNo, [string]$From, [string]$To) {
    if (-not (Test-Path (Split-Path $LogFile))) { return }
    $detail = (@{ step = $StepNo; from = $From; to = $To } | ConvertTo-Json -Compress)
    $line = "{0}`tINFO`t{1}`torchestrator`tSTEP_STATE`t{2}" -f (Get-Stamp), $State.trace_id, $detail
    Add-Content -Path $LogFile -Value $line
}

function Show-State($State) {
    "Pipeline state  trace: $($State.trace_id)  updated: $($State.updated_at)"
    foreach ($s in $State.steps) {
        $mark = if ($Done -contains $s.status) { '[x]' } elseif ($s.status -eq 'pending') { '[ ]' } else { '[~]' }
        $retry = if ($s.retry_count -gt 0) { "  retries=$($s.retry_count)" } else { '' }
        '{0} Step {1}  {2,-20} {3,-18}{4}' -f $mark, $s.step, $s.name, $s.status, $retry
    }
    $next = if ($null -ne $State.current_step) { "Step $($State.current_step)" } else { 'none (pipeline complete)' }
    "Next: $next"
}

function Set-StepStatus($State, [int]$StepNo, [string]$NewStatus) {
    $target = $State.steps | Where-Object { $_.step -eq $StepNo }
    if (-not $target) { Fail "unknown step '$StepNo' (valid: 0-8)." }
    $old = $target.status
    if ($Allowed[$old] -notcontains $NewStatus) {
        Fail "step $StepNo cannot go $old -> $NewStatus (allowed: $($Allowed[$old] -join ', '))."
    }
    if ($NewStatus -eq 'in_progress') {
        $blocker = $State.steps | Where-Object { $_.step -lt $StepNo -and $Done -notcontains $_.status } | Select-Object -First 1
        if ($blocker) { Fail "step $StepNo cannot start: step $($blocker.step) is '$($blocker.status)', not approved or skipped (R-05)." }
        if ($old -eq 'failed') { $target.retry_count++ }
    }
    $target.status = $NewStatus
    $target.updated_at = Get-Stamp
    if ($PSBoundParameters.ContainsKey('Note')) { $target.note = $Note }
    if ($Commit) { $target.commit = $Commit }
    $target.approved_at = if ($NewStatus -eq 'approved') { Get-Stamp } else { $null }
    if ($old -eq 'approved') { Reopen-Downstream $State $StepNo }
    Write-TraceLine $State $StepNo $old $NewStatus
}

# A reopened step invalidates later approvals: they must be re-confirmed by the human.
function Reopen-Downstream($State, [int]$StepNo) {
    foreach ($s in ($State.steps | Where-Object { $_.step -gt $StepNo -and $_.status -eq 'approved' })) {
        $s.status = 'unverified'
        $s.approved_at = $null
        $s.note = "Upstream step $StepNo was reopened; re-confirm approval."
        $s.updated_at = Get-Stamp
    }
}

switch ($Command) {
    'init' {
        if (Test-Path $StateFile) { Show-State (Read-State); break }
        $trace = if ($TraceId) { $TraceId } elseif ($env:CLAUDE_TRACE_ID) { $env:CLAUDE_TRACE_ID } else { 'run-travel-booking-' + (Get-Date -Format 'yyyyMMdd') }
        $state = New-State $trace
        Save-State $state
        Show-State $state
    }
    'show' {
        if (-not (Test-Path $StateFile)) { "No $StateFile yet. Run: powershell -File .claude/scripts/pipeline-state.ps1 init"; break }
        Show-State (Read-State)
    }
    'current' {
        $state = Read-State
        if ($null -eq $state.current_step) { 'none' } else { $state.current_step }
    }
    'set' {
        if ($Step -lt 0 -or -not $Status) { Fail "'set' needs -Step <0-8> and -Status <status>." }
        $state = Read-State
        Set-StepStatus $state $Step $Status
        Save-State $state
        Show-State $state
    }
}
