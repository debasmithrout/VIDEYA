<#
.SYNOPSIS
  Fail-closed local Supabase startup & loopback-only hardening procedure for VIDEYA.

.DESCRIPTION
  Prevents unintended 0.0.0.0 / [::] LAN port exposure for local Supabase API, PostgreSQL,
  and Mailpit services across container recreation while preserving all database volumes and
  leaving unrelated Docker stacks untouched.

  - If hardened containers already exist (`HostIp: 127.0.0.1`), starts them directly with Docker
    (0 ms transient wildcard exposure) instead of letting `supabase start` reset port bindings.
  - Otherwise starts Supabase CLI without `--no-backup` (and adds temporary Windows Firewall
    non-loopback inbound block rules when elevated), immediately rebinds host ports strictly to
    127.0.0.1, verifies both Docker bindings and OS IPv4/IPv6 listeners, and stops exposed
    containers on any hardening or verification failure (fail-closed).
#>
[CmdletBinding()]
param(
  [string]$ProjectId = 'videya-local',
  [string]$WorkDir = '',
  [string]$SpecDir = '',
  [int]$KongPort = 54321,
  [int]$DbPort = 54322,
  [int]$MailpitPort = 54324,
  [string]$SupabaseExe = '',
  [int]$HealthTimeoutSeconds = 30,
  [string[]]$ExcludeServices = @()
)

$ErrorActionPreference = 'Stop'

$RepoRoot = (Resolve-Path (Join-Path $PSScriptRoot '..\..')).Path
if (-not $WorkDir) {
  $WorkDir = Join-Path $RepoRoot "tmp\videya\$ProjectId"
}
if (-not $SpecDir) {
  $SpecDir = Join-Path $RepoRoot 'tmp\videya\backups\specs'
}
$RebindScript = Join-Path $PSScriptRoot 'rebind-loopback.mjs'

$ExposedContainers = @(
  "supabase_db_$ProjectId",
  "supabase_kong_$ProjectId",
  "supabase_inbucket_$ProjectId"
)
$DependentContainers = @(
  "supabase_auth_$ProjectId",
  "supabase_rest_$ProjectId",
  "supabase_storage_$ProjectId",
  "supabase_pg_meta_$ProjectId"
)

function Stop-ExposedContainersSafely {
  Write-Warning "Fail-closed guard triggered: stopping exposed containers for $ProjectId..."
  foreach ($c in $ExposedContainers) {
    try { docker stop $c | Out-Null } catch {}
  }
}

function Test-IsAdministrator {
  try {
    $id = [Security.Principal.WindowsIdentity]::GetCurrent()
    $principal = [Security.Principal.WindowsPrincipal]$id
    return $principal.IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator)
  } catch {
    return $false
  }
}

function Assert-StrictLoopbackSockets {
  param([int[]]$Ports)

  $listeners = @(Get-NetTCPConnection -LocalPort $Ports -State Listen -ErrorAction SilentlyContinue)
  if ($listeners.Count -eq 0) {
    throw "No active TCP listeners found on hardened ports: $($Ports -join ', ')"
  }

  $badIpv4 = @($listeners | Where-Object { $_.LocalAddress -eq '0.0.0.0' })
  $badIpv6 = @($listeners | Where-Object { $_.LocalAddress -eq '::' -or $_.LocalAddress -eq '[::]' -or $_.LocalAddress -eq '::1' })
  $nonLoopback = @($listeners | Where-Object { $_.LocalAddress -ne '127.0.0.1' })

  if ($badIpv4.Count -gt 0 -or $badIpv6.Count -gt 0 -or $nonLoopback.Count -gt 0) {
    $summary = ($listeners | ForEach-Object { "$($_.LocalAddress):$($_.LocalPort)" }) -join ', '
    throw "Unsafe socket listener detected (IPv4 wildcard=$($badIpv4.Count), IPv6=$($badIpv6.Count)): $summary"
  }

  return $listeners
}

$Ports = @($KongPort, $DbPort, $MailpitPort)
$tempFwRuleName = "VIDEYA-Temp-Block-NonLoopback-$ProjectId"
$fwRuleCreated = $false

