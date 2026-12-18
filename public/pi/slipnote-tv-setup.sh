#!/bin/bash
# SlipNote TV hub: turns a Raspberry Pi, or a small PC such as an Intel NUC, into a full-screen
# SlipNote screen.
#
# Run once on a fresh Raspberry Pi OS Lite, or on a PC with Linux Mint or Debian. The easy way is
# the short line SlipNote shows in More > TV hub > Set up a new screen, which looks like:
#   curl -fsSL http://SERVER:43123/pi | sudo bash      (Raspberry Pi)
#   wget -nv -O- http://SERVER:43123/pi | sudo bash    (PC with Linux Mint or Debian)
# On a PC with a desktop (Linux Mint), the desktop is switched off and the PC starts straight into
# SlipNote; run "sudo slipnote-tv desktop" to get the desktop back.
# The screen then shows a code; type it into SlipNote to connect it, and the setup carries on.
#
# You can also pass a screen link made by hand (older setups):
#   curl -fsSL http://SERVER:43123/pi/slipnote-tv-setup.sh | sudo bash -s -- 'http://SERVER:43123/hub/SECRET'
#
# Options:
#   --tv-on HH:MM --tv-off HH:MM   turn the TV on and off over HDMI (needs a TV with HDMI-CEC)
#   --no-read-only                 leave the memory card writable (read-only is the default on a Pi;
#                                  a PC's disk stays writable, with logs kept in memory)
#   --rotate 90|180|270            the TV is mounted on its side or upside down
#   --sleep HH:MM --wake HH:MM     a PC sleeps overnight and wakes by itself (e.g. 00:00 and 05:30)
#
# Everything the screen shows comes from the SlipNote server, so you never need to touch the
# memory card again. To change these settings later, run:
#   sudo slipnote-tv writable    (then reboot, run this setup again, and it locks the card again)
set -euo pipefail

say() { printf '\n\033[1;33m==> %s\033[0m\n' "$*"; }
die() { printf '\n\033[1;31mSetup stopped: %s\033[0m\n' "$*" >&2; exit 1; }

[ "$(id -u)" = 0 ] || die "run it with sudo (the line from SlipNote already does)."

# A Raspberry Pi, or a PC (Intel NUC or any other small x86 computer) running Debian.
IS_PI=0
if command -v raspi-config >/dev/null 2>&1 || grep -qi 'raspberry' /proc/device-tree/model 2>/dev/null; then IS_PI=1; fi
BOX="Pi"; [ "$IS_PI" = 1 ] || BOX="computer"
OS_ID="$(. /etc/os-release 2>/dev/null && echo "${ID:-}")"
case "$OS_ID" in
  debian|raspbian|linuxmint) ;;
  ubuntu) die "this needs Linux Mint or Debian, not Ubuntu (Ubuntu's browser is a snap that can't run as a TV screen). Install Linux Mint as the SlipNote guide shows." ;;
  *) die "this needs Raspberry Pi OS, Linux Mint or Debian (found '${OS_ID:-unknown}')." ;;
esac
export DEBIAN_FRONTEND=noninteractive
APT_UPDATED=0
apt_install() {
  if [ "$APT_UPDATED" = 0 ]; then apt-get update -q; APT_UPDATED=1; fi
  apt-get install -y -q --no-install-recommends "$@"
}
# A fresh Debian may not have curl yet (the PC line uses wget).
command -v curl >/dev/null 2>&1 || apt_install curl ca-certificates || die "couldn't install curl. Check the $BOX is connected to the internet."

# Filled in by SlipNote when the script is fetched from /pi (its own address, e.g. http://192.168.1.20:43123).
SLIPNOTE_SERVER="${SLIPNOTE_SERVER:-}"
URL=""; TV_ON=""; TV_OFF=""; READ_ONLY=1; ROTATE=0; SLEEP_AT=""; WAKE_AT=""
while [ $# -gt 0 ]; do
  case "$1" in
    --tv-on) TV_ON="${2:-}"; shift 2 ;;
    --tv-off) TV_OFF="${2:-}"; shift 2 ;;
    --no-read-only) READ_ONLY=0; shift ;;
    --rotate) ROTATE="${2:-0}"; shift 2 ;;
    --sleep) SLEEP_AT="${2:-}"; shift 2 ;;
    --wake) WAKE_AT="${2:-}"; shift 2 ;;
    http://*|https://*) URL="$1"; shift ;;
    *) die "I don't know the option '$1'." ;;
  esac
