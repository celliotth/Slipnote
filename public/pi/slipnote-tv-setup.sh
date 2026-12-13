#!/bin/bash
# SlipNote TV hub: turns a Raspberry Pi into a full-screen SlipNote screen.
#
# Run once on a fresh Raspberry Pi OS Lite. The easy way is the short line SlipNote shows in
# More > TV hub > Set up a new screen, which looks like:
#   curl -fsSL http://SERVER:43123/pi | sudo bash
# The screen then shows a code; type it into SlipNote to connect it, and the setup carries on.
#
# You can also pass a screen link made by hand (older setups):
#   curl -fsSL http://SERVER:43123/pi/slipnote-tv-setup.sh | sudo bash -s -- 'http://SERVER:43123/hub/SECRET'
#
# Options:
#   --tv-on HH:MM --tv-off HH:MM   turn the TV on and off over HDMI (needs a TV with HDMI-CEC)
#   --no-read-only                 leave the memory card writable (read-only is the default)
#   --rotate 90|180|270            the TV is mounted on its side or upside down
#
# Everything the screen shows comes from the SlipNote server, so you never need to touch the
# memory card again. To change these settings later, run:
#   sudo slipnote-tv writable    (then reboot, run this setup again, and it locks the card again)
set -euo pipefail

say() { printf '\n\033[1;33m==> %s\033[0m\n' "$*"; }
die() { printf '\n\033[1;31mSetup stopped: %s\033[0m\n' "$*" >&2; exit 1; }

[ "$(id -u)" = 0 ] || die "run it with sudo (the line from SlipNote already does)."

# Filled in by SlipNote when the script is fetched from /pi (its own address, e.g. http://192.168.1.20:43123).
SLIPNOTE_SERVER="${SLIPNOTE_SERVER:-}"
URL=""; TV_ON=""; TV_OFF=""; READ_ONLY=1; ROTATE=0
while [ $# -gt 0 ]; do
  case "$1" in
    --tv-on) TV_ON="${2:-}"; shift 2 ;;
    --tv-off) TV_OFF="${2:-}"; shift 2 ;;
    --no-read-only) READ_ONLY=0; shift ;;
    --rotate) ROTATE="${2:-0}"; shift 2 ;;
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

if findmnt -n -o FSTYPE / | grep -q overlay; then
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
    resp="$(pair_url '{}')" || die "this Pi can't reach SlipNote at $SLIPNOTE_SERVER. Check the Pi is on the home Wi-Fi and SlipNote is running."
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
  # Set up before? Keep this Pi's link while SlipNote still knows it, so it stays connected.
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
    say "This Pi is already connected to SlipNote; keeping that"
  else
    say "Connecting this screen to SlipNote"
    connect_screen
    # Keep the link right away, so running the line again after a problem doesn't ask for a new code.
    echo "$URL" > /etc/slipnote-hub-url
    chmod 644 /etc/slipnote-hub-url
  fi
fi

KUSER="${SUDO_USER:-}"
if [ -z "$KUSER" ] || [ "$KUSER" = root ]; then
  KUSER="$(getent passwd 1000 | cut -d: -f1 || true)"
fi
[ -n "$KUSER" ] || die "couldn't find the Pi's normal user account."
KUID="$(id -u "$KUSER")"

say "Checking the Pi can reach SlipNote"
if ! curl -fsS -o /dev/null --max-time 10 "$URL"; then
  die "this Pi can't open $URL. Check the Pi is on the home network and SlipNote is running."
fi

say "Installing the screen software (this takes a while on an older Pi)"
export DEBIAN_FRONTEND=noninteractive
apt-get update -q
BROWSER_PKG=chromium
apt-cache show chromium >/dev/null 2>&1 || BROWSER_PKG=chromium-browser
apt-get install -y -q --no-install-recommends cage "$BROWSER_PKG" fonts-noto-color-emoji fonts-dejavu-core curl
BROWSER="$(command -v chromium || command -v chromium-browser)" || die "the browser didn't install."
if [ -n "$TV_ON" ]; then apt-get install -y -q --no-install-recommends cec-utils; fi

