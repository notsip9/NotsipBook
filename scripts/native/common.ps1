Set-StrictMode -Version Latest
$ErrorActionPreference = "Stop"

function Get-RepoRoot {
  return (Resolve-Path (Join-Path $PSScriptRoot "..\..")).Path
}

function Ensure-Directory {
  param([string]$Path)

  New-Item -ItemType Directory -Force -Path $Path | Out-Null
}

function Convert-ToPosixPath {
  param([string]$Path)

  return ([System.IO.Path]::GetFullPath($Path) -replace "\\", "/")
}

function Import-DotEnvFile {
  param([string]$Path)

  if (-not (Test-Path $Path)) {
    return
  }

  foreach ($line in Get-Content -Path $Path) {
    $trimmed = $line.Trim()
    if (-not $trimmed -or $trimmed.StartsWith("#")) {
      continue
    }

    $separatorIndex = $trimmed.IndexOf("=")
    if ($separatorIndex -le 0) {
      continue
    }

    $name = $trimmed.Substring(0, $separatorIndex).Trim()
    $value = $trimmed.Substring($separatorIndex + 1).Trim()
    if (($value.StartsWith('"') -and $value.EndsWith('"')) -or ($value.StartsWith("'") -and $value.EndsWith("'"))) {
      $value = $value.Substring(1, $value.Length - 2)
    }

    if ($name -and [string]::IsNullOrEmpty([Environment]::GetEnvironmentVariable($name, "Process"))) {
      [Environment]::SetEnvironmentVariable($name, $value, "Process")
    }
  }
}

function Quote-WindowsArgument {
  param([string]$Value)

  if ($null -eq $Value) {
    return '""'
  }

  return '"' + ($Value -replace '"', '\"') + '"'
}

function Get-NativeRuntimePaths {
  param([string]$RepoRoot)

  $logsDir = Join-Path $RepoRoot "infra\logs"
  $runDir = Join-Path $RepoRoot "infra\run"
  $caddyStorageDir = Join-Path $RepoRoot "infra\caddy\native-data"
  $mediaRootDir = Join-Path $RepoRoot "public\storage"

  return @{
    LogsDir = $logsDir
    RunDir = $runDir
    ProcessStatePath = Join-Path $runDir "native-processes.json"
    RuntimeInfoPath = Join-Path $runDir "native-runtime.json"
    CaddyStorageDir = $caddyStorageDir
    CaddyConfigPath = Join-Path $RepoRoot "infra\caddy\Caddyfile.native"
    CaddyRootCertPath = Join-Path $caddyStorageDir "pki\authorities\local\root.crt"
    ExportedCertPath = Join-Path $RepoRoot "infra\certs\notsip-local-root.crt"
    MediaRootDir = $mediaRootDir
    ApiOutLog = Join-Path $logsDir "native-api.out.log"
    ApiErrLog = Join-Path $logsDir "native-api.err.log"
    WalletOutLog = Join-Path $logsDir "native-wallet.out.log"
    WalletErrLog = Join-Path $logsDir "native-wallet.err.log"
    WorkerOutLog = Join-Path $logsDir "native-worker.out.log"
    WorkerErrLog = Join-Path $logsDir "native-worker.err.log"
    AppOutLog = Join-Path $logsDir "native-app.out.log"
    AppErrLog = Join-Path $logsDir "native-app.err.log"
    CaddyOutLog = Join-Path $logsDir "native-caddy.out.log"
    CaddyErrLog = Join-Path $logsDir "native-caddy.err.log"
  }
}

