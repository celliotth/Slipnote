# Slipnote

Self-hosted todos, tracking, and sweet notes — with one-tap printing to ESC/POS thermal receipt printers on your LAN (e.g. NetumScan 80mm over Ethernet port **9100**).

Mobile-first **PWA** for two household users. Ships as **Docker Compose** (Unraid-friendly) with optional **Cloudflare Tunnel**. The same stack runs on **Raspberry Pi** (multi-arch images).

> **Rename later:** product name lives in `packages/config/src/brand.ts` only.

## Architecture (portable)

| Layer | Location | Notes |
|--------|-----------|--------|
| Web UI | `src/app` | Next.js PWA |
| HTTP API | `src/app/api` | Auth required; **no** public print endpoint |
| Print formatting | `packages/print-engine` | Pure TypeScript ESC/POS — no Next dependency |
| Print queue worker | `scripts/print-worker.ts` | Same entrypoint in Docker, Pi, or future desktop app |
| Brand / defaults | `packages/config` | Single rename point |
| Data | PostgreSQL | `docker-compose` volume `slipnote_pg` |

```
Phone (PWA) → app:43123 → enqueue job → worker → TCP :9100 → Printer
```

### Planned native desktop packaging

v1 is Docker-first, but the repo is structured so a **tray app** (Windows / macOS / Linux) can:

1. Spawn **embedded Postgres** (or SQLite later) + `node server.js` (Next standalone).
2. Run `scripts/print-worker.ts` as a child process.
3. Import only `@slipnote/print-engine` + `@slipnote/config` for any local tooling.

Likely paths (not shipped in v1):

- **Tauri** or **Electron** shell + bundled Node standalone build.
- **pkg / nexe** single binary for headless Pi installs without Compose.
- OS installers that register as a login item and expose `localhost:43123`.

Build multi-arch images today with `docker-bake.hcl` (`linux/amd64`, `linux/arm64`, `linux/arm/v7`).

## Quick start (any Docker host)

```bash
cp .env.example .env
# Edit: SLIPNOTE_SESSION_SECRET (32+ random chars), POSTGRES_PASSWORD, printer IP for seed

docker compose up -d --build
docker compose exec app npx prisma migrate deploy
docker compose exec app npm run db:seed
```

Open `http://<server-ip>:43123` — add to home screen on phones.

Default seed users (change password via env):

- `owner@home.local`
- `partner@home.local`
- Password: `changeme` (or `SLIPNOTE_SEED_PASSWORD`)

### Printer setup

1. Open **Printer** in the app.
2. Set your printer **IP** (e.g. `192.168.1.50`), port **9100**, width **80mm**, columns **48** (or 42).
3. **Test print** — check job status on the same page.

Dev without hardware:

```env
SLIPNOTE_PRINT_DEV_MODE=file
SLIPNOTE_PRINT_DEV_FILE=/data/print-dev.bin
```

Raw ESC/POS accumulates in the volume for inspection.

## Unraid

1. Create an app folder, clone this repo, create `.env`.
2. In **Docker Compose**, set stack path to this repo.
3. Map port `43123`, persist volumes `slipnote_pg` and `slipnote_data`.
4. Run migrate + seed once (see Quick start).
5. Point phones at `http://<unraid-ip>:43123` or your tunnel URL.

No Unraid-specific code — only compose + volumes.

## Cloudflare Tunnel (optional)

```bash
# In .env: CLOUDFLARE_TUNNEL_TOKEN=<from Cloudflare Zero Trust dashboard>
docker compose --profile tunnel up -d
```

Set `SLIPNOTE_PUBLIC_URL` to the tunnel hostname. No router port forwarding.

## Multi-arch image build

```bash
docker buildx create --use
docker buildx bake
```

## Development

```bash
npm install
export DATABASE_URL=postgresql://slipnote:slipnote@localhost:5432/slipnote
export SLIPNOTE_SESSION_SECRET=$(openssl rand -hex 32)
npm run db:push
npm run db:seed
npm run dev
npm run worker:print
npm test
```

Static UI screenshot (no DB): `http://localhost:43123/demo`

## Auth & security

- bcrypt password hashes
- iron-session cookies
- CSRF on mutating API routes (`x-csrf-token`)
- Login rate limiting by email + IP
- Print enqueue requires session

## v1 limits

- QR / logo on notes: preview placeholder (full 1-bit GS v 0 raster not yet wired)
- Multi-household schema; seed creates one home
- Remote print agent: interface only
- Recurring field stored; no cron expansion yet

## Tests

```bash
npm test
```

Covers column wrap (32/48), ESC/POS cut command, password hashing.