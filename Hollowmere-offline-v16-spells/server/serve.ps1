# Starts the offline version of Hollowmere: a tiny local web server, and the game in a window of its own.
# Serves only the "game" folder, only to this computer.
#   (nothing)  checks everything where errors can be read, then starts itself again with no window (-Serve)
#   -Serve     the server itself. It stops by itself about a minute after the game is closed
#   -Show      for trouble: the server in this window, until the window is closed
# Plain ASCII and Windows PowerShell 5.1 syntax on purpose: that is what every Windows 10 and 11 has.
param([switch]$Serve, [switch]$Show, [switch]$NoBrowser, [int]$AfterClose = 60)
$ErrorActionPreference = 'Stop'
$ProgressPreference = 'SilentlyContinue'

# DO NOT CHANGE THE PORT. The browser keeps the save under this exact address,
# so another port would look like an empty save.
$port = 8746
$url = "http://localhost:$port/"

$onWindows = $env:OS -eq 'Windows_NT'
$rootFull = [System.IO.Path]::GetFullPath((Join-Path (Split-Path -Parent $PSScriptRoot) 'game')) + [System.IO.Path]::DirectorySeparatorChar
$mine = [System.IO.File]::ReadAllText($rootFull + 'version.json') | ConvertFrom-Json

function Find-Edge {
  foreach ($k in 'HKCU:', 'HKLM:') {
    try {
      $p = (Get-Item "$k\SOFTWARE\Microsoft\Windows\CurrentVersion\App Paths\msedge.exe").GetValue('')
      if ($p) { $p = $p.Trim('"'); if (Test-Path -LiteralPath $p) { return $p } }
    } catch { }
  }
  foreach ($d in ${env:ProgramFiles(x86)}, $env:ProgramFiles, $env:LOCALAPPDATA) {
    if ($d) { $p = "$d\Microsoft\Edge\Application\msedge.exe"; if (Test-Path -LiteralPath $p) { return $p } }
  }
  return $null
}
function Open-Game {
  if ($NoBrowser) { return }
  # Always Edge, and always the usual Edge profile: anything else has its own, separate saves.
  # --app gives the game a window of its own, with no tabs and its own taskbar button.
  try {
    $edge = Find-Edge
    if ($edge) { Start-Process -FilePath $edge -ArgumentList "--app=$url"; return }
  } catch { }
  try { Start-Process "microsoft-edge:$url" }
  catch { Write-Host "  Edge didn't open by itself. Open Edge and go to $url"; Start-Sleep -Seconds 15 }
}
# the version of Hollowmere that answers at our address, or nothing
function Get-Running {
  try {
    $j = (Invoke-WebRequest -Uri ($url + 'version.json') -UseBasicParsing -TimeoutSec 5).Content | ConvertFrom-Json
    if ($j.app -eq 'hollowmere-offline') { return $j }
  } catch { }
  return $null
}

function Get-Number($v) { return [int](([string]$v) -replace '\D.*$', '') }
function New-Listener { $l = New-Object System.Net.HttpListener; $l.Prefixes.Add($url); $l.Start(); return $l }

if (-not $Serve) {
  Write-Host ''
  Write-Host "  Starting Hollowmere, version $($mine.version)..."
}
$listener = $null
$asked = $false
while (-not $listener) {
  try { $listener = New-Listener }
  catch {
    $why = $_.Exception.Message
    if ($Serve) { exit 1 }
    $other = Get-Running   # who has the address? Perhaps Hollowmere itself, from before
    if (-not $other -and $asked) { Start-Sleep -Milliseconds 500; try { $listener = New-Listener } catch { } ; if ($listener) { break }; $other = Get-Running }
    if (-not $other) {
      Write-Host ''
      Write-Host "  Hollowmere couldn't start, because it can't use its address, $url"
      Write-Host '  Most likely another program is using it. Restarting the computer usually frees it.'
      Write-Host '  Your save is safe. The game does not move to another address, because the save'
      Write-Host '  belongs to this one and would seem to be gone.'
      Write-Host ''
      Write-Host "  What Windows said: $why"
      exit 1
    }
    if (-not $asked -and -not $Show -and $other.version -eq $mine.version) {
      Write-Host '  It is already running. Opening its window.'
      Open-Game
      Start-Sleep -Seconds 1
      exit 0
    }
    if (-not $asked -and (Get-Number $other.version) -gt (Get-Number $mine.version)) {
      Write-Host "  A newer version, $($other.version), is running, so that one opens instead."
      Write-Host '  This folder holds an old version. You can delete it.'
      Open-Game
      Start-Sleep -Seconds 6
      exit 0
    }
    if (-not $asked) {
      # an older one: ask it to stop. Versions 1 and 2 can't, their black window has to be closed by hand
      $asked = $true
      try { Invoke-WebRequest -Uri ($url + '_stop') -Method Post -Body 'stop' -Headers @{ 'X-Hollowmere' = 'stop' } -UseBasicParsing -TimeoutSec 5 | Out-Null }
      catch {
        Write-Host ''
        Write-Host "  Version $($other.version) of Hollowmere is still running."
        Write-Host '  Please close its black window (it may be behind other windows or on the taskbar).'
        Write-Host '  This version then starts by itself. Your save is safe.'
      }
    }
    Start-Sleep -Milliseconds 700
  }
}

