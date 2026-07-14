param(
  [Parameter(Mandatory = $true)]
  [string]$BackupFile,
  [string]$DatabaseUrl = $env:DATABASE_URL,
  [string]$PgRestorePath = "pg_restore",
  [string]$ConfirmRestore = ""
)

$ErrorActionPreference = "Stop"

if ([string]::IsNullOrWhiteSpace($DatabaseUrl)) {
  throw "DATABASE_URL is required. Set it in the environment or pass -DatabaseUrl."
}

if (-not (Test-Path -LiteralPath $BackupFile)) {
  throw "Backup file not found: $BackupFile"
}

if ($ConfirmRestore -ne "RESTORE") {
  throw "Refusing to restore without explicit confirmation. Re-run with -ConfirmRestore RESTORE."
}

Write-Host "Restoring PostgreSQL backup from $BackupFile"
& $PgRestorePath --clean --if-exists --no-owner --no-acl --dbname $DatabaseUrl $BackupFile

if ($LASTEXITCODE -ne 0) {
  throw "pg_restore failed with exit code $LASTEXITCODE."
}

Write-Host "PostgreSQL restore complete."
