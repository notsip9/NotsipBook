param(
  [string]$MediaRoot = "public/storage",
  [string]$OutputDir = "backups/media"
)

$ErrorActionPreference = "Stop"

if (-not (Test-Path -LiteralPath $MediaRoot)) {
  throw "Media root not found: $MediaRoot"
}

$repoRoot = Resolve-Path -LiteralPath "." | Select-Object -ExpandProperty Path
$targetDir = Join-Path $repoRoot $OutputDir
New-Item -ItemType Directory -Force -Path $targetDir | Out-Null

$timestamp = Get-Date -Format "yyyyMMdd-HHmmss"
$targetFile = Join-Path $targetDir "notsipbook-local-media-$timestamp.zip"

Write-Host "Creating local media backup at $targetFile"
Compress-Archive -LiteralPath $MediaRoot -DestinationPath $targetFile -CompressionLevel Optimal
Write-Host "Local media backup complete: $targetFile"
