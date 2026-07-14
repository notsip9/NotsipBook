$ErrorActionPreference = "Stop"

. (Join-Path $PSScriptRoot "common.ps1")

$repoRoot = Get-RepoRoot
$memuraiRoot = Join-Path $env:LOCALAPPDATA "Programs\\MemuraiAdmin\\Memurai"
$memuraiExe = Join-Path $memuraiRoot "memurai.exe"
$memuraiCli = Join-Path $memuraiRoot "memurai-cli.exe"
$runtimePath = Join-Path $repoRoot ".runtime\\memurai"
$configPath = Join-Path $runtimePath "memurai.local.conf"
$dataPath = Join-Path $runtimePath "data"
$logPath = Join-Path $repoRoot "memurai.log"

if (-not (Test-Path $memuraiExe)) {
  throw "Memurai was not found at $memuraiExe. Extract or install the newer Redis-compatible runtime first."
}

New-Item -ItemType Directory -Force -Path $runtimePath | Out-Null
New-Item -ItemType Directory -Force -Path $dataPath | Out-Null
@"
bind 127.0.0.1
protected-mode yes
port 6380
dir $(Convert-ToPosixPath $dataPath)
dbfilename dump.rdb
appendonly no
logfile "$(Convert-ToPosixPath $logPath)"
"@ | Set-Content -Path $configPath -Encoding ascii

$legacyRedis = Get-Service Redis -ErrorAction SilentlyContinue
if ($legacyRedis -and $legacyRedis.Status -eq "Running") {
  try {
    Stop-Service Redis -ErrorAction Stop
  } catch {
    Write-Warning "Could not stop the legacy Redis service. Continuing because Memurai uses port 6380."
  }
}

$running = Get-CimInstance Win32_Process -Filter "name = 'memurai.exe'" -ErrorAction SilentlyContinue
if (-not $running) {
  Start-Process -FilePath $memuraiExe -ArgumentList $configPath -WindowStyle Hidden
  Start-Sleep -Seconds 3
}

Write-Host "Memurai is running on port 6380."
& $memuraiCli -p 6380 ping
