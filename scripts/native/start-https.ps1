param(
  [switch]$SkipBuild
)

. (Join-Path $PSScriptRoot "common.ps1")

$apiStartupTimeoutSeconds = 90
$walletStartupTimeoutSeconds = 60
$appStartupTimeoutSeconds = 60
$caddyStartupTimeoutSeconds = 45

function Get-LatestPathWriteTimeUtc {
  param(
    [string[]]$Paths
  )

  $latest = [datetime]::MinValue

  foreach ($path in $Paths) {
    if (-not (Test-Path $path)) {
      continue
    }

    $item = Get-Item $path
    if ($item.PSIsContainer) {
      $candidate = Get-ChildItem -Path $path -Recurse -File -ErrorAction SilentlyContinue |
        Sort-Object LastWriteTimeUtc -Descending |
        Select-Object -First 1

      if ($candidate -and $candidate.LastWriteTimeUtc -gt $latest) {
        $latest = $candidate.LastWriteTimeUtc
      }

      continue
    }

    if ($item.LastWriteTimeUtc -gt $latest) {
      $latest = $item.LastWriteTimeUtc
    }
  }

  return $latest
}

function Test-NativeBuildArtifactsFresh {
  param(
    [string]$RepoRoot
  )

  $frontendArtifact = Join-Path $RepoRoot ".next\BUILD_ID"
  $backendArtifact = Join-Path $RepoRoot "dist-backend\backend\src\index.js"
  $walletArtifact = Join-Path $RepoRoot "dist-backend\wallet-service\src\index.js"
  $workerArtifact = Join-Path $RepoRoot "dist-backend\workers\src\index.js"

  foreach ($artifact in @($frontendArtifact, $backendArtifact, $walletArtifact, $workerArtifact)) {
    if (-not (Test-Path $artifact)) {
      return $false
    }
  }

  $publicSourcePaths = @()
  $publicDir = Join-Path $RepoRoot "public"
  if (Test-Path $publicDir) {
    $publicSourcePaths = @(
      Get-ChildItem -Path $publicDir -Force -ErrorAction SilentlyContinue |
        Where-Object { $_.Name -ne "storage" } |
        Select-Object -ExpandProperty FullName
    )
  }

  $frontendSourcePaths = @(
    (Join-Path $RepoRoot "app"),
    (Join-Path $RepoRoot "components"),
    (Join-Path $RepoRoot "hooks"),
    (Join-Path $RepoRoot "lib"),
    (Join-Path $RepoRoot "next.config.mjs"),
    (Join-Path $RepoRoot "package.json"),
    (Join-Path $RepoRoot "tsconfig.json")
  ) + $publicSourcePaths

  $frontendSourcesLatest = Get-LatestPathWriteTimeUtc $frontendSourcePaths

  $backendSourcesLatest = Get-LatestPathWriteTimeUtc @(
    (Join-Path $RepoRoot "backend"),
    (Join-Path $RepoRoot "wallet-service"),
    (Join-Path $RepoRoot "workers"),
    (Join-Path $RepoRoot "prisma"),
    (Join-Path $RepoRoot "package.json"),
    (Join-Path $RepoRoot "tsconfig.backend.json")
  )

  $frontendBuiltAt = (Get-Item $frontendArtifact).LastWriteTimeUtc
  $backendBuiltAt = @(
    (Get-Item $backendArtifact).LastWriteTimeUtc
    (Get-Item $walletArtifact).LastWriteTimeUtc
    (Get-Item $workerArtifact).LastWriteTimeUtc
  ) | Sort-Object -Descending | Select-Object -First 1

  return ($frontendBuiltAt -ge $frontendSourcesLatest -and $backendBuiltAt -ge $backendSourcesLatest)
}

function Ensure-PostgresReady {
  param([string]$RepoRoot)

  try {
    Wait-ForTcpPort -TargetHost "127.0.0.1" -Port 5432 -TimeoutSeconds 3
    return
  } catch {
    $postgresService = Get-Service | Where-Object {
      $_.Name -match "^postgres" -or $_.DisplayName -match "PostgreSQL"
    } | Select-Object -First 1

    if ($postgresService -and $postgresService.Status -ne "Running") {
      Write-Host "Starting PostgreSQL service ($($postgresService.Name))..."
      Start-Service -Name $postgresService.Name
    }

    Wait-ForTcpPort -TargetHost "127.0.0.1" -Port 5432 -TimeoutSeconds 20
  }
}