done
if [ -z "$URL" ]; then
  [ -n "$SLIPNOTE_SERVER" ] || die "the SlipNote address is missing. Type the whole line from SlipNote."
  case "$SLIPNOTE_SERVER" in http://*|https://*) ;; *) die "the SlipNote address should start with http:// or https://." ;; esac
else
  case "$URL" in */hub/*) ;; *) die "that link isn't a SlipNote TV hub link (it should contain /hub/)." ;; esac
fi
case "$ROTATE" in 0|90|180|270) ;; *) die "--rotate must be 90, 180 or 270." ;; esac
valid_hm() { [[ "$1" =~ ^([01]?[0-9]|2[0-3]):[0-5][0-9]$ ]]; }
if [ -n "$TV_ON$TV_OFF" ]; then
  valid_hm "$TV_ON" && valid_hm "$TV_OFF" || die "--tv-on and --tv-off need times like 05:30 and 00:00."
fi
if [ -n "$SLEEP_AT$WAKE_AT" ]; then
  valid_hm "$SLEEP_AT" && valid_hm "$WAKE_AT" || die "--sleep and --wake need times like 00:00 and 05:30."
  # Compare minutes, so 5:30 and 05:30 count as the same time.
  [ $((10#${SLEEP_AT%%:*} * 60 + 10#${SLEEP_AT##*:})) -ne $((10#${WAKE_AT%%:*} * 60 + 10#${WAKE_AT##*:})) ] || die "--sleep and --wake need different times."
fi
if [ -n "$SLEEP_AT" ] && [ "$IS_PI" = 1 ]; then
  die "a Raspberry Pi can't wake itself up, so --sleep and --wake are for PCs. Use the TV's timer or --tv-on and --tv-off instead."
fi

if [ "$IS_PI" = 1 ] && findmnt -n -o FSTYPE / | grep -q overlay; then
  die "the memory card is locked (read-only). Run: sudo slipnote-tv writable, reboot, then run this again."
fi

# Pull one "name":"value" out of SlipNote's short JSON answers (values are letters, digits, - and _).
json_field() { printf '%s' "$2" | sed -n "s/.*\"$1\":\"\([A-Za-z0-9_-]*\)\".*/\1/p"; }

pair_url() {
  curl -fsS --max-time 15 -X POST -H 'Content-Type: application/json' -d "$1" "$SLIPNOTE_SERVER/api/hub/pair"
}

# Show a code on this screen until someone types it into SlipNote, then keep the link SlipNote
# makes for this screen. SlipNote makes every secret itself, so nobody can plant one ahead of time.
connect_screen() {
  local resp secret code state token
  while :; do
    resp="$(pair_url '{}')" || die "this $BOX can't reach SlipNote at $SLIPNOTE_SERVER. Check the $BOX is on the home network and SlipNote is running."
    secret="$(json_field secret "$resp")"; code="$(json_field code "$resp")"
    [ -n "$secret" ] && [ -n "$code" ] || die "SlipNote didn't give a code. Try again in a minute."
    printf '\n\033[1;33mOn your phone, open SlipNote, tap More, then TV hub, then Connect a screen,\nand type this code:\033[0m\n\n'
    printf '        \033[1;37m%s  %s\033[0m\n\n' "${code:0:3}" "${code:3:3}"
    echo "Waiting for the code to be typed (it works for 30 minutes)..."
    while :; do
      sleep 4
      resp="$(pair_url "{\"secret\":\"$secret\"}")" || continue
      state="$(json_field state "$resp")"
      if [ "$state" = paired ]; then
        token="$(json_field token "$resp")"
        [ -n "$token" ] || die "SlipNote didn't send this screen's link. Run the line again."
        URL="$SLIPNOTE_SERVER/hub/$token"
        echo "Connected!"
        return
      fi
      if [ "$state" = expired ]; then echo "That code ran out. Here is a new one."; break; fi
    done
  done
}

