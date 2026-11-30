#!/usr/bin/env bash
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
cd "$ROOT"

if ! command -v docker >/dev/null 2>&1; then
  echo "Docker is required. Install Docker / Compose on Unraid or your host first."
  exit 1
fi

if [[ ! -f .env ]]; then
  echo "Creating .env with generated secrets…"
  SESSION_SECRET="$(openssl rand -hex 32)"
  POSTGRES_PASSWORD="$(openssl rand -hex 16)"
  VAPID_KEYS="$(node -e "const w=require('web-push');const k=w.generateVAPIDKeys();console.log(k.publicKey+'\\n'+k.privateKey);")"
  VAPID_PUBLIC="$(echo "$VAPID_KEYS" | sed -n '1p')"
  VAPID_PRIVATE="$(echo "$VAPID_KEYS" | sed -n '2p')"
  cat > .env <<EOF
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
# CLOUDFLARE_TUNNEL_TOKEN=
EOF
  echo "Wrote .env"
fi

# shellcheck disable=SC1091
set -a && source .env && set +a

echo "Building and starting Slipnote (Postgres + app + print worker)…"
docker compose up -d --build

echo "Waiting for database…"
for _ in $(seq 1 60); do
  if docker compose exec -T db pg_isready -U slipnote >/dev/null 2>&1; then
    break
  fi
  sleep 2
done

echo "Running migrations…"
docker compose exec -T app npx prisma migrate deploy

echo "Seeding household (sign-in details below)…"
docker compose exec -T app npm run db:seed

HOST_IP="$(hostname -I 2>/dev/null | awk '{print $1}' || echo '127.0.0.1')"
PORT="${SLIPNOTE_HTTP_PORT:-43123}"
PUBLIC="${SLIPNOTE_PUBLIC_URL:-}"

echo ""
echo "══════════════════════════════════════════════════════════════"
echo "  Slipnote is running"
if [[ -n "$PUBLIC" ]]; then
  echo "  Share with your partner: ${PUBLIC}"
  echo "  (PWA + manifest use this URL)"
else
  echo "  LAN: http://${HOST_IP}:${PORT}"
  echo "  Set SLIPNOTE_PUBLIC_URL in .env when using Cloudflare Tunnel."
fi
echo ""
echo "  Partner sign-in:"
echo "    Email:    partner@home.local"
echo "    Password: see seed output above (same as owner until changed)"
echo "  On her phone: open the URL → Sign in → Add to Home Screen banner"
echo "══════════════════════════════════════════════════════════════"
echo ""
echo "Voice (optional): docker compose --profile whisper up -d"
echo "LLM (optional): docker compose --profile ollama up -d"
echo "Tunnel: docker compose --profile tunnel up -d"