function Ensure-RedisReady {
  param(
    [string]$RepoRoot,
    [string]$RedisUrl
  )

  if ([string]::IsNullOrWhiteSpace($RedisUrl)) {
    return $null
  }

  try {
    $uri = [System.Uri]$RedisUrl
  } catch {
    Write-Warning "REDIS_URL is not a valid URI. Continuing with Redis disabled for the native HTTPS runtime."
    return $null
  }

  if ($uri.Scheme -ne "redis") {
    Write-Warning "Unsupported Redis scheme '$($uri.Scheme)' in REDIS_URL. Continuing with Redis disabled for the native HTTPS runtime."
    return $null
  }

  $redisHost = if ($uri.Host) { $uri.Host } else { "127.0.0.1" }
  $port = if ($uri.Port -gt 0) { $uri.Port } else { 6379 }
  $resolvedUrl = "redis://$redisHost`:$port"

  try {
    Wait-ForTcpPort -TargetHost $redisHost -Port $port -TimeoutSeconds 3
    return $resolvedUrl
  } catch {
    if ($redisHost -in @("127.0.0.1", "localhost")) {
      $startRedisScript = Join-Path $RepoRoot "scripts\native\start-redis.ps1"
      if (Test-Path $startRedisScript) {
        Write-Host "Starting local Redis runtime..."
        try {
          $redisStartupOutput = & powershell -NoProfile -ExecutionPolicy Bypass -File $startRedisScript 2>&1
          foreach ($line in @($redisStartupOutput)) {
            Write-Host $line
          }
          if ($LASTEXITCODE -ne 0) {
            throw "The preferred local Redis runtime exited with code $LASTEXITCODE."
          }
        } catch {
          Write-Warning "Could not start the preferred local Redis runtime. Trying the legacy Redis service next."
        }

        try {
          Wait-ForTcpPort -TargetHost $redisHost -Port $port -TimeoutSeconds 20
          if ($port -eq 6380) {
            $preferredRedisProcess = Get-CimInstance Win32_Process -Filter "name = 'memurai.exe'" -ErrorAction SilentlyContinue
            if (-not $preferredRedisProcess) {
              throw "The preferred Redis runtime did not stay running on port 6380."
            }
          }
          return $resolvedUrl
        } catch {
          # Fall through to the legacy Redis service check below.
        }
      }

      try {
        Wait-ForTcpPort -TargetHost "127.0.0.1" -Port 6379 -TimeoutSeconds 3
        Write-Host "Using the available local Redis runtime on port 6379 for the native HTTPS runtime."
        return "redis://127.0.0.1:6379"
      } catch {
        # Keep looking for a managed legacy service below.
      }

      $legacyRedisService = Get-Service Redis -ErrorAction SilentlyContinue
      if ($legacyRedisService) {
        if ($legacyRedisService.Status -ne "Running") {
          try {
            Start-Service Redis -ErrorAction Stop
          } catch {
            Write-Warning "Could not start the legacy Redis service automatically."
          }
        }

        try {
          Wait-ForTcpPort -TargetHost "127.0.0.1" -Port 6379 -TimeoutSeconds 20
          Write-Host "Using the legacy Redis service on port 6379 for the native HTTPS runtime."
          return "redis://127.0.0.1:6379"
        } catch {
          # Keep the fallback warning below.
        }
      }
    }

    Write-Warning "Redis at $RedisUrl is unavailable. Continuing with Redis disabled for the native HTTPS runtime."
    return $null
  }
}

function Test-IsPlaceholderSecret {
  param(
    [AllowNull()]
    [string]$Value,
    [string[]]$Markers = @("change-me")
  )

  if ([string]::IsNullOrWhiteSpace($Value)) {
    return $true
  }

  $normalized = $Value.Trim().ToLowerInvariant()
  foreach ($marker in $Markers) {
    if ($normalized.Contains($marker.ToLowerInvariant())) {
      return $true
    }
  }

  return $false
}

function New-LocalRuntimeSecret {
  return (
    [guid]::NewGuid().ToString("N") +
    [guid]::NewGuid().ToString("N") +
    [guid]::NewGuid().ToString("N")
  )
}

$repoRoot = Get-RepoRoot
Import-DotEnvFile -Path (Join-Path $repoRoot ".env")
Remove-Item Env:NODE_ENV -ErrorAction SilentlyContinue
$paths = Get-NativeRuntimePaths -RepoRoot $repoRoot

foreach ($path in @(
  $paths.LogsDir,
  $paths.RunDir,
  $paths.CaddyStorageDir,
  $paths.MediaRootDir,
  (Split-Path $paths.ExportedCertPath -Parent)
)) {
  Ensure-Directory $path
}