if (-not $Serve -and -not $Show) {
  # The address is free. Hand over to a server without a window, and stay here until it answers.
  $listener.Close()
  $child = $null
  try {
    # its working folder is elsewhere, so this folder can be moved or deleted
    $how = @{ PassThru = $true; WorkingDirectory = [System.IO.Path]::GetTempPath(); ArgumentList = "-NoProfile -ExecutionPolicy Bypass -File `"$PSCommandPath`" -Serve -AfterClose $AfterClose" }
    if ($onWindows) { $how.FilePath = Join-Path $PSHOME 'powershell.exe'; $how.WindowStyle = 'Hidden' } else { $how.FilePath = 'pwsh' }
    $child = Start-Process @how
    $until = (Get-Date).AddSeconds(20)
    while ((Get-Date) -lt $until -and -not $child.HasExited) {
      Start-Sleep -Milliseconds 600
      if (Get-Running) {
        Open-Game
        Write-Host '  The game is opening in its own window.'
        Start-Sleep -Seconds 1
        exit 0
      }
    }
  } catch { Write-Host "  What Windows said: $($_.Exception.Message)" }
  # That didn't work, so run it right here instead, in plain sight.
  Write-Host "  The game couldn't start without a window, so this one stays."
  if ($child -and -not $child.HasExited) { try { $child.Kill(); $child.WaitForExit(3000) | Out-Null } catch { } }
  $listener = New-Listener
  $Show = $true
}

if ($Show) {
  try { $Host.UI.RawUI.WindowTitle = 'Hollowmere is running (close to stop)' } catch { }
  Write-Host ''
  Write-Host "  Hollowmere, version $($mine.version) ($($mine.date))"
  Write-Host "  Running at $url"
  Write-Host ''
  Write-Host '  Keep this window open while you play. Close it when you are done.'
  Open-Game
}

# How long to go on without a word from the game, in seconds. The page says "still playing" every 10 seconds, or once a
# minute in the background, and "closed" when it closes. A sleeping computer doesn't count: only waiting time is added up.
$firstWait = 600       # after starting, and after any other request
$noWord = 6 * 3600     # playing, then silence: the browser crashed, or put the page to sleep behind other windows
$left = $firstWait

$types = @{ '.html'='text/html; charset=utf-8'; '.js'='text/javascript; charset=utf-8'; '.css'='text/css; charset=utf-8'; '.json'='application/json; charset=utf-8'; '.png'='image/png'; '.ico'='image/x-icon'; '.jpg'='image/jpeg'; '.webp'='image/webp'; '.svg'='image/svg+xml'; '.glb'='model/gltf-binary'; '.gltf'='model/gltf+json'; '.bin'='application/octet-stream'; '.woff2'='font/woff2'; '.txt'='text/plain; charset=utf-8' }
$alive = [System.Text.Encoding]::UTF8.GetBytes('{"version":"' + $mine.version + '"}')
$go = $true
while ($go) {
  $wait = $listener.GetContextAsync()
  while (-not $wait.Wait(5000)) { $left -= 5; if ($left -le 0 -and -not $Show) { $go = $false; break } }
  if (-not $go) { break }
  $ctx = $wait.Result
  $res = $ctx.Response
  $what = $ctx.Request.Url.AbsolutePath
  try {
    if (-not $ctx.Request.IsLocal) { $res.StatusCode = 403 }
    elseif ($what -eq '/_alive') { $left = $noWord; $res.ContentType = 'application/json'; $res.Headers.Add('Cache-Control', 'no-store'); $res.ContentLength64 = $alive.Length; $res.OutputStream.Write($alive, 0, $alive.Length) }
    elseif ($what -eq '/_bye') { $left = $AfterClose; $res.StatusCode = 204 }
    elseif ($what -eq '/_stop' -and $ctx.Request.HttpMethod -eq 'POST' -and $ctx.Request.Headers['X-Hollowmere'] -eq 'stop') { $go = $false; $res.StatusCode = 204 }
    elseif ($ctx.Request.HttpMethod -ne 'GET' -and $ctx.Request.HttpMethod -ne 'HEAD') { $res.StatusCode = 405 }
    else {
      if ($left -lt $firstWait) { $left = $firstWait }
      $rel = [Uri]::UnescapeDataString($what).TrimStart('/')
      $path = [System.IO.Path]::GetFullPath((Join-Path $rootFull $rel))
      if ($path.StartsWith($rootFull) -and [System.IO.Directory]::Exists($path)) {
        if ($rel -ne '' -and -not $rel.EndsWith('/')) { $res.Redirect('/' + $rel + '/'); continue }
        $path = [System.IO.Path]::Combine($path, 'index.html')
      }
      if ($path.StartsWith($rootFull) -and [System.IO.File]::Exists($path)) {
        $bytes = [System.IO.File]::ReadAllBytes($path)
        $ext = [System.IO.Path]::GetExtension($path).ToLowerInvariant()
        if ($types.ContainsKey($ext)) { $res.ContentType = $types[$ext] } else { $res.ContentType = 'application/octet-stream' }
        # never keep old copies: after an update the browser must read the new files
        $res.Headers.Add('Cache-Control', 'no-store')
        $res.ContentLength64 = $bytes.Length
        if ($ctx.Request.HttpMethod -eq 'GET') { $res.OutputStream.Write($bytes, 0, $bytes.Length) }
      } else { $res.StatusCode = 404 }
    }
  } catch { try { $res.StatusCode = 500 } catch { } }
  finally {
    if ($Show -and $res.StatusCode -ge 400) { Write-Host "  $($res.StatusCode) $what" }
    try { $res.Close() } catch { }
  }
}
try { $listener.Close() } catch { }
exit 0
