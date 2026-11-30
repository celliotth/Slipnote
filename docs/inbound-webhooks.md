# Inbound email & SMS to print (operations)

## Enable on the server

```env
SLIPNOTE_INBOUND_EMAIL_ENABLED=true
SLIPNOTE_INBOUND_SMS_ENABLED=true   # optional
SLIPNOTE_INBOUND_DEFAULT_HOUSEHOLD=<household-cuid>   # required unless you pass routing on each webhook
SLIPNOTE_PUBLIC_URL=https://your-slipnote-host   # Twilio signature validation
```

Restart **app** after changing env flags (routes return `404` when disabled).

## Mailgun (email)

1. In Slipnote **Printer settings → Inbound email**, enable, set **allowlist** (comma-separated sender emails), save **rotate secret** and copy the signing secret.
2. In Mailgun, create a **route** → forward to `https://<host>/api/inbound/mailgun` as `multipart/form-data`.
3. Store the same signing secret in Mailgun (Mailgun uses `timestamp`, `token`, `signature` — Slipnote verifies HMAC-SHA256).
4. Optional: add form field **`X-Household-Id`** if you run multiple households on one host; otherwise set `SLIPNOTE_INBOUND_DEFAULT_HOUSEHOLD`.
5. Body printed from `stripped-text` or `body-plain`; subject becomes the job label prefix.

**Rate limit:** 30 requests/minute per client IP.

## Cloudflare Email Routing

Cloudflare does not deliver Mailgun-style signatures. Use **Mailgun inbound** on a subdomain, or a Worker that translates to Mailgun-compatible POSTs — not supported natively in v1.

## Twilio (SMS)

1. Enable in settings → **Inbound SMS** with E.164 allowlist (e.g. `+15551234567`).
2. Configure Twilio **Messaging** webhook: `POST https://<host>/api/inbound/twilio` (`application/x-www-form-urlencoded`).
3. Twilio auth uses `X-Twilio-Signature` against the full URL (`SLIPNOTE_PUBLIC_URL` + path) — keep env URL in sync with the dashboard.
4. Message body is printed; sender must be on the allowlist.

**Rate limit:** 30 requests/minute per IP.

## Security

- Webhook secrets are **encrypted at rest** (`encryptAtRest`); rotation in settings replaces ciphertext.
- Sender allowlists are strict — unknown senders get `403`.
- Inbound routes **do not** use session cookies; only signature + allowlist.