say "Setting up the screen"
echo "$URL" > /etc/slipnote-hub-url
chmod 644 /etc/slipnote-hub-url

MEM_KB="$(awk '/MemTotal/ {print $2}' /proc/meminfo)"
LOW_END=""
[ "${MEM_KB:-0}" -le 1100000 ] && LOW_END="--enable-low-end-device-mode"

cat > /usr/local/bin/slipnote-tv-browser <<EOF
#!/bin/sh
# Waits for SlipNote, then opens the hub full screen. A fresh browser profile each start.
URL="\$(cat /etc/slipnote-hub-url)"
until curl -fsS -o /dev/null --max-time 5 "\$URL"; do sleep 5; done
rm -rf /tmp/slipnote-tv-profile
exec "$BROWSER" --kiosk --noerrdialogs --disable-infobars --no-first-run \\
  --disable-translate --disable-features=Translate,MediaRouter \\
  --disable-session-crashed-bubble --overscroll-history-navigation=0 \\
  --check-for-update-interval=31536000 --password-store=basic \\
  --ozone-platform=wayland $LOW_END \\
  --user-data-dir=/tmp/slipnote-tv-profile "\$URL"
EOF
chmod 755 /usr/local/bin/slipnote-tv-browser

CAGE_ROTATE=""
if [ "$ROTATE" != 0 ]; then
  # cage has no rotate switch; wlr-randr does it once the screen is up.
  apt-get install -y -q --no-install-recommends wlr-randr || true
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
systemctl enable slipnote-tv.service
systemctl set-default graphical.target

# No console blanking; the hub's own night mode handles that.
CMDLINE=/boot/firmware/cmdline.txt; [ -f "$CMDLINE" ] || CMDLINE=/boot/cmdline.txt
if [ -f "$CMDLINE" ] && ! grep -q 'consoleblank=0' "$CMDLINE"; then
  sed -i 's/$/ consoleblank=0/' "$CMDLINE"
fi

# Restart the browser every night inside quiet hours: keeps an older Pi fresh for weeks.
CRON=/etc/cron.d/slipnote-tv
echo "# SlipNote TV hub" > "$CRON"
echo "30 3 * * * root systemctl restart slipnote-tv.service" >> "$CRON"
if [ -n "$TV_ON" ]; then
  h_on="${TV_ON%%:*}"; m_on="${TV_ON##*:}"; h_off="${TV_OFF%%:*}"; m_off="${TV_OFF##*:}"
  echo "$((10#$m_on)) $((10#$h_on)) * * * root echo 'on 0' | cec-client -s -d 1 >/dev/null 2>&1" >> "$CRON"
  echo "$((10#$m_off)) $((10#$h_off)) * * * root echo 'standby 0' | cec-client -s -d 1 >/dev/null 2>&1" >> "$CRON"
fi
chmod 644 "$CRON"

cat > /usr/local/bin/slipnote-tv <<'EOF'
#!/bin/sh
# Small helper: sudo slipnote-tv writable | locked | restart | status
case "${1:-status}" in
  writable) raspi-config nonint disable_bootro >/dev/null 2>&1 || true; raspi-config nonint do_overlayfs 1; echo "Card will be writable after a reboot: sudo reboot" ;;
  locked)   raspi-config nonint do_overlayfs 0; echo "Card will be read-only after a reboot: sudo reboot" ;;
  restart)  systemctl restart slipnote-tv.service ;;
  status)   systemctl status --no-pager slipnote-tv.service; findmnt -n -o FSTYPE / | grep -q overlay && echo "Card: read-only (locked)" || echo "Card: writable" ;;
  *) echo "Use: slipnote-tv writable | locked | restart | status" ;;
esac
EOF
chmod 755 /usr/local/bin/slipnote-tv

if [ "$READ_ONLY" = 1 ]; then
  if command -v raspi-config >/dev/null; then
    say "Locking the memory card (read-only), so power cuts can't damage it"
    raspi-config nonint do_overlayfs 0 || echo "Couldn't lock the card; the screen still works."
  else
    echo "raspi-config isn't here, so the card stays writable."
  fi
fi

say "Done. Restarting in 10 seconds; the TV should show SlipNote in a minute or two."
sleep 10
reboot