try {
  Write-Host "[1/5] Checking existing container hardening state for $ProjectId..."
  $alreadyHardened = $false
  $allExposedExist = $true
  foreach ($c in $ExposedContainers) {
    $found = (docker ps -a --filter "name=^/$c$" --format '{{.Names}}' 2>$null | Out-String).Trim()
    if ($found -ne $c) {
      $allExposedExist = $false
      break
    }
  }
  if ($allExposedExist) {
    try {
      node $RebindScript --mode verify @ExposedContainers 2>$null | Out-Null
      if ($LASTEXITCODE -eq 0) {
        $alreadyHardened = $true
      }
    } catch {
      $alreadyHardened = $false
    }
  }

  if ($alreadyHardened) {
    Write-Host '[2/5] Existing containers are already bound strictly to 127.0.0.1; starting directly via Docker (0 ms LAN exposure)...'
    $allProjectContainers = @($ExposedContainers + $DependentContainers)
    foreach ($c in $allProjectContainers) {
      $exists = docker ps -a --filter "name=^/$c$" --format '{{.Names}}'
      if ($exists -eq $c) {
        docker start $c | Out-Null
        if ($LASTEXITCODE -ne 0) {
          throw "Failed to start existing container $c"
        }
      }
    }
  } else {
    if (-not $SupabaseExe) {
      $cmd = Get-Command supabase -ErrorAction SilentlyContinue
      if ($cmd) {
        $SupabaseExe = $cmd.Source
      } else {
        $candidate = Get-ChildItem (Join-Path $env:LOCALAPPDATA 'npm-cache\_npx\*\node_modules\@supabase\cli-windows-x64\bin\supabase.exe') -ErrorAction SilentlyContinue |
          Select-Object -First 1 -ExpandProperty FullName
        $SupabaseExe = $candidate
      }
    }
    if (-not $SupabaseExe -or -not (Test-Path $SupabaseExe)) {
      throw 'Supabase CLI binary not found. Pass -SupabaseExe or install @supabase/cli on PATH.'
    }

    if (Test-IsAdministrator) {
      try {
        New-NetFirewallRule -DisplayName $tempFwRuleName `
          -Direction Inbound -Protocol TCP -LocalPort $Ports `
          -RemoteAddress '0.0.0.0/0' -Action Block -Profile Any | Out-Null
        $fwRuleCreated = $true
      } catch {
        $fwRuleCreated = $false
      }
    }

    Write-Host "[2/5] Running Supabase CLI start without --no-backup (preserving DB volumes)..."
    $supaArgs = @('start', '--workdir', $WorkDir, '--ignore-health-check')
    if ($ExcludeServices.Count -gt 0) {
      $supaArgs += @('-x', ($ExcludeServices -join ','))
    }
    & $SupabaseExe @supaArgs | Out-Null
    if ($LASTEXITCODE -ne 0) {
      throw "Supabase CLI start failed with exit code $LASTEXITCODE"
    }

    Write-Host "[3/5] Re-binding $KongPort (Kong), $DbPort (Postgres), and $MailpitPort (Mailpit) strictly to 127.0.0.1..."
    node $RebindScript --mode harden --spec-dir $SpecDir @ExposedContainers
    if ($LASTEXITCODE -ne 0) {
      throw 'rebind-loopback.mjs failed — fail-closed guard will stop exposed containers.'
    }

    $currentUser = "$env:USERDOMAIN\$env:USERNAME"
    if (Test-Path $SpecDir) {
      Get-ChildItem $SpecDir -File | ForEach-Object {
        icacls $_.FullName /inheritance:r /grant:r "${currentUser}:F" | Out-Null
      }
    }
  }

  Write-Host "[4/5] Verifying Kong Auth health on 127.0.0.1:$KongPort..."
  $healthy = $false
  $attempts = [Math]::Max(1, [Math]::Ceiling($HealthTimeoutSeconds / 2))
  for ($i = 0; $i -lt $attempts; $i++) {
    try {
      $r = Invoke-WebRequest -UseBasicParsing "http://127.0.0.1:$KongPort/auth/v1/health" -TimeoutSec 3 -ErrorAction Stop
      if ($r.StatusCode -eq 200) {
        $healthy = $true
        break
      }
    } catch {}
    Start-Sleep -Seconds 2
  }
  if (-not $healthy) {
    foreach ($dep in $DependentContainers) {
      $exists = docker ps -a --filter "name=^/$dep$" --format '{{.Names}}'
      if ($exists -eq $dep) {
        docker restart $dep | Out-Null
      }
    }
    Start-Sleep -Seconds 4
    $r = Invoke-WebRequest -UseBasicParsing "http://127.0.0.1:$KongPort/auth/v1/health" -TimeoutSec 5 -ErrorAction Stop
    if ($r.StatusCode -ne 200) {
      throw "Kong Auth health check failed on 127.0.0.1:$KongPort after hardening."
    }
  }

  Write-Host '[5/5] Verifying strict IPv4 (127.0.0.1 only) and zero IPv6/IPv4 wildcard listeners...'
  node $RebindScript --mode verify @ExposedContainers
  if ($LASTEXITCODE -ne 0) {
    throw 'Docker container HostConfig/NetworkSettings loopback verification failed.'
  }

  $verifiedListeners = Assert-StrictLoopbackSockets -Ports $Ports
  $verifiedListeners | Select-Object LocalAddress, LocalPort, State | Format-Table -AutoSize
  Write-Host "Hardened startup succeeded for $ProjectId."
} catch {
  Stop-ExposedContainersSafely
  throw
} finally {
  if ($fwRuleCreated) {
    try { Remove-NetFirewallRule -DisplayName $tempFwRuleName -ErrorAction SilentlyContinue | Out-Null } catch {}
  }
}
