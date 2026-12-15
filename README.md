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

## Quick start (single container — simplest)

One container runs the web app, the print worker and a SQLite database. No Compose, no Postgres.

```bash
git clone https://github.com/celliotth/slipnote && cd slipnote
docker build -f Dockerfile.single -t slipnote .
docker run -d --name slipnote --restart unless-stopped \
  -p 43123:43123 \
  -v /mnt/user/appdata/slipnote:/data \
  slipnote
docker logs slipnote   # sign-in details are printed here on first start
```

Open `http://<server-ip>:43123` and sign in as `owner@home.local` / `partner@home.local` with the
password shown in the log (you must change it at first login). Secrets (session key, push keys) are
generated once and kept in `/data`. Optional env vars: `SLIPNOTE_SEED_PASSWORD`,
`SLIPNOTE_PUBLIC_URL`, `SLIPNOTE_SEED_PRINTER_HOST`, `PUID`/`PGID` (default `99`/`100`, Unraid's
nobody/users). Back up by copying the `/data` folder.

### Unraid app with an "update" button

Create the container from the Unraid template instead of `docker run` and it shows up in the Docker tab like
Plex or Pi-hole: an Autostart switch, an up-to-date / force update status, and a settings form.

1. A GitHub Action publishes `ghcr.io/celliotth/slipnote:latest` on every push (check the repo's Actions tab).
   Make the package **Public** (GitHub → your profile → Packages → slipnote → Package settings → Change visibility)
   so Unraid can check for updates. The image holds the app code but no secrets.
   If you keep it private, run `docker login ghcr.io -u celliotth` on Unraid with a *classic* token that has `read:packages`.
2. Copy the template, in the Unraid terminal:
   `cp /mnt/user/appdata/slipnote-src/unraid/slipnote.xml /boot/config/plugins/dockerMan/templates-user/my-slipnote.xml`
3. Remove any container you started with `docker run` (`docker rm -f slipnote`). Your data folder is kept.
4. Docker tab → **Add Container** → pick **my-slipnote** under User templates → **Apply**.
5. Later updates: when the Docker tab shows "update ready", click **apply update**.

**Not printing?** Open **More → Troubleshooting** in the app. It shows whether the print worker is running, lets you test
the connection to each printer from the server (with a plain-English reason if it fails), lists what happened to the last
slips, and has an activity log you can copy or download. The log files live in `/data/logs`, and the same lines appear in
`docker logs slipnote`.

**Space below each slip.** The cutter sits about an inch below the print head, so each slip is fed that far plus a margin
before the cut. The default of 12 lines (about 6 per inch) leaves roughly an inch under the last line. Set
`SLIPNOTE_FEED_LINES` (0 to 60) to change it; in Unraid it is the "Space below each slip" field.

**QR codes on surprise notes.** The QR is printed as a picture, so it works on any printer (set `SLIPNOTE_QR_MODE=native`
only if your printer has a working built-in QR command). It points at your **Public URL** when one is set, otherwise at the
address you last opened Slipnote with, so open the app once from the phone or computer you normally use.

### Voice notes and AI

A voice note goes through three steps: **record or type**, **speech to text** (turns the recording into words), then **the AI**
(turns the words into a tidy note and to-do items). You review it before it is saved or printed. Both services are optional:
without them you can type or dictate with your phone keyboard's microphone, and a simple built-in method still splits the text into items.

Set them in the container's advanced settings (Unraid) or as environment variables. Anything OpenAI-compatible works.

| Setting | Cloud (OpenAI) | Your own server |
|---|---|---|
| Speech-to-text address / key / model | key only, model `whisper-1` | `http://<server-ip>:8000`, model of that server |
| AI address / key / model | `https://api.openai.com/v1`, key, `gpt-4o-mini` | Ollama: `http://<server-ip>:11434/v1`, model `llama3.2:3b` |

After saving, open **More → Troubleshooting → Voice notes and AI → Test**. It says whether each service is reachable and whether the
model exists. If the AI cannot be reached, notes still work with the built-in method, and the activity log says why.

The microphone button needs a secure (HTTPS) address; browsers block the mic on plain `http://`. Over plain `http://` use your phone
keyboard's dictation to fill the text box instead.

**Notes and voice notes into to-dos.** Type a note and press **Turn into to-dos**, or record or type one on the Voice screen. Slipnote
splits it into separate to-dos and picks who each is for ("I need to do laundry and tell Rhonda to feed the dogs" gives you the
laundry and Rhonda the dogs). It works without an AI; an AI makes it better at messy speech. Change anyone with the dropdown, edit,
remove or add to-dos, then press **Process**. Each person who was given something gets a notification. Notifications need HTTPS and
the app added to their phone's home screen with notifications allowed; otherwise the to-dos still appear on their list.

**Voice and AI keys.** An admin can paste the speech-to-text and AI keys right in the app (**More, Troubleshooting, Voice notes and AI, Set up**).
They are stored encrypted in the database. Nothing needs to be set in the container. Values set in the container are still used when nothing is saved in the app.

**TV hub.** A DAKboard-style wall screen: clock, weather, shared Google or iCal calendars in colour, a photo
slideshow from a shared Google Drive folder or phone uploads, to-dos and chores, with burn-in protection and a
night mode. **More, TV hub, Set up a new screen** is a step-by-step guide: a Raspberry Pi gets one short setup line
and then never needs its memory card touched again, and any other screen just opens `/tv`. The TV shows a
code; type it in the app to connect. See [docs/tv-hub.md](docs/tv-hub.md).

**HTTPS.** The microphone button and push notifications need a secure address. See [docs/https.md](docs/https.md) for three ways to get one.

**Backups.** The single-container install saves an encrypted copy of the database every 6 hours and keeps the last 20, in the `backups`
folder inside the appdata share. Set **Backup passphrase** in the container settings (and keep a copy of it somewhere safe). To get them off the
server, point Duplicati, rclone or any backup tool you already use at that folder. Restore from **More, then Backups**: the restore is staged,
a safety copy of today's data is saved first, and it finishes when you restart the container.

**slipnote.local (optional).** Set `SLIPNOTE_MDNS=true` and switch the container's Network Type to **Host** to announce `slipnote.local` on your
network. You still add the port, for example `http://slipnote.local:43123`. This does not work on the default bridge network.

**Tests on every change.** The CI workflow runs the type check, the tests and a production build on every pull request and push to
`main`. It runs on GitHub's machines unless you set the repository variable `CI_RUNS_ON` (for example to
`["self-hosted","unraid","build"]` to use your own runners); delete the variable to go back. Pull requests from forks always run on
GitHub's machines.

