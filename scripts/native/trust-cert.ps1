. (Join-Path $PSScriptRoot "common.ps1")

$repoRoot = Get-RepoRoot
$paths = Get-NativeRuntimePaths -RepoRoot $repoRoot

if (-not (Test-Path $paths.ExportedCertPath)) {
  throw "Certificate not found at $($paths.ExportedCertPath). Start the native HTTPS runtime first."
}

$certificate = New-Object System.Security.Cryptography.X509Certificates.X509Certificate2($paths.ExportedCertPath)
$thumbprint = $certificate.Thumbprint
$existing = Get-ChildItem Cert:\CurrentUser\Root | Where-Object { $_.Thumbprint -eq $thumbprint } | Select-Object -First 1

if (-not $existing) {
  Import-Certificate -FilePath $paths.ExportedCertPath -CertStoreLocation Cert:\CurrentUser\Root | Out-Null
}

Write-Host "Trusted local NotsipBook certificate for the current Windows user."
Write-Host "Thumbprint: $thumbprint"
