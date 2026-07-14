$ErrorActionPreference = "Stop"

$memurai = Get-CimInstance Win32_Process -Filter "name = 'memurai.exe'" -ErrorAction SilentlyContinue |
  Select-Object ProcessId, Name, CommandLine
$legacyRedis = Get-Service Redis -ErrorAction SilentlyContinue | Select-Object Status, Name, DisplayName

if ($legacyRedis) {
  Write-Host "Legacy Redis service:"
  $legacyRedis | Format-Table -AutoSize
}

Write-Host "Memurai process:"
if ($memurai) {
  $memurai | Format-Table -AutoSize
} else {
  Write-Host "Not running"
}
