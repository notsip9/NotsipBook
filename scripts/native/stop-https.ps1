. (Join-Path $PSScriptRoot "common.ps1")

$repoRoot = Get-RepoRoot
$paths = Get-NativeRuntimePaths -RepoRoot $repoRoot

Stop-NativeProcesses -ProcessStatePath $paths.ProcessStatePath
Write-Host "Native HTTPS runtime stopped."