Stop-NativeProcesses -ProcessStatePath $paths.ProcessStatePath -Quiet
Stop-NativePortListeners -Ports @(3000, 4000, 4100, 443)

$pnpm = (Get-Command pnpm.cmd -ErrorAction Stop).Source
$node = (Get-Command node -ErrorAction Stop).Source
Write-Host "Preparing Caddy..."
$caddy = Get-CaddyExecutable -RepoRoot $repoRoot
$runtime = Get-NativeRuntimeHosts
$startedProcesses = [System.Collections.Generic.List[object]]::new()

if ($SkipBuild) {
  if (Test-NativeBuildArtifactsFresh -RepoRoot $repoRoot) {
    Write-Host "Skipping build step and reusing the existing production bundle..."
  } else {
    Write-Host "Detected newer source changes than the saved production bundle. Rebuilding before startup..."
    $SkipBuild = $false
  }
}

if (-not $SkipBuild) {
  Write-Host "Building the production app bundle..."
  Push-Location $repoRoot
  try {
    & cmd.exe /d /c "`"$pnpm`" build:app"
    if ($LASTEXITCODE -ne 0) {
      throw "pnpm build:app failed."
    }

    & cmd.exe /d /c "`"$pnpm`" exec tsc -p tsconfig.backend.json"
    if ($LASTEXITCODE -ne 0) {
      throw "Backend compilation failed."
    }
  } finally {
    Pop-Location
  }
}

Write-Host "Checking PostgreSQL..."
Ensure-PostgresReady -RepoRoot $repoRoot

$resolvedRedisUrl = Ensure-RedisReady -RepoRoot $repoRoot -RedisUrl $env:REDIS_URL
if (-not [string]::IsNullOrWhiteSpace($resolvedRedisUrl)) {
  $env:REDIS_URL = $resolvedRedisUrl
} elseif (-not [string]::IsNullOrWhiteSpace($env:REDIS_URL)) {
  $env:REDIS_URL = " "
  $env:SOCKET_REDIS_ENABLED = "false"
}

$appUrl = $runtime.PrimaryUrl
$apiUrl = "$appUrl/api"
$allowedOrigins = ($runtime.AllowedOrigins -join ",")
$jwtSecret = if (Test-IsPlaceholderSecret -Value $env:JWT_SECRET -Markers @("change-me")) {
  Write-Host "Using a generated local JWT secret for the native HTTPS runtime..."
  New-LocalRuntimeSecret
} else {
  $env:JWT_SECRET
}
$internalServiceToken = if (Test-IsPlaceholderSecret -Value $env:INTERNAL_SERVICE_TOKEN -Markers @("change-me", "dev-notsipbook-internal-token")) {
  Write-Host "Using a generated local internal service token for the native HTTPS runtime..."
  New-LocalRuntimeSecret
} else {
  $env:INTERNAL_SERVICE_TOKEN
}
$accessTokenTtlMinutes = 30
try {
  $configuredAccessTokenTtlMinutes = [int]$env:ACCESS_TOKEN_TTL_MINUTES
  if ($configuredAccessTokenTtlMinutes -gt 0 -and $configuredAccessTokenTtlMinutes -le 60) {
    $accessTokenTtlMinutes = $configuredAccessTokenTtlMinutes
  } elseif ($configuredAccessTokenTtlMinutes -gt 60) {
    Write-Host "Clamping ACCESS_TOKEN_TTL_MINUTES to 30 for the native HTTPS runtime."
  }
} catch {
  Write-Host "Using ACCESS_TOKEN_TTL_MINUTES=30 for the native HTTPS runtime."
}
$turnSecret = $env:WEBRTC_TURN_SECRET
$turnUrls = $env:WEBRTC_TURN_URLS
if (Test-IsPlaceholderSecret -Value $turnSecret -Markers @("openrelayprojectsecret")) {
  Write-Host "Disabling placeholder TURN shared-secret settings for the native HTTPS runtime; STUN fallback will be used until real TURN credentials are configured."
  $turnSecret = ""
  if ([string]::IsNullOrWhiteSpace($env:WEBRTC_TURN_USERNAME) -or [string]::IsNullOrWhiteSpace($env:WEBRTC_TURN_CREDENTIAL)) {
    $turnUrls = ""
  }
}

