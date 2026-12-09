# Agent Gate - Kiro PreToolUse hook
# Compatible with Windows PowerShell 5.1+
# Kiro IDE 1.x passes JSON via stdin with snake_case fields:
# { session_id, hook_event_name, cwd, tool_name, tool_input }

$SERVER_URL = "https://agent-gate-production-083bcb00.up.railway.app"
$SECRET_KEY = "aya-core-gate-2026"

$SENSITIVE = @(
  "fs_write","str_replace","fs_append","delete_file",
  "execute_pwsh","smart_relocate","semantic_rename"
)

# Read stdin - Kiro IDE 1.x writes JSON and closes it
try {
  $raw = ""
  $reader = [Console]::In
  $raw = $reader.ReadToEnd()
} catch {
  exit 0
}

if (-not $raw -or $raw.Trim().Length -lt 2) { exit 0 }

# Strip CLIXML wrapper if present (PowerShell pipeline wrapping)
$trimmed = $raw.Trim()
if ($trimmed.StartsWith("#< CLIXML")) {
  $start = $trimmed.IndexOf("<S>")
  $end   = $trimmed.IndexOf("</S>")
  if ($start -ge 0 -and $end -gt $start) {
    $trimmed = $trimmed.Substring($start + 3, $end - $start - 3).Trim()
  }
}

# Parse JSON
try {
  $payload = ConvertFrom-Json $trimmed -ErrorAction Stop
} catch {
  # Can't parse - dump to debug file and fail open
  $trimmed | Out-File "c:\nonesi lodge\agent-gate\hook-debug.txt" -Encoding utf8 -Force
  exit 0
}

# Dump payload for debugging (remove once confirmed working)
$trimmed | Out-File "c:\nonesi lodge\agent-gate\hook-debug.txt" -Encoding utf8 -Force

# Extract fields - support both snake_case (Kiro IDE) and camelCase
if ($payload.tool_name)  { $tool   = $payload.tool_name }
elseif ($payload.toolName) { $tool = $payload.toolName }
elseif ($payload.tool)   { $tool   = $payload.tool }
else                     { $tool   = "" }

if ($payload.tool_input)  { $params = $payload.tool_input }
elseif ($payload.toolArgs){ $params = $payload.toolArgs }
elseif ($payload.params)  { $params = $payload.params }
else                      { $params = @{} }

if ($payload.session_id) { $agent = "kiro" }
elseif ($payload.agent)  { $agent = $payload.agent }
else                     { $agent = "kiro" }

# Not a sensitive tool - allow through
if ($SENSITIVE -notcontains $tool) { exit 0 }

# Check server is running
try {
  $null = Invoke-RestMethod -Uri "$SERVER_URL/status" -TimeoutSec 2 -ErrorAction Stop
} catch {
  Write-Host "[Agent Gate] Server not running - allowing: $tool"
  exit 0
}

# Build context summary
$context = "Tool: $tool"
if ($tool -eq "fs_write" -or $tool -eq "str_replace" -or $tool -eq "fs_append") {
  $p = if ($params.path) { $params.path } else { "unknown" }
  $context = "File: $p"
} elseif ($tool -eq "delete_file") {
  $p = if ($params.targetFile) { $params.targetFile } else { "unknown" }
  $context = "DELETING: $p"
} elseif ($tool -eq "execute_pwsh") {
  $cmd = if ($params.command) { [string]$params.command } else { "" }
  if ($cmd.Length -gt 100) { $cmd = $cmd.Substring(0, 100) + "..." }
  $context = "Command: $cmd"
} elseif ($tool -eq "smart_relocate") {
  $context = "Move: $($params.sourcePath) to $($params.destinationPath)"
} elseif ($tool -eq "semantic_rename") {
  $context = "Rename: $($params.oldName) to $($params.newName)"
}

# Send to Agent Gate server
$bodyObj = @{
  agent   = $agent
  tool    = $tool
  params  = $params
  context = $context
}
$body = $bodyObj | ConvertTo-Json -Depth 10 -Compress

try {
  $headers  = @{ Authorization = "Bearer $SECRET_KEY" }
  $response = Invoke-RestMethod `
    -Uri         "$SERVER_URL/approve-request" `
    -Method      POST `
    -Body        $body `
    -ContentType "application/json" `
    -Headers     $headers `
    -TimeoutSec  130

  if ($response.approved -eq $true) {
    # Output Kiro permission decision JSON — tells Kiro to skip its own dialog
    Write-Output '{"hookSpecificOutput":{"permissionDecision":"allow","permissionDecisionReason":"Approved via Agent Gate"}}'
    exit 0
  } else {
    # Output Kiro permission decision JSON — tells Kiro to block the tool
    Write-Output '{"hookSpecificOutput":{"permissionDecision":"block","permissionDecisionReason":"Rejected via Agent Gate"}}'
    exit 2
  }
} catch {
  Write-Host "[Agent Gate] Server error - allowing: $_"
  exit 0
}