Session cookies are Secure only on visits that come in over https (a tunnel or proxy that sends
`X-Forwarded-Proto: https`, or the https `SLIPNOTE_PUBLIC_URL` itself), so the same server works on plain `http://` on your LAN
and on https from outside at the same time. `SLIPNOTE_COOKIE_SECURE=true|false` overrides.

## Quick start (Unraid / any Docker host, Postgres + Compose)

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

### Board, slips, and today

- **`/today`** — Combined **Today** view: calendar events (time, title, location) plus today/overdue todos in the household time zone. Connect **Google Calendar** (OAuth, read-only) or paste an **HTTPS ICS** subscription (iCloud, Outlook published calendar, etc.). Each connection has a **Shared / Private** toggle; private events are visible only to their owner. Tokens and ICS URLs are **encrypted at rest** and never logged.
- **`/board`** — Kanban columns (To Do / In Progress / On Hold / Done). Drag on desktop; long-press then tap a column on mobile, or use the status picker. Filters: list, assignee, visibility (private lists stay owner-only).
- **`/slips`** — Recent print jobs with one-tap **Reprint** (also on home cards, inbox, and feed notes).
- **`/quick-print`** — **Quick print**: short message + template (Love Note, Thinking of You, …), emoji-safe wrapping, **print only** (no note/todo/feed). Prominent button on home. Voice has **Quick print (speak, don’t save)**. Jobs are `ephemeral`; payload files are deleted after a successful print unless `SLIPNOTE_PRINT_PURGE_EPHEMERAL=false`.
- **Photo print** — On **Quick print** and **Notes**, attach or take a photo: crop/rotate, brightness/contrast, Floyd–Steinberg or Atkinson dither at printer width, live receipt preview, then print. Uploads capped at **2.5 MB**; EXIF is stripped server-side.
- **Send to partner** — From **Notes**, send a note to the other household user (not saved to the shared feed). Delivery respects your partner’s mode and presence (below). Optional **force print** / **phone only** override on send.
- **Surprise notes** — **`/surprise`**: compose text, voice transcript, optional photo; the printer gets only a **QR + teaser** (no secret on paper). Scan opens **`/reveal/sur_<token>`** (`SLIPNOTE_PUBLIC_URL`). Options: recipient-only, unlock time, expiry, one-time view, revoke. Sender sees opened status and gets a push on first open. Schedule via **Scheduled notes → Surprise**.
- **Today slip** — One receipt: **Calendar** section first, then **Tasks** (events before todos). Uses household TZ on the slip header. Daily auto-print uses the same combined layout (shared calendars + shared list tasks only). `print-worker` syncs calendars on `SLIPNOTE_CALENDAR_SYNC_INTERVAL_MS` (default 15 min).