if [ -z "$URL" ]; then
  # Set up before? Keep this screen's link while SlipNote still knows it, so it stays connected.
  OLD="$(cat /etc/slipnote-hub-url 2>/dev/null || true)"
  case "$OLD" in
    "$SLIPNOTE_SERVER"/hub/*)
      # Only a clear "not connected" answer means a new code; a slow or restarting server doesn't.
      case "$(curl -s -o /dev/null -w '%{http_code}' --max-time 30 "$SLIPNOTE_SERVER/api/hub/data?display=${OLD##*/hub/}" || true)" in
        401|403) ;;
        *) URL="$OLD" ;;
      esac ;;
  esac
  if [ -n "$URL" ]; then
    say "This $BOX is already connected to SlipNote; keeping that"
  else
    say "Connecting this screen to SlipNote"
    connect_screen
    # Keep the link right away, so running the line again after a problem doesn't ask for a new code.
    # The link holds the screen's sign-in: only root reads it until the screen's account is known.
    (umask 077; echo "$URL" > /etc/slipnote-hub-url)
    chmod 600 /etc/slipnote-hub-url
  fi
fi

KUSER="${SUDO_USER:-}"
if [ -z "$KUSER" ] || [ "$KUSER" = root ]; then
  KUSER="$(getent passwd 1000 | cut -d: -f1 || true)"
fi
[ -n "$KUSER" ] || die "couldn't find the $BOX's normal user account."
KUID="$(id -u "$KUSER")"

say "Checking the $BOX can reach SlipNote"
if ! curl -fsS -o /dev/null --max-time 10 "$URL"; then
  die "this $BOX can't open $URL. Check the $BOX is on the home network and SlipNote is running."
fi

say "Installing the screen software (this takes a while on an older $BOX)"
if [ "$APT_UPDATED" = 0 ]; then apt-get update -q; APT_UPDATED=1; fi
BROWSER_PKG=chromium
apt-cache show chromium >/dev/null 2>&1 || BROWSER_PKG=chromium-browser
apt_install cage "$BROWSER_PKG" fonts-noto-color-emoji fonts-dejavu-core curl cron || die "the screen software didn't install. Check the $BOX is connected to the internet and try again."
BROWSER="$(command -v chromium || command -v chromium-browser)" || die "the browser didn't install."
if [ -n "$TV_ON" ]; then apt_install cec-utils; fi
if [ "$IS_PI" = 0 ]; then
  # Graphics and video decoding for Intel (and AMD) PCs; whichever exist for this Debian.
  for pkg in mesa-va-drivers intel-media-va-driver i965-va-driver firmware-misc-nonfree firmware-amd-graphics; do
    apt-cache show "$pkg" >/dev/null 2>&1 && apt_install "$pkg" >/dev/null 2>&1 || true
  done
fi

say "Setting up the screen"
if [ "$IS_PI" = 1 ]; then echo pi > /etc/slipnote-tv-box; else echo pc > /etc/slipnote-tv-box; fi
# The link holds the screen's sign-in: readable by root and the screen's own account only.
(umask 077; echo "$URL" > /etc/slipnote-hub-url)
chown "root:$(id -gn "$KUSER")" /etc/slipnote-hub-url
chmod 640 /etc/slipnote-hub-url
# The camera (for "Wake when someone is near") is allowed for SlipNote only, without asking;
# the microphone never. Any other page still has to ask, and nobody is there to say yes.
for dir in /etc/chromium/policies/managed /etc/chromium-browser/policies/managed; do
  mkdir -p "$dir"
  printf '{\n  "VideoCaptureAllowedUrls": ["%s"],\n  "AudioCaptureAllowed": false\n}\n' "${URL%%/hub/*}" > "$dir/slipnote-tv.json"
done

MEM_KB="$(awk '/MemTotal/ {print $2}' /proc/meminfo)"
LOW_END=""
[ "${MEM_KB:-0}" -le 1100000 ] && LOW_END="--enable-low-end-device-mode"

cat > /usr/local/bin/slipnote-tv-browser <<EOF
#!/bin/sh
# Waits for SlipNote, then opens the hub full screen. A fresh browser profile each start.
URL="\$(cat /etc/slipnote-hub-url)"
# The camera (wake on motion) only works on a "secure" page: SlipNote on the home network counts as
# one for this browser. The browser policy lets SlipNote alone use it, and the page only does when
# "Wake when someone is near" is on.
ORIGIN="\${URL%%/hub/*}"
until curl -fsS -o /dev/null --max-time 5 "\$URL"; do sleep 5; done
# For the watchdog: when this browser started.
touch /tmp/slipnote-tv-started
rm -rf /tmp/slipnote-tv-profile
exec "$BROWSER" --kiosk --noerrdialogs --disable-infobars --no-first-run \\
  --disable-translate --disable-features=Translate,MediaRouter \\
  --disable-session-crashed-bubble --overscroll-history-navigation=0 \\
  --check-for-update-interval=31536000 --password-store=basic \\
  --ozone-platform=wayland $LOW_END \\
  --autoplay-policy=no-user-gesture-required \\
  --unsafely-treat-insecure-origin-as-secure="\$ORIGIN" --test-type \\
  --user-data-dir=/tmp/slipnote-tv-profile "\$URL"