function Get-NativeRuntimeHosts {
  $computerName = ""
  if ($env:COMPUTERNAME) {
    $computerName = $env:COMPUTERNAME.Trim().ToLowerInvariant()
  }
  $ips = @()

  try {
    $ips = @(
      Get-NetIPAddress -AddressFamily IPv4 -ErrorAction Stop |
        Where-Object {
          $_.IPAddress -and
          $_.AddressState -eq "Preferred" -and
          $_.IPAddress -ne "127.0.0.1" -and
          -not $_.IPAddress.StartsWith("169.254.")
        } |
        Select-Object -ExpandProperty IPAddress -Unique
    )
  } catch {
    $ips = @()
  }

  if (-not $ips) {
    $ips = @(
      Get-CimInstance Win32_NetworkAdapterConfiguration |
        Where-Object { $_.IPEnabled } |
        ForEach-Object { $_.IPAddress } |
        Where-Object {
          $_ -is [string] -and
          $_ -match '^\d+\.\d+\.\d+\.\d+$' -and
          $_ -ne "127.0.0.1" -and
          -not $_.StartsWith("169.254.")
        } |
        Select-Object -Unique
    )
  }

  $httpsAddresses = [System.Collections.Generic.List[string]]::new()
  $httpAddresses = [System.Collections.Generic.List[string]]::new()
  $preferredClientUrls = [System.Collections.Generic.List[string]]::new()

  foreach ($url in @("https://localhost", "https://127.0.0.1")) {
    if (-not $httpsAddresses.Contains($url)) {
      $httpsAddresses.Add($url)
    }
  }

  foreach ($url in @("http://localhost", "http://127.0.0.1")) {
    if (-not $httpAddresses.Contains($url)) {
      $httpAddresses.Add($url)
    }
  }

  if ($computerName) {
    foreach ($hostName in @($computerName, "$computerName.local")) {
      $httpsUrl = "https://$hostName"
      $httpUrl = "http://$hostName"
      if (-not $httpsAddresses.Contains($httpsUrl)) {
        $httpsAddresses.Add($httpsUrl)
      }
      if (-not $httpAddresses.Contains($httpUrl)) {
        $httpAddresses.Add($httpUrl)
      }
    }

    $preferredClientUrls.Add("https://$computerName")
  }

  foreach ($ip in $ips) {
    $httpsUrl = "https://$ip"
    $httpUrl = "http://$ip"
    if (-not $httpsAddresses.Contains($httpsUrl)) {
      $httpsAddresses.Add($httpsUrl)
    }
    if (-not $httpAddresses.Contains($httpUrl)) {
      $httpAddresses.Add($httpUrl)
    }
    if (-not $preferredClientUrls.Contains($httpsUrl)) {
      $preferredClientUrls.Add($httpsUrl)
    }
  }

  if ($preferredClientUrls.Count -eq 0) {
    $preferredClientUrls.Add("https://localhost")
  }

  $primaryHost = if ($computerName) { $computerName } elseif ($ips) { $ips[0] } else { "localhost" }
  $allowedOrigins = @($httpsAddresses) + @("http://localhost:3000", "http://localhost", "http://127.0.0.1")

  return @{
    PrimaryHost = $primaryHost
    PrimaryUrl = "https://$primaryHost"
    HttpsAddresses = @($httpsAddresses)
    HttpAddresses = @($httpAddresses)
    PreferredClientUrls = @($preferredClientUrls)
    AllowedOrigins = @($allowedOrigins | Select-Object -Unique)
  }
}