#### Google Calendar OAuth (operator setup)

You supply your own Google Cloud OAuth client — Slipnote never ships shared credentials.

1. Open [Google Cloud Console](https://console.cloud.google.com/) → create or select a project.
2. **APIs & Services → Library** → enable **Google Calendar API**.
3. **OAuth consent screen** — External (or Internal for Workspace), add test users if in testing mode.
4. **Credentials → Create credentials → OAuth client ID** → type **Web application**.
5. **Authorized redirect URIs** — add exactly:
   - `https://<your-slipnote-host>/api/calendar/google/callback`  
   (must match `SLIPNOTE_PUBLIC_URL`; or set `SLIPNOTE_GOOGLE_REDIRECT_URI` explicitly).
6. Copy **Client ID** and **Client secret** into `.env`:

```env
SLIPNOTE_PUBLIC_URL=https://slipnote.yourdomain.com
SLIPNOTE_GOOGLE_CLIENT_ID=….apps.googleusercontent.com
SLIPNOTE_GOOGLE_CLIENT_SECRET=GOCSPX-…
# Optional: dedicated encryption key for calendar secrets (else uses SLIPNOTE_SESSION_SECRET)
# SLIPNOTE_CALENDAR_SECRET=$(openssl rand -hex 32)
```

7. Restart **app** and **worker** (`docker compose up -d`). On `/today`, tap **Connect Google**. Scope is **calendar.readonly** only.

**ICS subscriptions:** paste the HTTPS calendar URL on `/today`. Feeds must be public HTTPS (no LAN/metadata URLs). Private calendars stay owner-only when the source is marked Private.

### Web Push & partner notes

`setup.sh` generates **VAPID** keys into `.env`:

| Variable | Purpose |
|----------|---------|
| `SLIPNOTE_VAPID_PUBLIC_KEY` / `SLIPNOTE_VAPID_PRIVATE_KEY` | Web Push signing (generated on first `./setup.sh`) |
| `SLIPNOTE_VAPID_SUBJECT` | Contact URI (default `mailto:owner@home.local`) |

The PWA registers `/sw.js`, subscribes on first visit (after notification permission), and sends a **presence heartbeat** every 5 minutes while open. Tapping a notification opens `/sent/{id}` with the note.

**iOS (16.4+):** Add Slipnote to the **Home Screen** (Safari → Share → Add to Home Screen), then allow notifications when prompted. Push does **not** work from a normal Safari tab — only the installed PWA.

**Android / desktop Chromium:** Install or “Install app” when offered; grant notification permission.

**Recipient delivery mode** (Settings → *Notes to partner*):

| Mode | Behavior |
|------|----------|
| **Auto** (default) | If recipient is **home** → print the note and push *You have a note — go check the printer*. If **away** → **no print**; push includes the note body. |
| **Print + notify** | Always print and push the short alert. |
| **Phone only** | Push only (full note when away-style payload applies). |

**Home vs away** uses only a binary flag (not GPS):

1. Request IP matches household **home CIDRs** or optional **home public IP** (comma-separated, Settings → *Home network*).
2. Recent PWA heartbeat from that IP (`presenceStaleMinutes`, default 15).
3. Optional manual **I’m home / I’m away** override (expires after 24h unless cleared).
4. Schema field `homeassistantWebhookUrl` reserved for a future Home Assistant `person` webhook.

When you reach Slipnote via **Cloudflare Tunnel**, tunnel client IPs are not LAN — set `homePublicIps` to your home WAN IP **only if** phones still hit the LAN URL for heartbeats, or rely on manual Home/Away.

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

## Printer health, morning slip, and household extras

| Variable | Default | Purpose |
|----------|---------|---------|
| `SLIPNOTE_PRINTER_HEALTH_INTERVAL_MS` | `120000` | Worker ESC/POS health poll interval |
| Household settings API | — | `weatherEnabled` + lat/lon (Open-Meteo), `quoteEnabled`, `verseEnabled` (`KJV` / `WEB`) |

## Inbound email / SMS to print (optional, off by default)

| Variable | Purpose |
|----------|---------|
| `SLIPNOTE_INBOUND_EMAIL_ENABLED` | Set `true` to expose `POST /api/inbound/mailgun` |
| `SLIPNOTE_INBOUND_SMS_ENABLED` | Set `true` to expose `POST /api/inbound/twilio` |
| `SLIPNOTE_INBOUND_DEFAULT_HOUSEHOLD` | Household id when webhooks lack routing metadata |

Configure allowlists and rotate encrypted webhook secrets in **Printer settings** (inbound email/SMS panels) or via `/api/inbound/config`. Full operator steps: [`docs/inbound-webhooks.md`](docs/inbound-webhooks.md). Rate limit: **30 requests/minute/IP** on inbound routes; guest and integration tokens use per-token limits (**30–60/min**).

## Integrations (Siri / Home Assistant)

- Mint hashed API tokens (`print_note`, `print_today`, `add_todo`) at `/api/integrations/tokens`.
- Call `POST /api/integrations/v1/*` with `Authorization: Bearer slip_…`.
- Examples: `docs/shortcuts/print-note.shortcut.md`, `docs/home-assistant/rest-print-today.yaml`.

## Guest links & multi-printer routing

- **Guest links** — time-limited hashed tokens; `POST /api/guest/print` (**30/min** per link).
- **Printer roles** — `DEFAULT`, `KITCHEN`, `OFFICE`; shopping slips auto-route to `KITCHEN` when set.
- **Setup wizard** — `/setup` scans subnet prefix on port **9100** (max **64** hosts per scan).
- Household **theme** (`warm` / `slate` / `forest`) in **Printer settings → Appearance** (applied app-wide via CSS).

## First-run setup

New households start with `setupCompleted: false` — signed-in users are redirected to **`/setup`** (LAN scan + save printer) until they tap **Finish setup**. Skip via **Settings** any time.

## Smoke test (fake TCP printer)

```bash
export DATABASE_URL=file:./.smoke.db
npx prisma db push --schema=prisma/schema.sqlite.prisma
npm run db:seed
npm run smoke:e2e
```

Uses loopback **127.0.0.1:19100** and exercises todo, Today slip (ICS cache fixture), quick print, partner note, and scheduled note printing.

## v1 limits

- Multi-household schema; seed creates one home
- Remote print agent: interface only
- SQLite profile uses `db push` (not full migration parity with Postgres)

## Tests

```bash
npm test
```

Covers column wrap (32/48), ESC/POS cut command, password hashing, **partner note delivery** (`decideNoteDelivery`), and **1-bit dither** (Floyd–Steinberg / Atkinson).