EOF
chmod 755 /usr/local/bin/slipnote-tv-browser

CAGE_ROTATE=""
if [ "$ROTATE" != 0 ]; then
  # cage has no rotate switch; wlr-randr does it once the screen is up.
  apt_install wlr-randr || true
  cat > /usr/local/bin/slipnote-tv-session <<EOF
#!/bin/sh
(sleep 3; OUT="\$(wlr-randr | awk 'NR==1{print \$1}')"; wlr-randr --output "\$OUT" --transform $ROTATE) &
exec /usr/local/bin/slipnote-tv-browser
EOF
  chmod 755 /usr/local/bin/slipnote-tv-session
  CAGE_ROTATE=1
fi
SESSION_CMD=/usr/local/bin/slipnote-tv-browser
[ -n "$CAGE_ROTATE" ] && SESSION_CMD=/usr/local/bin/slipnote-tv-session

cat > /etc/pam.d/slipnote-tv <<'EOF'
auth           required        pam_unix.so nullok
account        required        pam_unix.so
session        required        pam_unix.so
session        required        pam_systemd.so
EOF

cat > /etc/systemd/system/slipnote-tv.service <<EOF
[Unit]
Description=SlipNote TV hub screen
After=systemd-user-sessions.service plymouth-quit-wait.service network-online.target
Wants=network-online.target
Conflicts=getty@tty1.service
After=getty@tty1.service

[Service]
Type=simple
User=$KUSER
PAMName=slipnote-tv
TTYPath=/dev/tty1
TTYReset=yes
TTYVHangup=yes
TTYVTDisallocate=yes
StandardInput=tty-fail
UtmpIdentifier=tty1
UtmpMode=user
Environment=XDG_RUNTIME_DIR=/run/user/$KUID
ExecStart=/usr/bin/cage -s -- $SESSION_CMD
Restart=always
RestartSec=5

[Install]
WantedBy=graphical.target
EOF

# Groups the screen user needs for the display and input.
for g in video render input tty; do getent group "$g" >/dev/null && usermod -aG "$g" "$KUSER"; done

systemctl daemon-reload
systemctl disable getty@tty1.service >/dev/null 2>&1 || true
# A PC with a desktop (Linux Mint): start straight into SlipNote instead of the desktop.
if [ "$IS_PI" = 0 ]; then
  for dm in lightdm gdm3 gdm sddm; do
    if systemctl is-enabled "$dm.service" >/dev/null 2>&1; then
      echo "$dm" > /etc/slipnote-tv-desktop
      systemctl disable "$dm.service" >/dev/null 2>&1 || true
    fi
  done
fi
systemctl enable slipnote-tv.service
systemctl set-default graphical.target

# No console blanking; the hub's own night mode handles that.
if [ "$IS_PI" = 1 ]; then
  CMDLINE=/boot/firmware/cmdline.txt; [ -f "$CMDLINE" ] || CMDLINE=/boot/cmdline.txt
  if [ -f "$CMDLINE" ] && ! grep -q 'consoleblank=0' "$CMDLINE"; then
    sed -i 's/$/ consoleblank=0/' "$CMDLINE"
  fi
else
  if [ -f /etc/default/grub ] && ! grep -q 'consoleblank=0' /etc/default/grub; then
    sed -i 's/^GRUB_CMDLINE_LINUX_DEFAULT="\(.*\)"/GRUB_CMDLINE_LINUX_DEFAULT="\1 consoleblank=0"/' /etc/default/grub
    # Start straight away instead of waiting at the boot menu.
    sed -i 's/^GRUB_TIMEOUT=.*/GRUB_TIMEOUT=1/' /etc/default/grub
    update-grub >/dev/null 2>&1 || true
  fi
fi

