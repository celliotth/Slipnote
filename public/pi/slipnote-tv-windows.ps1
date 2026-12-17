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

# What setup changed, for undo: each power plan's settings as they were before setup first touched it,
# and each camera entry setup added. Older records (one plan, one entry) are read the same way.
function Read-Record {
  if (-not (Test-Path $recordFile)) { return $null }
  $raw = Get-Content -Raw $recordFile | ConvertFrom-Json
  # cameraChecked: whether setup has looked for a camera entry an older setup left without a record.
  # Records from before it existed were made by a finished setup, so they count as checked.
  $r = [pscustomobject]@{ firstScheme = $null; plans = @(); cameraEntries = @(); cameraChecked = $true }
  if ($raw.plans) {
    $r.firstScheme = $raw.firstScheme
    $r.plans = @($raw.plans)
    $r.cameraEntries = @($raw.cameraEntries | Where-Object { $_ })
    if ($null -ne $raw.cameraChecked) { $r.cameraChecked = [bool]$raw.cameraChecked }
  } else {
    $r.firstScheme = $raw.scheme
    $r.plans = @([pscustomobject]@{ scheme = $raw.scheme; power = $raw.power })
    if ($raw.cameraEntry) { $r.cameraEntries = @([pscustomobject]@{ name = $raw.cameraEntry; value = $raw.cameraValue }) }
  }
  return $r
}
# Written to a new file first and then swapped in, so a run stopped part way (or a power cut) leaves
# the last complete record, never half of one: it holds the only copy of the original settings.
function Save-Record($r) {
  New-Item -ItemType Directory -Force -Path $recordDir | Out-Null
  $json = [pscustomobject]@{
    version = 2; firstScheme = $r.firstScheme; plans = @($r.plans); cameraEntries = @($r.cameraEntries)
    cameraChecked = [bool]$r.cameraChecked
  } | ConvertTo-Json -Depth 6
  $tmp = "$recordFile.new"
  [IO.File]::WriteAllText($tmp, $json, (New-Object System.Text.UTF8Encoding($false)))
  if (Test-Path $recordFile) { [IO.File]::Replace($tmp, $recordFile, $null) } else { [IO.File]::Move($tmp, $recordFile) }
}

# Whether a power plan is still on this PC (one can be deleted after setup recorded it).
function Test-Scheme([string]$scheme) {
  if (-not $scheme) { return $false }
  & powercfg /query $scheme SUB_VIDEO VIDEOIDLE | Out-Null
  return $LASTEXITCODE -eq 0
}