try {
  $env:NODE_ENV = "production"
  $env:MEDIA_BACKEND = "local"
  $env:LOCAL_MEDIA_ROOT = "public/storage"
  $env:MEDIA_JOB_CONCURRENCY = "1"
  $env:APP_URL = $appUrl
  $env:AUTH_URL = $appUrl
  $env:API_URL = $apiUrl
  $env:APP_ORIGINS = $allowedOrigins
  $env:COOKIE_SECURE = "true"
  $env:API_HOST = "127.0.0.1"
  $env:API_PORT = "4000"
  $env:WALLET_API_HOST = "127.0.0.1"
  $env:WALLET_API_PORT = "4100"
  $env:JWT_SECRET = $jwtSecret
  $env:INTERNAL_SERVICE_TOKEN = $internalServiceToken
  $env:ACCESS_TOKEN_TTL_MINUTES = "$accessTokenTtlMinutes"
  $env:WEBRTC_TURN_SECRET = $turnSecret
  $env:WEBRTC_TURN_URLS = $turnUrls

  $apiProcess = Start-LoggedProcess `
    -FilePath $node `
    -ArgumentList @("dist-backend/backend/src/index.js") `
    -WorkingDirectory $repoRoot `
    -StdOutPath $paths.ApiOutLog `
    -StdErrPath $paths.ApiErrLog

  $startedProcesses.Add(@{ name = "api"; pid = $apiProcess.Id; childStatePath = $apiProcess.ChildStatePath }) | Out-Null
  Wait-ForTcpPort -TargetHost "127.0.0.1" -Port 4000 -TimeoutSeconds $apiStartupTimeoutSeconds

  $walletProcess = Start-LoggedProcess `
    -FilePath $node `
    -ArgumentList @("dist-backend/wallet-service/src/index.js") `
    -WorkingDirectory $repoRoot `
    -StdOutPath $paths.WalletOutLog `
    -StdErrPath $paths.WalletErrLog

  $startedProcesses.Add(@{ name = "wallet"; pid = $walletProcess.Id; childStatePath = $walletProcess.ChildStatePath }) | Out-Null
  Wait-ForTcpPort -TargetHost "127.0.0.1" -Port 4100 -TimeoutSeconds $walletStartupTimeoutSeconds

  $env:NODE_ENV = "production"
  $appProcess = Start-LoggedProcess `
    -FilePath $node `
    -ArgumentList @("node_modules/next/dist/bin/next", "start", "--hostname", "127.0.0.1", "--port", "3000") `
    -WorkingDirectory $repoRoot `
    -StdOutPath $paths.AppOutLog `
    -StdErrPath $paths.AppErrLog

  $startedProcesses.Add(@{ name = "app"; pid = $appProcess.Id; childStatePath = $appProcess.ChildStatePath }) | Out-Null
  Wait-ForTcpPort -TargetHost "127.0.0.1" -Port 3000 -TimeoutSeconds $appStartupTimeoutSeconds

  $workerProcess = Start-LoggedProcess `
    -FilePath $node `
    -ArgumentList @("dist-backend/workers/src/index.js") `
    -WorkingDirectory $repoRoot `
    -StdOutPath $paths.WorkerOutLog `
    -StdErrPath $paths.WorkerErrLog

  $startedProcesses.Add(@{ name = "worker"; pid = $workerProcess.Id; childStatePath = $workerProcess.ChildStatePath }) | Out-Null

  $env:APP_UPSTREAM = "127.0.0.1:3000"
  $env:API_UPSTREAM = "127.0.0.1:4000"
  $env:NOTSIP_CADDY_STORAGE = Convert-ToPosixPath $paths.CaddyStorageDir
  $env:NOTSIP_CADDY_CA_ROOT = Convert-ToPosixPath (Split-Path $paths.CaddyRootCertPath -Parent)
  $env:NOTSIP_MEDIA_ROOT = Convert-ToPosixPath $paths.MediaRootDir
  $env:NOTSIP_HTTP_HOSTS = ($runtime.HttpAddresses -join ", ")
  $env:NOTSIP_HTTPS_HOSTS = ($runtime.HttpsAddresses -join ", ")

  $caddyProcess = Start-LoggedProcess `
    -FilePath $caddy `
    -ArgumentList @("run", "--config", $paths.CaddyConfigPath, "--adapter", "caddyfile") `
    -WorkingDirectory $repoRoot `
    -StdOutPath $paths.CaddyOutLog `
    -StdErrPath $paths.CaddyErrLog

  $startedProcesses.Add(@{ name = "caddy"; pid = $caddyProcess.Id; childStatePath = $caddyProcess.ChildStatePath }) | Out-Null
  Wait-ForTcpPort -TargetHost "127.0.0.1" -Port 443 -TimeoutSeconds $caddyStartupTimeoutSeconds
  Wait-ForFile -Path $paths.CaddyRootCertPath -TimeoutSeconds 20
  Copy-Item $paths.CaddyRootCertPath $paths.ExportedCertPath -Force

  $processState = @{
    startedAt = (Get-Date).ToString("o")
    processes = @(
      @{
        name = "api"
        pid = $apiProcess.Id
        childStatePath = $apiProcess.ChildStatePath
        outLog = $paths.ApiOutLog
        errLog = $paths.ApiErrLog
      }
      @{
        name = "wallet"
        pid = $walletProcess.Id
        childStatePath = $walletProcess.ChildStatePath
        outLog = $paths.WalletOutLog
        errLog = $paths.WalletErrLog
      }
      @{
        name = "app"
        pid = $appProcess.Id
        childStatePath = $appProcess.ChildStatePath
        outLog = $paths.AppOutLog
        errLog = $paths.AppErrLog
      }
      @{
        name = "worker"
        pid = $workerProcess.Id
        childStatePath = $workerProcess.ChildStatePath
        outLog = $paths.WorkerOutLog
        errLog = $paths.WorkerErrLog
      }
      @{
        name = "caddy"
        pid = $caddyProcess.Id
        childStatePath = $caddyProcess.ChildStatePath
        outLog = $paths.CaddyOutLog
        errLog = $paths.CaddyErrLog
      }
    )
  }

  $runtimeInfo = @{
    startedAt = (Get-Date).ToString("o")
    primaryUrl = $runtime.PrimaryUrl
    installUrls = $runtime.PreferredClientUrls
    trustedCertPath = $paths.ExportedCertPath
    certDownloadUrls = @($runtime.HttpAddresses | ForEach-Object { "$_/local-ca.crt" })
    logs = @{
      apiOut = $paths.ApiOutLog
      apiErr = $paths.ApiErrLog
      walletOut = $paths.WalletOutLog
      walletErr = $paths.WalletErrLog
      appOut = $paths.AppOutLog
      appErr = $paths.AppErrLog
      workerOut = $paths.WorkerOutLog
      workerErr = $paths.WorkerErrLog
      caddyOut = $paths.CaddyOutLog
      caddyErr = $paths.CaddyErrLog
    }
  }

  $processState | ConvertTo-Json -Depth 5 | Set-Content -Path $paths.ProcessStatePath
  $runtimeInfo | ConvertTo-Json -Depth 5 | Set-Content -Path $paths.RuntimeInfoPath

  Write-Host ""
  Write-Host "Native HTTPS runtime is up."
  Write-Host "Open on this machine:"
  foreach ($url in $runtime.PreferredClientUrls) {
    Write-Host "  $url"
  }
  Write-Host ""
  Write-Host "Certificate file for trust/import:"
  Write-Host "  $($paths.ExportedCertPath)"
  Write-Host ""
  Write-Host "Client bootstrap URLs:"
  foreach ($url in @($runtime.HttpAddresses | ForEach-Object { "$_/local-ca.crt" })) {
    Write-Host "  $url"
  }
  Write-Host ""
  Write-Host "Logs:"
  Write-Host "  API:   $($paths.ApiOutLog)"
  Write-Host "  Wallet:$($paths.WalletOutLog)"
  Write-Host "  APP:   $($paths.AppOutLog)"
  Write-Host "  Worker:$($paths.WorkerOutLog)"
  Write-Host "  Caddy: $($paths.CaddyOutLog)"
} catch {
  Write-Host ""
  Write-Host "Native HTTPS startup failed. Check these logs for the exact cause:"
  Write-Host "  API:    $($paths.ApiErrLog)"
  Write-Host "  Wallet: $($paths.WalletErrLog)"
  Write-Host "  App:    $($paths.AppErrLog)"
  Write-Host "  Worker: $($paths.WorkerErrLog)"
  Write-Host "  Caddy:  $($paths.CaddyErrLog)"
  Write-Error $_
  $startedProcessesArray = $startedProcesses.ToArray()
  [array]::Reverse($startedProcessesArray)
  foreach ($processInfo in $startedProcessesArray) {
    if ($processInfo.childStatePath -and (Test-Path $processInfo.childStatePath)) {
      try {
        $childState = Get-Content -Raw $processInfo.childStatePath | ConvertFrom-Json
        if ($childState.childPid) {
          Stop-ProcessTree -ProcessId ([int]$childState.childPid)
        }
      } catch {
      }
    }

    if ($processInfo.pid) {
      Stop-ProcessTree -ProcessId ([int]$processInfo.pid)
    }
  }
  Remove-Item $paths.ProcessStatePath -Force -ErrorAction SilentlyContinue
  throw
}
