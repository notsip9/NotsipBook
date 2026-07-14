. (Join-Path $PSScriptRoot "common.ps1")

$repoRoot = Get-RepoRoot
$paths = Get-NativeRuntimePaths -RepoRoot $repoRoot

if (-not (Test-Path $paths.RuntimeInfoPath)) {
  Write-Host "Native HTTPS runtime info was not found."
  Write-Host "Start it with: pnpm native:https:start"
  exit 1
}

$runtime = Get-Content -Raw $paths.RuntimeInfoPath | ConvertFrom-Json
$state = $null
if (Test-Path $paths.ProcessStatePath) {
  $state = Get-Content -Raw $paths.ProcessStatePath | ConvertFrom-Json
}

Write-Host "Native HTTPS runtime"
Write-Host "Started: $($runtime.startedAt)"
Write-Host "Primary URL: $($runtime.primaryUrl)"

Write-Host ""
Write-Host "Client URLs:"
foreach ($url in @($runtime.installUrls)) {
  Write-Host "  $url"
}

if ($state) {
  Write-Host ""
  Write-Host "Processes:"
  foreach ($entry in @($state.processes)) {
    $wrapperRunning = $false
    if ($entry.pid) {
      $wrapperRunning = [bool](Get-Process -Id ([int]$entry.pid) -ErrorAction SilentlyContinue)
    }

    $childPid = $null
    $childRunning = $false
    $childStatePathProperty = $entry.PSObject.Properties["childStatePath"]
    $childStatePath = if ($childStatePathProperty) { [string]$childStatePathProperty.Value } else { $null }
    if ($childStatePath -and (Test-Path $childStatePath)) {
      try {
        $childState = Get-Content -Raw $childStatePath | ConvertFrom-Json
        $childPid = $childState.childPid
        if ($childPid) {
          $childRunning = [bool](Get-Process -Id ([int]$childPid) -ErrorAction SilentlyContinue)
        }
      } catch {
      }
    }

    $wrapperStatus = if ($wrapperRunning) { "running" } else { "stopped" }
    if ($childPid) {
      $childStatus = if ($childRunning) { "running" } else { "stopped" }
      Write-Host "  $($entry.name): wrapper PID $($entry.pid) ($wrapperStatus), child PID $childPid ($childStatus)"
    } else {
      Write-Host "  $($entry.name): wrapper PID $($entry.pid) ($wrapperStatus)"
    }
  }
}

$healthUrl = "$($runtime.primaryUrl)/health"
Write-Host ""
Write-Host "Health:"
try {
  $response = Invoke-WebRequest -Uri $healthUrl -UseBasicParsing -TimeoutSec 5
  Write-Host "  $healthUrl -> HTTP $($response.StatusCode)"
} catch {
  Write-Host "  $healthUrl -> unavailable"
}

Write-Host ""
Write-Host "Certificate:"
Write-Host "  $($runtime.trustedCertPath)"
