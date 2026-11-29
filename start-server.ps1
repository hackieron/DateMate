# Runs DateMate's backend on this PC and puts it on the internet through a free Cloudflare
# quick tunnel. Keep this window open; press Ctrl+C (or close it) to stop.
#   powershell -ExecutionPolicy Bypass -File .\start-server.ps1
#
# Add -BuildApk to also build an Android APK on this PC that starts with the new tunnel address:
#   .\start-server.ps1 -BuildApk                              # for the x86_64 emulator
#   .\start-server.ps1 -BuildApk -Arch arm64-v8a              # for a phone
#   .\start-server.ps1 -BuildApk -Install                     # build, then install on the emulator/phone
# See TUNNEL.md.

param(
    [switch]$BuildApk,
    # The web app (http://localhost:8081) starts too unless you pass -NoWeb.
    [switch]$NoWeb,
    [ValidateSet('x86_64', 'arm64-v8a')][string]$Arch = 'x86_64',
    [switch]$Install,
    # ninja 1.12+ gets past the Windows 260-character path limit; the Android SDK's 1.10 doesn't.
    [string]$Ninja = 'C:\dev\tools\ninja\ninja.exe',
    # Used internally: the build window runs this script with the tunnel address to only build.
    [string]$BuildForUrl
)

$ErrorActionPreference = 'Stop'
$root = $PSScriptRoot
$api = Join-Path $root 'api'
$compose = Join-Path $root 'infra\docker-compose.yml'
$cloudflared = 'C:\Program Files (x86)\cloudflared\cloudflared.exe'
# Inside the git-ignored map data folder (avoids Windows short temp paths like MYPC~1).
$log = Join-Path $root 'infra\osm\data\tunnel.log'

function Test-PortInUse([int]$port) {
    [bool](Get-NetTCPConnection -State Listen -LocalPort $port -ErrorAction SilentlyContinue)
}

