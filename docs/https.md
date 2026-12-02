# Secure (https) address for Slipnote, using Nginx Proxy Manager

Slipnote works over plain `http://` on your home network. Two features need a secure `https://` address, because phone browsers refuse them
otherwise:

- the **microphone button** on the Voice screen (you can type or dictate instead),
- **phone notifications**, such as "Chris added to your to-do list".

This guide sets up a trusted https address that works **only inside your home**, using Nginx Proxy Manager (NPM) and Pi-hole. Nothing is opened to
the internet. Do it once; it takes about 20 minutes.

**What you need:** NPM and Pi-hole already running on the Unraid server, and a **domain name** (see step 1: a free one works).

## 1. Pick a name

A certificate has to be for a real name. The name can point at your home server only; nobody outside can reach it.

- **Free:** make a name at [duckdns.org](https://www.duckdns.org), such as `smithhome.duckdns.org`. Copy your DuckDNS **token**. Use a name like
  `slipnote.smithhome.duckdns.org` for Slipnote.
- **Or** use a domain you own (about $10 a year), for example `slipnote.yourdomain.com`, with DNS managed at Cloudflare.

In the steps below, `slipnote.example.com` stands for the name you chose.

## 2. Get a certificate in NPM (DNS challenge)

The DNS challenge proves you own the name without opening anything on your network.

1. In NPM choose **SSL Certificates**, then **Add SSL Certificate**, then **Let's Encrypt**.
2. **Domain Names:** `slipnote.example.com`.
3. Turn on **Use a DNS Challenge**. Pick **DuckDNS** (or **Cloudflare**) as the provider.
4. Paste the token into **Credentials File Content** where it shows the example (for DuckDNS: `dns_duckdns_token=YOUR-TOKEN`).
5. Agree to the terms and **Save**. It takes a minute. You get a certificate that renews itself.

## 3. Point the name at Slipnote

1. In NPM choose **Hosts**, then **Proxy Hosts**, then **Add Proxy Host**.
2. **Domain Names:** `slipnote.example.com`.
3. **Scheme:** `http`. **Forward Hostname / IP:** `192.168.12.232`. **Forward Port:** `43123`.
4. Turn on **Websockets Support** and **Block Common Exploits**.
5. Open the **SSL** tab. Choose the certificate from step 2. Turn on **Force SSL** and **HTTP/2 Support**. **Save**.

## 4. Tell your network where the name lives (Pi-hole)

On your home network the name should lead to NPM, not to the internet.

1. In Pi-hole open **Local DNS**, then **DNS Records** (called **Local DNS Records** in older versions).
2. Add **Domain** `slipnote.example.com` and **IP Address** = the address of the machine running NPM.
3. Make sure your phones and computers use Pi-hole for DNS (set it as the DNS server in your router's DHCP settings).

**Watch out on Unraid:** the Unraid web page already uses ports 80 and 443. If NPM is also asking for them it will not start, or it will end up
on odd ports like 1880 and 18443, which breaks the plain `https://name` address. The clean fix is to give the NPM container its own address on
your network (in its settings, set **Network Type** to **br0** and pick a free IP such as `192.168.12.240`). Then use that IP in step 4.

## 5. Check it

1. On a phone connected to your Wi-Fi, open `https://slipnote.example.com`. You should see the padlock and the Slipnote sign-in page.
2. Open **More, then Troubleshooting**. **Secure connection** should say it is secure.
3. **iPhone:** in Safari choose **Share, then Add to Home Screen**, open the new icon, and allow notifications when asked. (iPhones only deliver
   web notifications to a home-screen app.) **Android:** use the browser menu to install the app, and allow notifications.
4. Sign in again on each phone using the new address. The microphone button and notifications now work.

Nothing needs to change in the Slipnote container. QR codes on surprise notes use whichever address you opened Slipnote with. If you want them to
always use the new address, set **Public URL** in the container settings to `https://slipnote.example.com`.

## If something does not work

- **"Site can't be reached":** the phone is not using Pi-hole. Check the phone's DNS, or turn off any private DNS or VPN.
- **Certificate warning:** the certificate was made for a different name than the one you typed. Open the exact name from step 1.
- **Works at home only:** that is by design. Away from home the name does not lead anywhere. If you later want to use Slipnote from outside, add
  Tailscale (free) to the phones rather than opening a port.
- **NPM says the DNS challenge failed:** the token is wrong or has extra spaces. Paste it again.

## Other ways, if you ever change your mind

- **Tailscale:** install it on the server and phones, then run `tailscale serve --bg 43123` on the server. Tailscale prints an `https://` address.
- **Cloudflare Tunnel:** gives an https address that works anywhere, but it puts Slipnote on the internet, so add a Cloudflare Access rule.