# Restart the browser every night inside quiet hours: keeps an older screen fresh for weeks.
CRON=/etc/cron.d/slipnote-tv
echo "# SlipNote TV hub" > "$CRON"
echo "30 3 * * * root systemctl try-restart slipnote-tv.service" >> "$CRON"
# Watchdog: if the screen stops asking SlipNote for anything, restart the browser.
echo "*/5 * * * * root /usr/local/bin/slipnote-tv-watchdog" >> "$CRON"
cat > /usr/local/bin/slipnote-tv-watchdog <<'WATCHDOG'
#!/bin/sh
# Restarts the browser when the page has gone quiet for 15 minutes (a stuck page or browser).
URL="$(cat /etc/slipnote-hub-url 2>/dev/null)"
case "$URL" in */hub/*) ;; *) exit 0 ;; esac
STAMP=/tmp/slipnote-tv-started
[ -f "$STAMP" ] || exit 0
# Give a freshly started browser time to get going.
[ $(( $(date +%s) - $(stat -c %Y "$STAMP") )) -ge 900 ] || exit 0
# Only a clear answer counts: if SlipNote itself is down, restarting the browser won't help.
RESP="$(curl -fsS --max-time 10 "${URL%%/hub/*}/api/hub/alive?display=${URL##*/hub/}")" || exit 0
AGO="$(printf '%s' "$RESP" | sed -n 's/.*"seenAgo":\([0-9]*\).*/\1/p')"
[ -n "$AGO" ] || exit 0
if [ "$AGO" -gt 900 ]; then
  logger -t slipnote-tv "the screen has been quiet for ${AGO}s; restarting the browser"
  systemctl try-restart slipnote-tv.service
fi
WATCHDOG
chmod 755 /usr/local/bin/slipnote-tv-watchdog
if [ -n "$SLEEP_AT" ]; then
  {
    echo '#!/bin/bash'
    echo "# Puts the PC to sleep until $WAKE_AT. With --if-night, only between $SLEEP_AT and $WAKE_AT"
    echo "# (for a PC that started up in the night, after a power cut)."
    echo "SLEEP_AT=$SLEEP_AT; WAKE_AT=$WAKE_AT"
    cat <<'SLEEPER'
mins() { echo $(( 10#${1%%:*} * 60 + 10#${1##*:} )); }
# One reading of the clock for every check below, so passing the wake time part way through can't
# make it look like tomorrow's.
SNAP=$(date +%s)
if [ "${1:-}" = "--if-night" ]; then
  NOW=$(mins "$(date -d "@$SNAP" +%H:%M)"); S=$(mins "$SLEEP_AT"); W=$(mins "$WAKE_AT")
  if [ "$S" -lt "$W" ]; then
    { [ "$NOW" -ge "$S" ] && [ "$NOW" -lt "$W" ]; } || exit 0
  else
    { [ "$NOW" -ge "$S" ] || [ "$NOW" -lt "$W" ]; } || exit 0
  fi
fi
# The next wake time: today's if it is still ahead, else tomorrow's.
DAY=$(date -d "@$SNAP" +%F)
T=$(date -d "$DAY $WAKE_AT" +%s)
[ "$T" -gt "$SNAP" ] || T=$(date -d "$DAY $WAKE_AT tomorrow" +%s)
# Started up just before wake time: stay awake rather than sleep for a minute or two.
if [ "${1:-}" = "--if-night" ] && [ "$T" -le $(( SNAP + 120 )) ]; then exit 0; fi
logger -t slipnote-tv "sleeping until $WAKE_AT"
# Suspend to memory; a PC that can't uses the lightest sleep instead.
rtcwake -m mem -t "$T" >/dev/null 2>&1 || rtcwake -m freeze -t "$T" >/dev/null 2>&1 || exit 1
# Awake again: start the screen fresh.
sleep 5
systemctl try-restart slipnote-tv.service
SLEEPER
  } > /usr/local/bin/slipnote-tv-sleep
  chmod 755 /usr/local/bin/slipnote-tv-sleep
  h_s="${SLEEP_AT%%:*}"; m_s="${SLEEP_AT##*:}"
  echo "$((10#$m_s)) $((10#$h_s)) * * * root /usr/local/bin/slipnote-tv-sleep" >> "$CRON"
  echo "@reboot root sleep 180 && /usr/local/bin/slipnote-tv-sleep --if-night" >> "$CRON"
else
  rm -f /usr/local/bin/slipnote-tv-sleep
fi
if [ -n "$TV_ON" ]; then
  h_on="${TV_ON%%:*}"; m_on="${TV_ON##*:}"; h_off="${TV_OFF%%:*}"; m_off="${TV_OFF##*:}"
  echo "$((10#$m_on)) $((10#$h_on)) * * * root echo 'on 0' | cec-client -s -d 1 >/dev/null 2>&1" >> "$CRON"
  echo "$((10#$m_off)) $((10#$h_off)) * * * root echo 'standby 0' | cec-client -s -d 1 >/dev/null 2>&1" >> "$CRON"
fi
chmod 644 "$CRON"

cat > /usr/local/bin/slipnote-tv <<'EOF'
#!/bin/sh
# Small helper: sudo slipnote-tv writable | locked | restart | status
if [ "$(cat /etc/slipnote-tv-box 2>/dev/null)" = pc ]; then
  # A PC: its disk stays writable (logs live in memory), so there is nothing to lock or unlock.
  case "${1:-status}" in
    restart) systemctl restart slipnote-tv.service ;;
    status)  systemctl status --no-pager slipnote-tv.service; echo "Disk: writable (a PC isn't locked)" ;;
    writable|locked) echo "Nothing to do on a PC: just run the setup line again." ;;
    sleep-test)
      echo "Sleeping for 1 minute; the PC should wake up by itself."
      if ! rtcwake -m mem -s 60 && ! rtcwake -m freeze -s 60; then
        systemctl restart slipnote-tv.service
        echo "This PC couldn't go to sleep and wake itself up, so --sleep and --wake won't work on it."
        exit 1
      fi
      systemctl restart slipnote-tv.service
      echo "It woke up, so overnight sleep will work." ;;
    desktop)
      DM="$(cat /etc/slipnote-tv-desktop 2>/dev/null)"
      [ -n "$DM" ] || { echo "This PC had no desktop to go back to."; exit 1; }
      systemctl disable slipnote-tv.service; systemctl enable "$DM.service"
      # No more nightly restarts, watchdog or sleep: those would bring the TV screen back.
      rm -f /etc/cron.d/slipnote-tv
      # The desktop browser asks about the camera again, like any other.
      rm -f /etc/chromium/policies/managed/slipnote-tv.json /etc/chromium-browser/policies/managed/slipnote-tv.json
      echo "The desktop comes back after a restart: sudo reboot. Type the SlipNote line again to go back to the TV screen." ;;
    *) echo "Use: slipnote-tv restart | status | sleep-test | desktop" ;;
  esac
  exit 0
