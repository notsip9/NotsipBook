param(
  [string]$DatabaseUrl = $env:DATABASE_URL,
  [string]$OutputDir = "backups/postgres",
  [string]$PgDumpPath = "pg_dump"
)

$ErrorActionPreference = "Stop"

if ([string]::IsNullOrWhiteSpace($DatabaseUrl)) {
  throw "DATABASE_URL is required. Set it in the environment or pass -DatabaseUrl."
}

$resolvedOutputDir = Resolve-Path -LiteralPath "." | Select-Object -ExpandProperty Path
$targetDir = Join-Path $resolvedOutputDir $OutputDir
New-Item -ItemType Directory -Force -Path $targetDir | Out-Null

$timestamp = Get-Date -Format "yyyyMMdd-HHmmss"
$targetFile = Join-Path $targetDir "notsipbook-postgres-$timestamp.dump"

Write-Host "Creating PostgreSQL backup at $targetFile"
& $PgDumpPath --format=custom --no-owner --no-acl --file $targetFile $DatabaseUrl

if ($LASTEXITCODE -ne 0) {
  throw "pg_dump failed with exit code $LASTEXITCODE."
}

Write-Host "PostgreSQL backup complete: $targetFile"
