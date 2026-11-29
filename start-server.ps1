# Runs DateMate's backend on this PC and puts it on the internet through a free Cloudflare
# quick tunnel. Keep this window open; press Ctrl+C (or close it) to stop.
#   powershell -ExecutionPolicy Bypass -File .\start-server.ps1
# See TUNNEL.md.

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
