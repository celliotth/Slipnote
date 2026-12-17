# SlipNote TV screen for a Windows PC, laptop or Surface.
#
# Run in PowerShell as administrator (right-click Start, then "Windows PowerShell (Admin)" or
# "Terminal (Admin)"):
#   irm http://SERVER:43123/pi/windows | iex
# To undo it:
#   irm "http://SERVER:43123/pi/windows?undo=1" | iex
#
# It makes Microsoft Edge open SlipNote full screen when you sign in, keeps the screen awake while
# plugged in, lets SlipNote (and only SlipNote) use the camera for wake on motion, and opens it now.
# The screen then shows a code; type it into SlipNote to connect it. SlipNote remembers the screen,
# so later restarts go straight back to it.

$Server = '__SLIPNOTE_SERVER__'
$Undo = $false

$ErrorActionPreference = 'Stop'
function Say($text) { Write-Host $text -ForegroundColor Yellow }

if ($Server -notmatch '^https?://') { throw "Open SlipNote's TV hub setup page and copy the line from there." }

$admin = ([Security.Principal.WindowsPrincipal][Security.Principal.WindowsIdentity]::GetCurrent()).IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator)
if (-not $admin) { throw "Please run this in PowerShell as administrator: right-click Start, choose 'Windows PowerShell (Admin)' or 'Terminal (Admin)', and click Yes." }

$startup = [Environment]::GetFolderPath('Startup')
$shortcut = Join-Path $startup 'SlipNote TV.lnk'
$policy = 'HKLM:\SOFTWARE\Policies\Microsoft\Edge'
$profileDir = Join-Path $env:LOCALAPPDATA 'SlipNoteTV'
# What this PC had before the first setup (power settings, the camera entry we added), for undo.
$recordDir = Join-Path $env:ProgramData 'SlipNoteTV'
$recordFile = Join-Path $recordDir 'before-setup.json'
$list = "$policy\VideoCaptureAllowedUrls"

# The power settings setup changes: name, powercfg subgroup and setting aliases.
$powerSettings = @(
  @{ Name = 'screen off'; Sub = 'SUB_VIDEO'; Setting = 'VIDEOIDLE' },
  @{ Name = 'sleep'; Sub = 'SUB_SLEEP'; Setting = 'STANDBYIDLE' },
  @{ Name = 'hibernate'; Sub = 'SUB_SLEEP'; Setting = 'HIBERNATEIDLE' },
  # A PC without a lid may not have this one: it is skipped there.
  @{ Name = 'closing the lid'; Sub = 'SUB_BUTTONS'; Setting = 'LIDACTION'; Optional = $true }
)

# Runs powercfg and stops with a plain message if it fails (a failed native command doesn't stop
# PowerShell by itself). Its error text shows in the window above the message.
function Invoke-Powercfg([string]$what, [string[]]$arguments, [string]$soFar) {
  $out = & powercfg @arguments
  if ($LASTEXITCODE -ne 0) {
    throw "Couldn't change the PC's power setting for $what. $soFar"
  }
  return $out
}

# The plugged-in value of one power setting, from the last two numbers powercfg prints (plugged in,
# then battery), so it works in any Windows language.
function Get-AcValue([string]$scheme, $s) {
  $out = & powercfg /query $scheme $s.Sub $s.Setting
  if ($LASTEXITCODE -ne 0) {
    if ($s.Optional) { return $null }
    throw "Couldn't read the PC's power setting for $($s.Name). Nothing was changed."
  }
  $hex = @([regex]::Matches(($out -join "`n"), '0x[0-9a-fA-F]+') | ForEach-Object { $_.Value })
  if ($hex.Count -lt 2) { throw "Couldn't read the PC's power setting for $($s.Name). Nothing was changed." }
  return [Convert]::ToInt64($hex[$hex.Count - 2], 16)
}

if ($Undo) {
  if (Test-Path $shortcut) { Remove-Item $shortcut }
  $record = $null
  if (Test-Path $recordFile) { $record = Get-Content -Raw $recordFile | ConvertFrom-Json }

  # Take out only the camera entry setup added, and only if it still points at SlipNote; an entry
  # that was there before (set by whoever runs this PC) stays.
  if (Test-Path $list) {
    if ($record) {
      if ($record.cameraEntry) {
        $value = (Get-ItemProperty $list -ErrorAction SilentlyContinue).($record.cameraEntry)
        if ($value -eq $record.cameraValue) { Remove-ItemProperty $list -Name $record.cameraEntry }
      }
    } else {
      # Set up by an older version that kept no record: it always added this entry itself.
      $item = Get-ItemProperty $list
      foreach ($p in $item.PSObject.Properties) {
        if ($p.Name -match '^\d+$' -and $p.Value -eq $Server) { Remove-ItemProperty $list -Name $p.Name }
      }
    }
  }

  if ($record) {
    # Put back each power setting as it was before setup, on the power plan that was in use.
    $done = @()
    foreach ($s in $powerSettings) {
      $before = $record.power.($s.Setting)
      if ($null -eq $before) { continue }
      $left = if ($done.Count) { "Already put back: $($done -join ', ')." } else { 'No power settings were put back yet.' }
      Invoke-Powercfg $s.Name @('/setacvalueindex', $record.scheme, $s.Sub, $s.Setting, "$before") $left | Out-Null
      $done += $s.Name
    }
    Invoke-Powercfg 'the power plan' @('/setactive', $record.scheme) 'The settings are saved and apply from the next restart.' | Out-Null
    Remove-Item $recordFile
    Say "SlipNote no longer opens by itself, and the PC's power settings are back to how they were. Press Alt+F4 to close SlipNote."
  } else {
    Invoke-Powercfg 'screen off' @('/change', 'monitor-timeout-ac', '10') 'Nothing else was changed.' | Out-Null
    Invoke-Powercfg 'sleep' @('/change', 'standby-timeout-ac', '30') 'The screen turns off after 10 minutes again.' | Out-Null
    Say "SlipNote no longer opens by itself, and the screen sleeps normally again. Press Alt+F4 to close SlipNote."
  }
  return
}

