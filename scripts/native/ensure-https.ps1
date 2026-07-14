param(
  [switch]$FullBuild
)

. (Join-Path $PSScriptRoot "common.ps1")

$repoRoot = Get-RepoRoot
$paths = Get-NativeRuntimePaths -RepoRoot $repoRoot

function Test-NativeHealth {
  param([string]$BaseUrl)

  if (-not $BaseUrl) {
    return $false
  }

  try {
    $response = Invoke-WebRequest -Uri "$BaseUrl/health" -UseBasicParsing -TimeoutSec 5
    return $response.StatusCode -ge 200 -and $response.StatusCode -lt 500
  } catch {
    return $false
  }
}

$candidateUrls = [System.Collections.Generic.List[string]]::new()
if (Test-Path $paths.RuntimeInfoPath) {
  try {
    $runtime = Get-Content -Raw $paths.RuntimeInfoPath | ConvertFrom-Json
    foreach ($url in @($runtime.primaryUrl) + @($runtime.installUrls)) {
      if ($url -and -not $candidateUrls.Contains([string]$url)) {
        $candidateUrls.Add([string]$url)
      }
    }
  } catch {
  }
}

$hosts = Get-NativeRuntimeHosts
foreach ($url in @($hosts.PrimaryUrl) + @($hosts.PreferredClientUrls) + @("https://localhost", "https://127.0.0.1")) {
  if ($url -and -not $candidateUrls.Contains([string]$url)) {
    $candidateUrls.Add([string]$url)
  }
}

foreach ($url in $candidateUrls) {
  if (Test-NativeHealth -BaseUrl $url) {
    Write-Host "Native HTTPS runtime is healthy at $url."
    exit 0
  }
}

Write-Host "Native HTTPS runtime is not healthy. Starting it now..."

$startScript = Join-Path $PSScriptRoot "start-https.ps1"
$startArguments = @("-NoProfile", "-ExecutionPolicy", "Bypass", "-File", $startScript)
if (-not $FullBuild) {
  $startArguments += "-SkipBuild"
}

& powershell @startArguments
exit $LASTEXITCODE
