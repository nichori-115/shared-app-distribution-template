param(
    [string]$SettingsPath = (Join-Path $PSScriptRoot "settings.json")
)

$ErrorActionPreference = "Stop"
$SettingsPath = [IO.Path]::GetFullPath($SettingsPath)
$settings = Get-Content $SettingsPath -Raw | ConvertFrom-Json
if ($settings.app.name -notmatch "^[A-Za-z0-9][A-Za-z0-9._-]*$") {
    throw "app.name contains unsafe characters."
}
if ($settings.app.windowsExecutable -notmatch "^[A-Za-z0-9][A-Za-z0-9._-]*\.exe$") {
    throw "windowsExecutable must be a safe .exe filename."
}
if ($settings.paths.remoteEnvironmentFile -match "(^|[\\/])\.\.([\\/]|$)" -or
    [IO.Path]::IsPathRooted($settings.paths.remoteEnvironmentFile)) {
    throw "remoteEnvironmentFile must be a safe relative path."
}
$retryCount = [int]$settings.copy.retryCount
$retryWait = [int]$settings.copy.retryWaitSeconds
if ($retryCount -lt 0 -or $retryCount -gt 20 -or
    $retryWait -lt 0 -or $retryWait -gt 60) {
    throw "Copy retry settings are outside the supported range."
}

function Resolve-ConfiguredPath([string]$Value) {
    $expanded = [Environment]::ExpandEnvironmentVariables($Value)
    if ($expanded -match "%[^%]+%") {
        throw "Configured path contains an undefined environment variable: $Value"
    }
    if ([IO.Path]::IsPathRooted($expanded)) {
        return $expanded
    }
    return [IO.Path]::GetFullPath((Join-Path (Split-Path $SettingsPath) $expanded))
}

function Assert-Manifest([string]$Directory) {
    $manifestPath = Join-Path $Directory "manifest.json"
    if (-not (Test-Path $manifestPath)) {
        throw "Manifest was not found: $manifestPath"
    }
    $manifest = Get-Content $manifestPath -Raw | ConvertFrom-Json
    foreach ($entry in $manifest.PSObject.Properties) {
        $normalized = $entry.Name.Replace("\", "/")
        if ($normalized.StartsWith("/") -or
            $normalized -match "(^|/)\.\.(/|$)" -or
            [IO.Path]::IsPathRooted($entry.Name)) {
            throw "Manifest contains an unsafe path: $($entry.Name)"
        }
        $relativePath = $entry.Name.Replace("/", [IO.Path]::DirectorySeparatorChar)
        $file = Join-Path $Directory $relativePath
        if (-not (Test-Path $file)) {
            throw "Release file was not found: $file"
        }
        $actual = (Get-FileHash $file -Algorithm SHA256).Hash.ToLowerInvariant()
        if ($actual -ne $entry.Value) {
            throw "Release hash verification failed: $file"
        }
    }
    $actualFiles = @(Get-ChildItem $Directory -Recurse -File | Where-Object {
        $_.FullName -ne $manifestPath -and
        $_.FullName -ne (Join-Path $Directory "manifest.sha256") -and
        $_.Name -ne ".DS_Store"
    })
    if ($actualFiles.Count -ne $manifest.PSObject.Properties.Count) {
        throw "Release contains an unexpected or unlisted file: $Directory"
    }
}

$serverRoot = Resolve-ConfiguredPath $settings.paths.sharedServerRoot
$localStoreRoot = Resolve-ConfiguredPath $settings.paths.localStoreRoot
$appName = $settings.app.name
$remoteAppRoot = Join-Path $serverRoot $appName
$version = (Get-Content (Join-Path $remoteAppRoot "channels\stable.txt") -Raw).Trim()
if ($version -notmatch "^[0-9A-Za-z][0-9A-Za-z._+-]*$") {
    throw "Stable release information is invalid."
}

$remoteRelease = Join-Path $remoteAppRoot "releases\$version"
$localRoot = Join-Path $localStoreRoot $appName
$localRelease = Join-Path $localRoot "versions\$version"
$localExecutable = Join-Path $localRelease $settings.app.windowsExecutable
Assert-Manifest $remoteRelease

$localValid = $false
if (Test-Path $localExecutable) {
    try {
        Assert-Manifest $localRelease
        $localValid = $true
    } catch {
        Write-Host "The cached copy is invalid and will be installed again."
    }
}

if (-not $localValid) {
    New-Item (Split-Path $localRelease) -ItemType Directory -Force | Out-Null
    $mutexName = "Local\SharedApp-$appName-$version"
    $mutex = [System.Threading.Mutex]::new($false, $mutexName)
    $ownsMutex = $false
    try {
        try {
            $ownsMutex = $mutex.WaitOne([TimeSpan]::FromSeconds(60))
        } catch [System.Threading.AbandonedMutexException] {
            $ownsMutex = $true
        }
        if (-not $ownsMutex) {
            throw "Timed out waiting for another launcher to finish installing $appName."
        }

        $localValid = $false
        if (Test-Path $localExecutable) {
            try {
                Assert-Manifest $localRelease
                $localValid = $true
            } catch {
                $localValid = $false
            }
        }
        if (-not $localValid) {
            $temporary = "$localRelease.tmp.$PID.$([Guid]::NewGuid().ToString('N'))"
            try {
                Remove-Item $localRelease -Recurse -Force -ErrorAction SilentlyContinue
                New-Item $temporary -ItemType Directory -Force | Out-Null
                robocopy $remoteRelease $temporary /E "/R:$retryCount" "/W:$retryWait" /NFL /NDL /NJH /NJS
                if ($LASTEXITCODE -ge 8) {
                    throw "Copy failed with Robocopy exit code $LASTEXITCODE."
                }
                Assert-Manifest $temporary
                Move-Item $temporary $localRelease
            } finally {
                Remove-Item $temporary -Recurse -Force -ErrorAction SilentlyContinue
            }
        }
    } finally {
        if ($ownsMutex) {
            $mutex.ReleaseMutex()
        }
        $mutex.Dispose()
    }
}
Assert-Manifest $localRelease

New-Item $localRoot -ItemType Directory -Force | Out-Null
Set-Content (Join-Path $localRoot "current.txt") $version
$envFile = Join-Path $remoteAppRoot $settings.paths.remoteEnvironmentFile
if (-not (Test-Path $envFile)) {
    throw "Configuration was not found: $envFile"
}
$env:SHARED_APP_ENV_FILE = $envFile
$env:SHARED_APP_VERSION = $version
$env:SHARED_APP_NAME = $appName
Start-Process $localExecutable -WorkingDirectory $localRelease
