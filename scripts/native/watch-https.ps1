param(
  [int]$IntervalSeconds = 30,
  [switch]$FullBuild
)

$ensureScript = Join-Path $PSScriptRoot "ensure-https.ps1"

while ($true) {
  $arguments = @("-NoProfile", "-ExecutionPolicy", "Bypass", "-File", $ensureScript)
  if ($FullBuild) {
    $arguments += "-FullBuild"
  }

  & powershell @arguments
  Start-Sleep -Seconds ([Math]::Max(5, $IntervalSeconds))
}
