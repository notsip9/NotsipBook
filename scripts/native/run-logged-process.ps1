param(
  [Parameter(Mandatory = $true)]
  [string]$LaunchFile
)

$ErrorActionPreference = "Stop"

$launch = Get-Content -Raw -Path $LaunchFile | ConvertFrom-Json

if ($launch.environmentPath -and (Test-Path $launch.environmentPath)) {
  $environment = Get-Content -Raw -Path $launch.environmentPath | ConvertFrom-Json
  foreach ($property in $environment.PSObject.Properties) {
    [Environment]::SetEnvironmentVariable($property.Name, [string]$property.Value, "Process")
  }
}

$stdoutDir = Split-Path $launch.stdoutPath -Parent
$stderrDir = Split-Path $launch.stderrPath -Parent
New-Item -ItemType Directory -Force -Path $stdoutDir | Out-Null
New-Item -ItemType Directory -Force -Path $stderrDir | Out-Null

$arguments = @($launch.arguments | ForEach-Object { [string]$_ })
$child = Start-Process `
  -FilePath $launch.filePath `
  -ArgumentList $arguments `
  -WorkingDirectory $launch.workingDirectory `
  -RedirectStandardOutput $launch.stdoutPath `
  -RedirectStandardError $launch.stderrPath `
  -PassThru

@{
  wrapperPid = $PID
  childPid = $child.Id
  startedAt = (Get-Date).ToString("o")
} | ConvertTo-Json -Depth 3 | Set-Content -Path $launch.childStatePath -Encoding UTF8

$child.WaitForExit()
exit $child.ExitCode