fi
case "${1:-status}" in
  writable) raspi-config nonint disable_bootro >/dev/null 2>&1 || true
            raspi-config nonint do_overlayfs 1 || { echo "Couldn't make the card writable."; exit 1; }
            echo "Card will be writable after a reboot: sudo reboot" ;;
  locked)   raspi-config nonint do_overlayfs 0 || { echo "Couldn't lock the card."; exit 1; }
            echo "Card will be read-only after a reboot: sudo reboot" ;;
  restart)  systemctl restart slipnote-tv.service ;;
  status)   systemctl status --no-pager slipnote-tv.service; findmnt -n -o FSTYPE / | grep -q overlay && echo "Card: read-only (locked)" || echo "Card: writable" ;;
  *) echo "Use: slipnote-tv writable | locked | restart | status" ;;
esac
EOF
chmod 755 /usr/local/bin/slipnote-tv

if [ "$IS_PI" = 0 ]; then
  rm -f /etc/systemd/journald.conf.d/slipnote-tv.conf
  if [ "$READ_ONLY" = 1 ]; then
    say "Keeping logs in memory, so the disk is hardly written to"
    mkdir -p /etc/systemd/journald.conf.d
    printf '[Journal]\nStorage=volatile\nRuntimeMaxUse=32M\n' > /etc/systemd/journald.conf.d/slipnote-tv.conf
  fi
elif [ "$READ_ONLY" = 1 ]; then
  if command -v raspi-config >/dev/null; then
    say "Locking the memory card (read-only), so power cuts can't damage it"
    raspi-config nonint do_overlayfs 0 || echo "Couldn't lock the card; the screen still works."
  else
    echo "raspi-config isn't here, so the card stays writable."
  fi
fi

say "Done. Restarting in 10 seconds; the TV should show SlipNote in a minute or two."
[ "$IS_PI" = 1 ] || echo "You can unplug the keyboard now. Plug the $BOX into an outlet that stays on (only the TV goes on the timer)."
sleep 10
reboot
