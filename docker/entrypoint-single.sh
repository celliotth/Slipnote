#!/bin/sh
# Single-container entrypoint: prepares /data, migrates, seeds once, runs worker + web app.
set -eu

PUID="${PUID:-99}"   # Unraid default: nobody
PGID="${PGID:-100}"  # Unraid default: users
DATA=/data

# Re-exec as the unprivileged user after fixing ownership of the volume.
if [ "$(id -u)" = "0" ]; then
  mkdir -p "$DATA/print-jobs"
  chown -R "$PUID:$PGID" "$DATA"
  exec setpriv --reuid="$PUID" --regid="$PGID" --clear-groups "$0" "$@"
fi

export HOME=/tmp
cd /app

# Secrets: use env if given, otherwise generate once and persist on the volume.
if [ -z "${SLIPNOTE_SESSION_SECRET:-}" ]; then
  if [ ! -s "$DATA/.session_secret" ]; then
    node -e 'process.stdout.write(require("crypto").randomBytes(32).toString("hex"))' > "$DATA/.session_secret"
    chmod 600 "$DATA/.session_secret"
  fi
  SLIPNOTE_SESSION_SECRET="$(cat "$DATA/.session_secret")"
fi
export SLIPNOTE_SESSION_SECRET

if [ -z "${SLIPNOTE_VAPID_PUBLIC_KEY:-}" ] || [ -z "${SLIPNOTE_VAPID_PRIVATE_KEY:-}" ]; then
  if [ ! -s "$DATA/.vapid" ]; then
    node -e '
      const w=require("web-push");const k=w.generateVAPIDKeys();
      console.log(k.publicKey+"\n"+k.privateKey);' > "$DATA/.vapid"
    chmod 600 "$DATA/.vapid"
  fi
  SLIPNOTE_VAPID_PUBLIC_KEY="$(sed -n 1p "$DATA/.vapid")"
  SLIPNOTE_VAPID_PRIVATE_KEY="$(sed -n 2p "$DATA/.vapid")"
fi
export SLIPNOTE_VAPID_PUBLIC_KEY SLIPNOTE_VAPID_PRIVATE_KEY
export SLIPNOTE_VAPID_SUBJECT="${SLIPNOTE_VAPID_SUBJECT:-mailto:owner@home.local}"

# A restore chosen in the app is applied here, before the database is opened.
if [ -f "$DATA/restore-pending.db" ]; then
  echo "[slipnote] applying the restore chosen in the app…"
  if [ -f "$DATA/slipnote.db" ]; then mv "$DATA/slipnote.db" "$DATA/slipnote.db.before-restore"; fi
  rm -f "$DATA/slipnote.db-wal" "$DATA/slipnote.db-shm"
  mv "$DATA/restore-pending.db" "$DATA/slipnote.db"
fi

PRISMA="node node_modules/prisma/build/index.js"

echo "[slipnote] applying database schema…"
$PRISMA db push --skip-generate --schema=prisma/schema.sqlite.prisma

if [ ! -f "$DATA/.seeded" ]; then
  echo "[slipnote] first run: seeding household…"
  node node_modules/tsx/dist/cli.mjs scripts/seed.ts
  touch "$DATA/.seeded"
fi

# Print worker in the background; restart it if it ever exits.
(
  while true; do
    node node_modules/tsx/dist/cli.mjs scripts/print-worker.ts || true
    echo "[slipnote] print worker exited; restarting in 5s"
    sleep 5
  done
) &

echo "[slipnote] web app on port ${PORT}"
exec node server.js
