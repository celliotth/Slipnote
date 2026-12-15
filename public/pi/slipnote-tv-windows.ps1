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

if ($Undo) {
  if (Test-Path $shortcut) { Remove-Item $shortcut }
  $list = "$policy\VideoCaptureAllowedUrls"
  if (Test-Path $list) {
    $item = Get-ItemProperty $list
    foreach ($p in $item.PSObject.Properties) {
      if ($p.Value -eq $Server) { Remove-ItemProperty $list -Name $p.Name }
    }
  }
  powercfg /change monitor-timeout-ac 10 | Out-Null
  powercfg /change standby-timeout-ac 30 | Out-Null
  Say "SlipNote no longer opens by itself, and the screen sleeps normally again. Press Alt+F4 to close SlipNote."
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

# Let SlipNote use the camera (for wake on motion) without asking.
# Edge reads this list from values named 1, 2, 3 …, so SlipNote's address goes in the next free one.
$list = "$policy\VideoCaptureAllowedUrls"
if (-not (Test-Path $list)) { New-Item -Path $list -Force | Out-Null }
$item = Get-ItemProperty $list
$numbers = @($item.PSObject.Properties | Where-Object { $_.Name -match '^\d+$' })
if (-not ($numbers | Where-Object { $_.Value -eq $Server })) {
  $next = 1 + (($numbers | ForEach-Object { [int]$_.Name }) + 0 | Measure-Object -Maximum).Maximum
  Set-ItemProperty $list -Name "$next" -Value $Server
}

# Keep the screen and PC awake while plugged in, and keep going with the lid shut.
powercfg /change monitor-timeout-ac 0 | Out-Null
powercfg /change standby-timeout-ac 0 | Out-Null
powercfg /change hibernate-timeout-ac 0 | Out-Null
powercfg /setacvalueindex SCHEME_CURRENT SUB_BUTTONS LIDACTION 0 | Out-Null
powercfg /setactive SCHEME_CURRENT | Out-Null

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
