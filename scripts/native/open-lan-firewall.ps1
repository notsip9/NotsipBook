$ErrorActionPreference = "Stop"

$rules = @(
  @{ Name = "NotsipBook HTTP 80"; Port = 80 },
  @{ Name = "NotsipBook HTTPS 443"; Port = 443 },
  @{ Name = "NotsipBook Web 3000"; Port = 3000 },
  @{ Name = "NotsipBook API 4000"; Port = 4000 },
  @{ Name = "NotsipBook Wallet 4100"; Port = 4100 },
  @{ Name = "NotsipBook Expo Metro 8088"; Port = 8088 }
)

foreach ($rule in $rules) {
  $existing = Get-NetFirewallRule -DisplayName $rule.Name -ErrorAction SilentlyContinue
  if (-not $existing) {
    New-NetFirewallRule `
      -DisplayName $rule.Name `
      -Direction Inbound `
      -Protocol TCP `
      -LocalPort $rule.Port `
      -Action Allow `
      -Profile Any | Out-Null
  }
}

Write-Host "NotsipBook LAN firewall rules are ready."
