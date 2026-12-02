# Secure (HTTPS) access for Slipnote

Slipnote works over plain `http://` on your home network. Two things need a secure `https://` address, because
phone browsers refuse them otherwise:

- the **microphone button** on the Voice screen (you can type or dictate instead),
- **push notifications**, such as "Chris added to your to-do list" (the to-do itself still shows up either way).

Pick **one** of these. Each gives Slipnote a real, trusted address.

## Option 1: Tailscale (easiest, free, nothing exposed to the internet)

1. Install **Tailscale** on the Unraid server (Community Apps has a plugin) and on each phone and computer, signed in to the same account.
2. On the server, run: `tailscale serve --bg 43123`
3. Tailscale prints an address like `https://junkyard.your-tailnet.ts.net`. Open it on a phone that has Tailscale turned on.
4. In the Slipnote container settings, set **Public URL** to that address.

Trade-off: a device needs the Tailscale app turned on to reach Slipnote, at home or away.

## Option 2: Cloudflare Tunnel (works anywhere, no app needed on phones)

Needs a domain name that is managed in Cloudflare.

1. In Cloudflare Zero Trust, create a tunnel and copy its token.
2. In Unraid, add the **cloudflared** container with that token.
3. In the tunnel, add a public hostname such as `slipnote.example.com` that points to `http://192.168.12.232:43123`.
4. Set **Public URL** in the Slipnote container to `https://slipnote.example.com`.
5. Strongly recommended: add a Cloudflare **Access** policy so only your family can open it. Slipnote is then reachable from the internet.

## Option 3: Nginx Proxy Manager at home (trusted certificate, stays on your network)

Needs a domain name, used only to get the certificate.

1. In Nginx Proxy Manager, request a Let's Encrypt certificate for `slipnote.example.com` using the **DNS challenge**.
2. Add a proxy host for `slipnote.example.com` that points to `192.168.12.232` port `43123`, with that certificate.
3. In Pi-hole, add a local DNS record `slipnote.example.com` that points to Nginx Proxy Manager's address.
4. Set **Public URL** in the Slipnote container to `https://slipnote.example.com`.

## After it works

- Open **More, then Troubleshooting**. The **Secure connection** line should say it is on.
- On an iPhone: open the address in Safari, choose **Share, then Add to Home Screen**, open the new icon, and allow notifications when asked.
  (iPhones only deliver web notifications to a home-screen app.)
- On Android: install the app from the browser menu, and allow notifications.
- Surprise-note QR codes use the **Public URL**, so they will open on any phone that can reach that address.
