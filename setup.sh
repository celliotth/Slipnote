#!/usr/bin/env bash
# Slipnote multi-container setup (Postgres + app + worker via docker compose).
# For the simple ONE-container install, see README "Quick start (single container)".
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
cd "$ROOT"

if ! command -v docker >/dev/null 2>&1; then
  echo "Docker is required. Install Docker on your host first."
  exit 1
fi

# Find a working Compose: v2 plugin (`docker compose`) or standalone v1/v2 (`docker-compose`).
if docker compose version >/dev/null 2>&1; then
  COMPOSE=(docker compose)
elif command -v docker-compose >/dev/null 2>&1; then
  COMPOSE=(docker-compose)
else
  cat <<'MSG'
Docker Compose was not found (neither `docker compose` nor `docker-compose`).
  Unraid: install the "Docker Compose Manager" plugin from Community Apps, or
          skip Compose entirely and use the single-container install:
            docker build -f Dockerfile.single -t slipnote .
            docker run -d --name slipnote -p 43123:43123 -v /mnt/user/appdata/slipnote:/data slipnote
  Other hosts: https://docs.docker.com/compose/install/linux/
MSG
  exit 1
fi

if [[ ! -f .env ]]; then
  echo "Creating .env with generated secrets…"
  SESSION_SECRET="$(openssl rand -hex 32)"
  POSTGRES_PASSWORD="$(openssl rand -hex 16)"
  # Generate VAPID keys in a throwaway container — no bind mount, no npm install.
  VAPID_KEYS="$(docker run --rm node:22-bookworm-slim node -e '
    const c=require("crypto");const e=c.createECDH("prime256v1");e.generateKeys();
    console.log(e.getPublicKey().toString("base64url"));
    const k=e.getPrivateKey();console.log(Buffer.concat([Buffer.alloc(32-k.length),k]).toString("base64url"));')"
  VAPID_PUBLIC="$(echo "$VAPID_KEYS" | sed -n '1p')"
  VAPID_PRIVATE="$(echo "$VAPID_KEYS" | sed -n '2p')"
  cat > .env <<EOT
POSTGRES_PASSWORD=${POSTGRES_PASSWORD}
SLIPNOTE_SESSION_SECRET=${SESSION_SECRET}
SLIPNOTE_HTTP_PORT=43123
SLIPNOTE_SEED_PRINTER_HOST=192.168.1.50
SLIPNOTE_VAPID_PUBLIC_KEY=${VAPID_PUBLIC}
SLIPNOTE_VAPID_PRIVATE_KEY=${VAPID_PRIVATE}
SLIPNOTE_VAPID_SUBJECT=mailto:owner@home.local
# SLIPNOTE_HOME_PUBLIC_IPS=203.0.113.10
# SLIPNOTE_PUBLIC_URL=https://slipnote.yourdomain.com
# SLIPNOTE_SEED_PASSWORD=   # optional; if unset a random password prints during seed
# CLOUDFLARE_TUNNEL_TOKEN=  # only needed with: --profile tunnel
EOT
  echo "Wrote .env"
fi

# shellcheck disable=SC1091
set -a && source .env && set +a

echo "Building and starting Slipnote (Postgres + app + print worker)…"
"${COMPOSE[@]}" up -d --build

echo "Waiting for database…"
for _ in $(seq 1 60); do
  if "${COMPOSE[@]}" exec -T db pg_isready -U slipnote >/dev/null 2>&1; then
    break
  fi
  sleep 2
done

echo "Running migrations…"
"${COMPOSE[@]}" exec -T app node node_modules/prisma/build/index.js migrate deploy

echo "Seeding household (sign-in details below)…"
"${COMPOSE[@]}" exec -T app node node_modules/tsx/dist/cli.mjs scripts/seed.ts

HOST_IP="$(hostname -I 2>/dev/null | awk '{print $1}' || echo '127.0.0.1')"
PORT="${SLIPNOTE_HTTP_PORT:-43123}"
PUBLIC="${SLIPNOTE_PUBLIC_URL:-}"

echo ""
echo "══════════════════════════════════════════════════════════════"
echo "  Slipnote is running"
if [[ -n "$PUBLIC" ]]; then
  echo "  Share with your partner: ${PUBLIC}"
else
  echo "  LAN: http://${HOST_IP}:${PORT}"
  echo "  Set SLIPNOTE_PUBLIC_URL in .env when using Cloudflare Tunnel."
fi
echo ""
echo "  Sign in with owner@home.local or partner@home.local"
echo "  Password: printed in the seed output above (change it on first login)."
echo "══════════════════════════════════════════════════════════════"
echo ""
echo "Voice (optional): ${COMPOSE[*]} --profile whisper up -d"
echo "LLM (optional):   ${COMPOSE[*]} --profile ollama up -d"
echo "Tunnel:           ${COMPOSE[*]} --profile tunnel up -d"
