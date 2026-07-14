$ErrorActionPreference = "Stop"

$memuraiCli = Join-Path $env:LOCALAPPDATA "Programs\\MemuraiAdmin\\Memurai\\memurai-cli.exe"
if (-not (Test-Path $memuraiCli)) {
  throw "memurai-cli.exe was not found at $memuraiCli"
}

& $memuraiCli -p 6380 ping
