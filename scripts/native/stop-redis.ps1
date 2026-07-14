$ErrorActionPreference = "Stop"

Get-CimInstance Win32_Process -Filter "name = 'memurai.exe'" -ErrorAction SilentlyContinue |
  ForEach-Object { Stop-Process -Id $_.ProcessId -Force -ErrorAction SilentlyContinue }

$legacyRedis = Get-Service Redis -ErrorAction SilentlyContinue
if ($legacyRedis -and $legacyRedis.Status -eq "Running") {
  try {
    Stop-Service Redis -ErrorAction Stop
  } catch {
    Write-Warning "Could not stop the legacy Redis service."
  }
}

Write-Host "All local Redis-compatible processes are stopped."