# Builds a release APK (signed with the debug key, for testing) with $serverUrl as its default server.
function Build-DateMateApk([string]$serverUrl) {
    $mobile = Join-Path $root 'mobile'
    $android = Join-Path $mobile 'android'
    if (-not (Test-Path -LiteralPath $Ninja)) { throw "ninja not found at $Ninja. Download ninja-win.zip from https://github.com/ninja-build/ninja/releases and extract it there." }

    $keyLine = Select-String -LiteralPath (Join-Path $api '.env') -Pattern '^REVERB_APP_KEY=(.+)$' | Select-Object -First 1
    if (-not $keyLine) { throw 'REVERB_APP_KEY is missing from api\.env.' }

    # Applies app.json changes to the native project. Prebuild also rewrites package.json's
    # scripts, so that file is put back afterwards.
    $packageJson = Join-Path $mobile 'package.json'
    $original = [IO.File]::ReadAllBytes($packageJson)
    Push-Location $mobile
    try {
        & npx.cmd expo prebuild -p android --no-install
        if ($LASTEXITCODE -ne 0) { throw 'expo prebuild failed.' }
    } finally {
        [IO.File]::WriteAllBytes($packageJson, $original)
        Pop-Location
    }

    # Tell the app's native build to use the newer ninja (android/ is generated, so re-add if missing).
    $gradleFile = Join-Path $android 'app\build.gradle'
    $gradle = [IO.File]::ReadAllText($gradleFile)
    if ($gradle -notmatch 'ninjaPath') {
        $snippet = @'
defaultConfig {
        if (findProperty('ninjaPath')) {
            externalNativeBuild { cmake { arguments "-DCMAKE_MAKE_PROGRAM=${findProperty('ninjaPath')}" } }
        }
'@
        if ($gradle -notmatch 'defaultConfig \{') { throw "Couldn't find defaultConfig in $gradleFile." }
        [IO.File]::WriteAllText($gradleFile, ([regex]'defaultConfig \{').Replace($gradle, { $snippet }, 1))
    }

    # A temp folder with a plain path: Java fails with "Unable to establish loopback connection" otherwise.
    $temp = Join-Path $android '.tmp'
    New-Item -ItemType Directory -Force -Path $temp | Out-Null

    $vars = @{
        TEMP = $temp
        TMP = $temp
        JAVA_TOOL_OPTIONS = "-Djdk.net.unixdomain.tmpdir=$temp"
        EXPO_PUBLIC_API_URL = $serverUrl
        EXPO_PUBLIC_REVERB_KEY = $keyLine.Matches[0].Groups[1].Value.Trim().Trim('"')
        NODE_ENV = 'production'
    }
    $before = @{}
    foreach ($name in $vars.Keys) {
        $before[$name] = [Environment]::GetEnvironmentVariable($name)
        [Environment]::SetEnvironmentVariable($name, $vars[$name])
    }

    # Gradle and Metro don't notice that only the server address changed, so drop the old
    # JavaScript bundle and Metro's cache. Otherwise the APK keeps the previous address.
    foreach ($stale in @((Join-Path $android 'app\build\generated\assets'), (Join-Path $temp 'metro-cache'))) {
        if (Test-Path -LiteralPath $stale) { Remove-Item -LiteralPath $stale -Recurse -Force }
    }

    Push-Location $android
    try {
        & .\gradlew.bat assembleRelease "-PreactNativeArchitectures=$Arch" "-PninjaPath=$($Ninja.Replace('\', '/'))"
        if ($LASTEXITCODE -ne 0) { throw 'The Gradle build failed. See "What went wrong" above.' }
    } finally {
        Pop-Location
        foreach ($name in $before.Keys) { [Environment]::SetEnvironmentVariable($name, $before[$name]) }
    }

    $built = Join-Path $android 'app\build\outputs\apk\release\app-release.apk'
    $apk = Join-Path $android "app\build\outputs\apk\release\DateMate-$Arch.apk"
    Copy-Item -LiteralPath $built -Destination $apk -Force
    Write-Host ''
    Write-Host '  APK ready:' -ForegroundColor Green
    Write-Host "  $apk" -ForegroundColor Yellow

    if ($Install) {
        & adb install -r $apk
        if ($LASTEXITCODE -ne 0) {
            Write-Host '  Install failed. If it says INSTALL_FAILED_UPDATE_INCOMPATIBLE, run "adb uninstall com.datemate.app"' -ForegroundColor DarkYellow
            Write-Host '  (this deletes the app''s saved login and settings), then install the APK again.' -ForegroundColor DarkYellow
        }
    }
}

# The build window: build, report, and stop here without starting any servers.
if ($BuildForUrl) {
    $Host.UI.RawUI.WindowTitle = "DateMate APK build ($Arch)"
    Write-Host "Building the APK ($Arch) for $BuildForUrl. This can take several minutes..." -ForegroundColor Cyan
    try {
        Build-DateMateApk $BuildForUrl
    } catch {
        Write-Host "  APK build failed: $($_.Exception.Message)" -ForegroundColor Red
    }
    # return, not exit: exit would close the window before you can read it.
    return
}

$started = @()

try {
    Write-Host '1/4 Starting database, Redis, routing and the tunnel proxy (Docker)...' -ForegroundColor Cyan
    docker compose -f $compose --profile routing --profile tunnel up -d postgres redis osrm tunnel-proxy | Out-Null

    Write-Host '2/4 Starting the API, live updates and background worker...' -ForegroundColor Cyan
    # Hide error details from the public while the tunnel is open (overrides .env for these processes only).
    $env:APP_DEBUG = 'false'
    if (Test-PortInUse 8000) {
        Write-Host '  API already running on port 8000; using it.' -ForegroundColor DarkGray
    } else {
        $started += Start-Process php -ArgumentList 'artisan', 'serve', '--host=127.0.0.1', '--port=8000' -WorkingDirectory $api -PassThru -WindowStyle Minimized
    }
    if (Test-PortInUse 8080) {
        Write-Host '  Live updates already running on port 8080; using them.' -ForegroundColor DarkGray
    } else {
        $started += Start-Process php -ArgumentList 'artisan', 'reverb:start', '--host=0.0.0.0', '--port=8080' -WorkingDirectory $api -PassThru -WindowStyle Minimized
    }
    $started += Start-Process php -ArgumentList 'artisan', 'queue:work', '--sleep=3' -WorkingDirectory $api -PassThru -WindowStyle Minimized

    if (-not $NoWeb) {
        if (Test-PortInUse 8081) {
            Write-Host '  Web app already running on port 8081; using it.' -ForegroundColor DarkGray
        } else {
            # cmd /k keeps the window open if the web server crashes, so the error can be read.
            $started += Start-Process cmd.exe -ArgumentList '/k', 'title DateMate web && npm run web -- --port 8081' -WorkingDirectory (Join-Path $root 'mobile') -PassThru -WindowStyle Minimized
            for ($i = 0; $i -lt 30 -and -not (Test-PortInUse 8081); $i++) { Start-Sleep -Seconds 2 }
        }
        if (Test-PortInUse 8081) {
            Write-Host '  Web app (this PC only): http://localhost:8081' -ForegroundColor Green
        } else {
            Write-Host '  The web app is not answering on port 8081 yet. Check the "DateMate web" window.' -ForegroundColor DarkYellow
        }
    }

    Write-Host '3/4 Opening the Cloudflare tunnel...' -ForegroundColor Cyan
    New-Item -ItemType Directory -Force -Path (Split-Path -LiteralPath $log) | Out-Null
    if (Test-Path -LiteralPath $log) { Remove-Item -LiteralPath $log -Force }
    $started += Start-Process $cloudflared -ArgumentList 'tunnel', '--no-autoupdate', '--url', 'http://127.0.0.1:8888', '--logfile', "`"$log`"" -PassThru -WindowStyle Minimized

    $url = $null
    for ($i = 0; $i -lt 30 -and -not $url; $i++) {
        Start-Sleep -Seconds 2
        if (Test-Path -LiteralPath $log) {
            $m = Select-String -LiteralPath $log -Pattern 'https://[a-z0-9-]+\.trycloudflare\.com' | Select-Object -First 1
            if ($m) { $url = $m.Matches[0].Value }
        }
    }
    if (-not $url) { throw "The tunnel didn't start. Details: $log" }

    Write-Host '4/4 Checking it works from the internet...' -ForegroundColor Cyan
    $ok = $false
    for ($i = 0; $i -lt 6 -and -not $ok; $i++) {
        Start-Sleep -Seconds 3
        try { $ok = (Invoke-RestMethod "$url/api/ping" -TimeoutSec 15).app -eq 'datemate' } catch {}
    }

    Write-Host ''
    Write-Host '  DateMate is online at:' -ForegroundColor Green
    Write-Host "  $url" -ForegroundColor Yellow
    if (-not $ok) { Write-Host '  (Not answering yet; give it a minute, then open the address + /api/ping.)' -ForegroundColor DarkYellow }
    Write-Host ''
    Write-Host '  In the app: Server: ... > Change > paste this address > Check & save.'
    Write-Host '  This address changes every time you restart this script.'
    Write-Host '  Keep this window open. Press Ctrl+C to stop.'
    Set-Clipboard -Value $url
    Write-Host '  (Copied to your clipboard.)' -ForegroundColor DarkGray

    if ($BuildApk) {
        # A separate window shows the build's progress and stays open when it ends. This one keeps
        # serving, and it doesn't stop the build window when you press Ctrl+C.
        $buildArgs = @(
            '-NoExit', '-NoProfile', '-ExecutionPolicy', 'Bypass',
            '-File', "`"$PSCommandPath`"", '-BuildForUrl', $url, '-Arch', $Arch, '-Ninja', "`"$Ninja`""
        )
        if ($Install) { $buildArgs += '-Install' }
        # A problem opening the window must not take the server down.
        try {
            Start-Process powershell.exe -ArgumentList $buildArgs -WorkingDirectory $root
            Write-Host ''
            Write-Host "  The APK build ($Arch) is running in a new window." -ForegroundColor Cyan
        } catch {
            Write-Host "  Couldn't open the build window: $($_.Exception.Message)" -ForegroundColor Red
        }
    }

    while ($true) { Start-Sleep -Seconds 5 }
}
finally {
    Write-Host 'Stopping...' -ForegroundColor Cyan
    foreach ($p in $started) {
        if ($p -and -not $p.HasExited) {
            # /T also stops child processes (php artisan serve starts PHP workers).
            & taskkill /PID $p.Id /T /F 2>$null | Out-Null
        }
    }
    docker compose -f $compose stop tunnel-proxy 2>$null | Out-Null
}
