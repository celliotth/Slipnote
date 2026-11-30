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
  cat > .env <<EOF
POSTGRES_PASSWORD=${POSTGRES_PASSWORD}
SLIPNOTE_SESSION_SECRET=${SESSION_SECRET}
SLIPNOTE_HTTP_PORT=43123
SLIPNOTE_SEED_PRINTER_HOST=192.168.1.50
# SLIPNOTE_SEED_PASSWORD=   # optional; if unset a random password prints during seed
# CLOUDFLARE_TUNNEL_TOKEN=
EOF
  echo "Wrote .env"
fi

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

echo "Seeding household (watch for one-time password in output below)…"
docker compose exec -T app npm run db:seed

HOST_IP="$(hostname -I 2>/dev/null | awk '{print $1}' || echo '127.0.0.1')"
PORT="$(grep -E '^SLIPNOTE_HTTP_PORT=' .env | cut -d= -f2 || echo 43123)"
echo ""
echo "Slipnote is up: http://${HOST_IP}:${PORT:-43123}"
echo "Voice (optional): docker compose --profile whisper up -d"
echo "  then set SLIPNOTE_TRANSCRIBE_URL=http://whisper:9000/v1 in .env and restart app"
echo "LLM structuring (optional): docker compose --profile ollama up -d"
echo "  SLIPNOTE_LLM_ENABLED=true, pull model: docker compose exec ollama ollama pull llama3.2:3b"
echo "Tunnel: set CLOUDFLARE_TUNNEL_TOKEN in .env then: docker compose --profile tunnel up -d"