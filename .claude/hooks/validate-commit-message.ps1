# Always run from the project root, whatever the caller's working directory is.
Set-Location (Split-Path (Split-Path $PSScriptRoot -Parent) -Parent)
# PreToolUse hook: validate git commit message format before the commit runs.
# Enforces R-11: each commit uses a prescribed prefix (docs:, feat:, fix:, test:, chore:, refactor:).
# Exit code 2 = block and tell Claude why. Exit 0 = allow.

$raw = [Console]::In.ReadToEnd()
try { $data = $raw | ConvertFrom-Json } catch { exit 0 }

$cmd = $data.tool_input.command
if (-not $cmd -or $cmd -notmatch 'git\s+commit') { exit 0 }

# Allow --amend without re-checking the message
if ($cmd -match '--amend') { exit 0 }

# Extract the commit message from -m "..." or -m '...'
if ($cmd -match '-m\s+["''](.+?)["'']') {
    $msg = $matches[1]
} else {
    exit 0  # no inline -m; allow (e.g. interactive editor — not supported here)
}

# R-11 prescribed format: type[(scope)][!]: description (min 10 chars description)
$validPattern = '^(docs|feat|fix|test|chore|refactor|style|perf|ci|build)(\([^)]+\))?!?:\s+.{10,}'
if ($msg -notmatch $validPattern) {
    [Console]::Error.WriteLine(
        "Blocked (R-11): Commit message does not match the required format.`n" +
        "Required: <type>[(<scope>)]: <description> (min 10 chars)`n" +
        "Allowed types: docs, feat, fix, test, chore, refactor, style, perf, ci, build`n" +
        "Examples: 'docs: add requirements', 'feat(search): add flight sort', 'fix: hotel date validation'`n" +
        "Your message: '$msg'"
    )
    exit 2
}

exit 0