$edge = @(
  "${env:ProgramFiles(x86)}\Microsoft\Edge\Application\msedge.exe",
  "$env:ProgramFiles\Microsoft\Edge\Application\msedge.exe"
) | Where-Object { Test-Path $_ } | Select-Object -First 1
if (-not $edge) { throw "Microsoft Edge isn't on this PC. Install it from microsoft.com/edge and run this line again." }

try {
  Invoke-WebRequest -UseBasicParsing -TimeoutSec 15 "$Server/login" | Out-Null
} catch {
  throw "This PC can't reach SlipNote at $Server. Check it's on the home network (the same Wi-Fi) and SlipNote is running."
}

# Remember how this PC was set up before the first run; running setup again keeps that first record.
$record = $null
if (Test-Path $recordFile) { $record = Get-Content -Raw $recordFile | ConvertFrom-Json }
if (-not $record) {
  $active = (& powercfg /getactivescheme) -join ' '
  if ($LASTEXITCODE -ne 0 -or $active -notmatch '([0-9a-fA-F]{8}-[0-9a-fA-F-]{27})') { throw "Couldn't read the PC's power plan. Nothing was changed." }
  $scheme = $Matches[1]
  $power = [ordered]@{}
  foreach ($s in $powerSettings) { $power[$s.Setting] = Get-AcValue $scheme $s }
  $record = [pscustomobject]@{ scheme = $scheme; power = [pscustomobject]$power; cameraEntry = $null; cameraValue = $null }
  New-Item -ItemType Directory -Force -Path $recordDir | Out-Null
  $record | ConvertTo-Json | Set-Content -Path $recordFile -Encoding UTF8
}

# Let SlipNote use the camera (for wake on motion) without asking. Edge only offers the camera to a
# secure (https) address, so on a plain http address wake on motion can't work and nothing is added.
if ($Server -match '^https://') {
  # Edge reads this list from values named 1, 2, 3 …, so SlipNote's address goes in the next free one.
  if (-not (Test-Path $list)) { New-Item -Path $list -Force | Out-Null }
  $item = Get-ItemProperty $list
  $numbers = @($item.PSObject.Properties | Where-Object { $_.Name -match '^\d+$' })
  if (-not ($numbers | Where-Object { $_.Value -eq $Server })) {
    $next = 1 + (($numbers | ForEach-Object { [int]$_.Name }) + 0 | Measure-Object -Maximum).Maximum
    Set-ItemProperty $list -Name "$next" -Value $Server
    # Only an entry setup added itself is taken out again by undo.
    $record.cameraEntry = "$next"
    $record.cameraValue = $Server
    $record | ConvertTo-Json | Set-Content -Path $recordFile -Encoding UTF8
  }
} else {
  Say "Wake on motion needs SlipNote on an https address, so this screen won't use the camera. Everything else works."
}

# Keep the screen and PC awake while plugged in, and keep going with the lid shut.
$done = @()
foreach ($s in $powerSettings) {
  if ($s.Optional -and $null -eq $record.power.($s.Setting)) { continue }
  $left = if ($done.Count) { "Already changed: $($done -join ', '). Run the undo line to put them back." } else { 'No power settings were changed yet.' }
  Invoke-Powercfg $s.Name @('/setacvalueindex', 'SCHEME_CURRENT', $s.Sub, $s.Setting, '0') $left | Out-Null
  $done += $s.Name
}
Invoke-Powercfg 'the power plan' @('/setactive', 'SCHEME_CURRENT') "Already changed: $($done -join ', '). Run the undo line to put them back." | Out-Null

# Open SlipNote full screen at every sign-in, in its own Edge profile so your normal Edge is untouched.
$edgeArgs = "--app=$Server/tv --start-fullscreen --user-data-dir=`"$profileDir`" --no-first-run --autoplay-policy=no-user-gesture-required"
$shell = New-Object -ComObject WScript.Shell
$link = $shell.CreateShortcut($shortcut)
$link.TargetPath = $edge
$link.Arguments = $edgeArgs
$link.Description = 'SlipNote TV screen'
$link.Save()

Start-Process -FilePath $edge -ArgumentList $edgeArgs
Write-Host ""
Say "SlipNote is opening full screen. It shows a code: type it into SlipNote (TV hub, Connect a screen)."
Say "To leave the SlipNote screen, press Alt+F4. It opens again by itself next time you sign in."