# One setup or undo at a time, so two at once can't both take "before" snapshots.
$lock = New-Object System.Threading.Mutex($false, 'Global\SlipNoteTVSetup')
# A run that crashed while holding it leaves it "abandoned": this run then owns it, which is fine.
try { [void]$lock.WaitOne() } catch [System.Threading.AbandonedMutexException] { }
try {

if ($Undo) {
  if (Test-Path $shortcut) { Remove-Item $shortcut }
  $record = Read-Record

  # Take out only the camera entries setup added, and only if they still point where setup put them;
  # an entry someone else set on this PC stays.
  if (Test-Path $list) {
    if ($record) {
      foreach ($e in $record.cameraEntries) {
        $value = (Get-ItemProperty $list -ErrorAction SilentlyContinue).($e.name)
        if ($value -and $value -eq $e.value) { Remove-ItemProperty $list -Name $e.name }
      }
    }
    if (-not $record -or -not $record.cameraChecked) {
      # Set up by an older version that kept no record (it always added this entry itself), or a setup
      # stopped before it looked for that older entry: take the older entry out too.
      $item = Get-ItemProperty $list
      foreach ($p in $item.PSObject.Properties) {
        if ($p.Name -match '^\d+$' -and $p.Value -eq $Server) { Remove-ItemProperty $list -Name $p.Name }
      }
    }
  }

  if ($record) {
    # Put back each power setting as it was before setup, on every power plan setup changed. A plan
    # deleted since then has nothing to put back, so it is skipped rather than stopping the rest.
    $done = @()
    $kept = @($record.plans | Where-Object { Test-Scheme $_.scheme })
    foreach ($plan in $kept) {
      foreach ($s in $powerSettings) {
        $before = $plan.power.($s.Setting)
        if ($null -eq $before) { continue }
        $left = if ($done.Count) { "Already put back: $($done -join ', ')." } else { 'No power settings were put back yet.' }
        Invoke-Powercfg $s.Name @('/setacvalueindex', $plan.scheme, $s.Sub, $s.Setting, "$before") $left | Out-Null
        $done += $s.Name
      }
    }
    # Switch back to the plan that was in use before setup, or, if it's gone, to one setup restored.
    $back = if (Test-Scheme $record.firstScheme) { $record.firstScheme } else { $kept | ForEach-Object { $_.scheme } | Select-Object -First 1 }
    if ($back) {
      Invoke-Powercfg 'the power plan' @('/setactive', $back) 'The settings are saved and apply from the next restart.' | Out-Null
    }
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

# Remember how the power plan in use was set before setup first changed it. A plan already in the
# record keeps its first snapshot; a plan switched to since then gets its own.
$active = (& powercfg /getactivescheme) -join ' '
if ($LASTEXITCODE -ne 0 -or $active -notmatch '([0-9a-fA-F]{8}-[0-9a-fA-F-]{27})') { throw "Couldn't read the PC's power plan. Nothing was changed." }
$scheme = $Matches[1]
$record = Read-Record
if (-not $record) { $record = [pscustomobject]@{ firstScheme = $scheme; plans = @(); cameraEntries = @(); cameraChecked = $false } }
$plan = $record.plans | Where-Object { $_.scheme -eq $scheme } | Select-Object -First 1
if (-not $plan) {
  $power = [ordered]@{}
  foreach ($s in $powerSettings) { $power[$s.Setting] = Get-AcValue $scheme $s }
  $plan = [pscustomobject]@{ scheme = $scheme; power = [pscustomobject]$power }
  $record.plans = @($record.plans) + $plan
  Save-Record $record
}

# Only the first setup with a record looks for a leftover camera entry from an older SlipNote setup
# (they kept no record, and always added the address, http or https), so undo takes it out too.
# Later setups don't look: they would mistake one someone added by hand. cameraChecked is saved once
# the look is done, so a setup stopped before then looks again next time.
if (-not $record.cameraChecked) {
  if (Test-Path $list) {
    $old = @((Get-ItemProperty $list).PSObject.Properties | Where-Object { $_.Name -match '^\d+$' -and $_.Value -eq $Server })
    foreach ($e in $old) {
      if (-not ($record.cameraEntries | Where-Object { $_.name -eq $e.Name })) {
        $record.cameraEntries = @($record.cameraEntries) + [pscustomobject]@{ name = $e.Name; value = $Server }
      }
    }
  }
  $record.cameraChecked = $true
  Save-Record $record
}

# Let SlipNote use the camera (for wake on motion) without asking. Edge only offers the camera to a
# secure (https) address, so on a plain http address wake on motion can't work and nothing is added.
if ($Server -match '^https://') {
  # Edge reads this list from values named 1, 2, 3 …, so SlipNote's address goes in the next free one.
  if (-not (Test-Path $list)) { New-Item -Path $list -Force | Out-Null }
  $item = Get-ItemProperty $list
  $numbers = @($item.PSObject.Properties | Where-Object { $_.Name -match '^\d+$' })
  $existing = $numbers | Where-Object { $_.Value -eq $Server } | Select-Object -First 1
  if (-not $existing) {
    $next = 1 + (($numbers | ForEach-Object { [int]$_.Name }) + 0 | Measure-Object -Maximum).Maximum
    # Every entry setup adds is noted first, so undo takes it out even if setup stops right after.
    # (Undo only removes an entry that still holds SlipNote's address, so a note made just before a
    # stop is harmless.)
    $record.cameraEntries = @($record.cameraEntries) + [pscustomobject]@{ name = "$next"; value = $Server }
    Save-Record $record
    Set-ItemProperty $list -Name "$next" -Value $Server
  }
} else {
  Say "Wake on motion needs SlipNote on an https address, so this screen won't use the camera. Everything else works."
}

# Keep the screen and PC awake while plugged in, and keep going with the lid shut.
$done = @()
foreach ($s in $powerSettings) {
  if ($s.Optional -and $null -eq $plan.power.($s.Setting)) { continue }
  $left = if ($done.Count) { "Already changed: $($done -join ', '). Run the undo line to put them back." } else { 'No power settings were changed yet.' }
  Invoke-Powercfg $s.Name @('/setacvalueindex', $scheme, $s.Sub, $s.Setting, '0') $left | Out-Null
  $done += $s.Name
}
Invoke-Powercfg 'the power plan' @('/setactive', $scheme) "Already changed: $($done -join ', '). Run the undo line to put them back." | Out-Null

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

} finally {
  $lock.ReleaseMutex()
  $lock.Dispose()
}