function Get-CaddyExecutable {
  param([string]$RepoRoot)

  $existingCaddy = Get-Command caddy -ErrorAction SilentlyContinue
  if ($existingCaddy) {
    return $existingCaddy.Source
  }

  $toolsDir = Join-Path $RepoRoot "tools\caddy"
  $caddyExe = Join-Path $toolsDir "caddy.exe"
  if (Test-Path $caddyExe) {
    return $caddyExe
  }

  Ensure-Directory $toolsDir

  $arch = switch ([System.Runtime.InteropServices.RuntimeInformation]::OSArchitecture.ToString().ToLowerInvariant()) {
    "arm64" { "arm64" }
    default { "amd64" }
  }

  $headers = @{
    "Accept" = "application/vnd.github+json"
    "User-Agent" = "NotsipBook-native-runtime"
  }

  $release = Invoke-RestMethod -Uri "https://api.github.com/repos/caddyserver/caddy/releases/latest" -Headers $headers
  $asset = $release.assets |
    Where-Object { $_.name -match "^caddy_.*_windows_${arch}\.zip$" } |
    Select-Object -First 1

  if (-not $asset) {
    throw "Could not find a Windows Caddy download for architecture '$arch'."
  }

  $zipPath = Join-Path $toolsDir $asset.name
  $zipInfo = Get-Item $zipPath -ErrorAction SilentlyContinue
  if ($zipInfo -and $zipInfo.Length -le 0) {
    Remove-Item $zipPath -Force
  }

  if (-not (Test-Path $zipPath)) {
    $curl = Get-Command curl.exe -ErrorAction SilentlyContinue
    if ($curl) {
      & $curl.Source `
        -L `
        --fail `
        --silent `
        --show-error `
        --ssl-no-revoke `
        -H "User-Agent: NotsipBook-native-runtime" `
        $asset.browser_download_url `
        -o $zipPath

      if ($LASTEXITCODE -ne 0) {
        throw "curl.exe failed to download Caddy from $($asset.browser_download_url)."
      }
    } else {
      Invoke-WebRequest -Uri $asset.browser_download_url -Headers @{ "User-Agent" = "NotsipBook-native-runtime" } -OutFile $zipPath
    }
  }

  try {
    Expand-Archive -Path $zipPath -DestinationPath $toolsDir -Force
  } finally {
    if (Test-Path $zipPath) {
      Remove-Item $zipPath -Force
    }
  }

  if (-not (Test-Path $caddyExe)) {
    throw "Caddy was downloaded but caddy.exe was not found in $toolsDir."
  }

  return $caddyExe
}

function Start-LoggedProcess {
  param(
    [string]$FilePath,
    [string[]]$ArgumentList,
    [string]$WorkingDirectory,
    [string]$StdOutPath,
    [string]$StdErrPath
  )

  foreach ($path in @($StdOutPath, $StdErrPath)) {
    if (Test-Path $path) {
      Remove-Item $path -Force
    }
  }

  $logsDir = Split-Path $StdOutPath -Parent
  $infraDir = Split-Path $logsDir -Parent
  $runDir = Join-Path $infraDir "run"
  Ensure-Directory $runDir

  $processName = [System.IO.Path]::GetFileNameWithoutExtension($StdOutPath) -replace "\.out$", ""
  $environmentPath = Join-Path $runDir "$processName.env.json"
  $launchPath = Join-Path $runDir "$processName.launch.json"
  $childStatePath = Join-Path $runDir "$processName.child.json"

  Remove-Item $environmentPath, $launchPath, $childStatePath -Force -ErrorAction SilentlyContinue

  $environment = @{}
  foreach ($key in [Environment]::GetEnvironmentVariables("Process").Keys) {
    $environment[$key] = [Environment]::GetEnvironmentVariable([string]$key, "Process")
  }

  $environment | ConvertTo-Json -Depth 3 | Set-Content -Path $environmentPath -Encoding UTF8
  @{
    filePath = $FilePath
    arguments = @($ArgumentList)
    workingDirectory = $WorkingDirectory
    stdoutPath = $StdOutPath
    stderrPath = $StdErrPath
    environmentPath = $environmentPath
    childStatePath = $childStatePath
  } | ConvertTo-Json -Depth 5 | Set-Content -Path $launchPath -Encoding UTF8

  $powershell = (Get-Command powershell.exe -ErrorAction Stop).Source
  $runnerPath = Join-Path $PSScriptRoot "run-logged-process.ps1"
  $commandLine = "$(Quote-WindowsArgument $powershell) -NoProfile -ExecutionPolicy Bypass -WindowStyle Hidden -File $(Quote-WindowsArgument $runnerPath) -LaunchFile $(Quote-WindowsArgument $launchPath)"
  $result = ([wmiclass]"Win32_Process").Create($commandLine, $WorkingDirectory, $null)
  if ($result.ReturnValue -ne 0) {
    throw "Failed to start $FilePath via the native process launcher. Win32_Process returned $($result.ReturnValue)."
  }

  return [pscustomobject]@{
    Id = [int]$result.ProcessId
    ChildStatePath = $childStatePath
  }
}

