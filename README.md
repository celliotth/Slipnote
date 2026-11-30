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

## Quick start (Unraid / any Docker host)

**Origin repo:** `https://origin.cursor.com/git/celliotth/tmp-b2df4941f3c9aed3.git`

```bash
git clone https://origin.cursor.com/git/celliotth/tmp-b2df4941f3c9aed3.git slipnote
cd slipnote
./setup.sh
```

`setup.sh` creates `.env` with strong secrets, builds Compose, migrates, and seeds.  
If you omit `SLIPNOTE_SEED_PASSWORD`, the **one-time household password** is printed in the seed logs — save it.

Logins: `owner@home.local` and `partner@home.local` → **forced password change** on first sign-in.

Open `http://<server-ip>:43123` — or your `SLIPNOTE_PUBLIC_URL` when using a tunnel.

### Getting your partner set up

1. Run `./setup.sh` and **save the seed log** — it lists **Owner** and **Partner** emails with the one-time password.
2. Set `SLIPNOTE_PUBLIC_URL=https://your-tunnel-host` in `.env` before seed (or update and restart) so links and the PWA manifest match what she bookmarks.
3. On her phone, open that URL in **Safari** (iOS) or **Chrome** (Android), sign in as `partner@home.local`, and set a new password when prompted.
4. Follow the **Add to Home Screen** banner at the top of the app.
5. She can use **Voice**, **Feed** (shared notes), **Board** (To Do / In Progress / On Hold / Done), and **Inbox** (open vs done by status).

**Private notes:** toggle **🔒 Private** when composing — only that person sees them in feed/search; the server blocks partners from reprint/print APIs too.

| Account | Email |
|---------|--------|
| Owner | `owner@home.local` |
| Partner | `partner@home.local` |

### Lighter Pi profile (SQLite, no Postgres container)

```bash
docker compose -f docker-compose.sqlite.yml up -d --build
docker compose -f docker-compose.sqlite.yml exec app npm run db:seed
```

Uses `prisma/schema.sqlite.prisma` + `file:/data/slipnote.db` on the shared volume.

### Voice notes (phone PWA)

Open **Voice** from the home screen: big mic (tap to start/stop), or type text. Works in iOS Safari and Android Chrome; falls back to typing if the mic is denied.

| Provider | Enable |
|----------|--------|
| **Local Whisper** (default self-host) | `docker compose --profile whisper up -d` and `SLIPNOTE_TRANSCRIBE_URL=http://whisper:9000/v1` |
| **OpenAI-compatible transcription** | `SLIPNOTE_TRANSCRIBE_URL` + `SLIPNOTE_TRANSCRIBE_API_KEY` (or `OPENAI_API_KEY`) |
| **Ollama structuring** | `docker compose --profile ollama up -d`, `SLIPNOTE_LLM_ENABLED=true`, `SLIPNOTE_LLM_BASE_URL=http://ollama:11434/v1`, pull `llama3.2:3b` |
| **Cloud LLM** | `SLIPNOTE_LLM_BASE_URL` + `SLIPNOTE_LLM_API_KEY` (OpenAI-compatible `/chat/completions`) |
| **No LLM** | Omit LLM vars — heuristic parser splits actions and due dates (“Friday”, “tomorrow”) |

Audio is deleted after transcription by default (`SLIPNOTE_VOICE_DELETE_AUDIO=false` to keep). Transcribe/structure endpoints are rate-limited per user.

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

- Multi-household schema; seed creates one home
- Remote print agent: interface only
- SQLite profile uses `db push` (not full migration parity with Postgres)

## Tests

```bash
npm test
```

Covers column wrap (32/48), ESC/POS cut command, password hashing.