function Wait-ForTcpPort {
  param(
    [string]$TargetHost,
    [int]$Port,
    [int]$TimeoutSeconds = 30
  )

  $deadline = (Get-Date).AddSeconds($TimeoutSeconds)
  while ((Get-Date) -lt $deadline) {
    $client = New-Object System.Net.Sockets.TcpClient
    try {
      $connectTask = $client.ConnectAsync($TargetHost, $Port)
      if ($connectTask.Wait(1000) -and $client.Connected) {
        return
      }
    } catch {
    } finally {
      $client.Close()
    }

    Start-Sleep -Milliseconds 500
  }

  throw "Timed out waiting for $TargetHost`:$Port."
}

function Wait-ForFile {
  param(
    [string]$Path,
    [int]$TimeoutSeconds = 20
  )

  $deadline = (Get-Date).AddSeconds($TimeoutSeconds)
  while ((Get-Date) -lt $deadline) {
    if (Test-Path $Path) {
      return
    }

    Start-Sleep -Milliseconds 500
  }

  throw "Timed out waiting for file '$Path'."
}

function Stop-NativeProcesses {
  param(
    [string]$ProcessStatePath,
    [switch]$Quiet
  )

  if (-not (Test-Path $ProcessStatePath)) {
    return
  }

  $state = Get-Content -Raw $ProcessStatePath | ConvertFrom-Json
  $entries = @($state.processes)
  [array]::Reverse($entries)

  foreach ($entry in $entries) {
    $childStatePathProperty = $entry.PSObject.Properties["childStatePath"]
    $childStatePath = if ($childStatePathProperty) { [string]$childStatePathProperty.Value } else { $null }

    if ($childStatePath -and (Test-Path $childStatePath)) {
      try {
        $childState = Get-Content -Raw $childStatePath | ConvertFrom-Json
        if ($childState.childPid) {
          if (-not $Quiet) {
            Write-Host "Stopping $($entry.name) child process (PID $($childState.childPid))..."
          }
          Stop-ProcessTree -ProcessId ([int]$childState.childPid)
        }
      } catch {
      }
    }

    if ($entry.pid) {
      if (-not $Quiet) {
        Write-Host "Stopping $($entry.name) (PID $($entry.pid))..."
      }
      Stop-ProcessTree -ProcessId ([int]$entry.pid)
    }
  }

  Remove-Item $ProcessStatePath -Force -ErrorAction SilentlyContinue
}

function Stop-ProcessTree {
  param([int]$ProcessId)

  $children = Get-CimInstance Win32_Process -ErrorAction SilentlyContinue |
    Where-Object { $_.ParentProcessId -eq $ProcessId }

  foreach ($child in @($children)) {
    Stop-ProcessTree -ProcessId ([int]$child.ProcessId)
  }

  Stop-Process -Id $ProcessId -Force -ErrorAction SilentlyContinue
}

function Stop-NativePortListeners {
  param(
    [int[]]$Ports,
    [string[]]$AllowedProcessNames = @("node", "caddy")
  )

  foreach ($port in $Ports) {
    $connections = Get-NetTCPConnection -State Listen -LocalPort $port -ErrorAction SilentlyContinue
    foreach ($connection in @($connections | Select-Object -Property OwningProcess -Unique)) {
      if (-not $connection.OwningProcess) {
        continue
      }

      $process = Get-Process -Id ([int]$connection.OwningProcess) -ErrorAction SilentlyContinue
      if (-not $process) {
        continue
      }

      if ($AllowedProcessNames -contains $process.ProcessName.ToLowerInvariant()) {
        Stop-Process -Id $process.Id -Force -ErrorAction SilentlyContinue
      }
    }
  }
}
