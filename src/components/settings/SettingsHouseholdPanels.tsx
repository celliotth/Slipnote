"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { clientApi, type PrinterWire } from "@/lib/client-api";

type HouseholdState = Awaited<ReturnType<typeof clientApi.householdSettings>>["household"];

export function SettingsHouseholdPanels({
  onMessage,
  printers,
  onPrintersChange,
}: {
  onMessage: (msg: string) => void;
  printers: PrinterWire[];
  onPrintersChange: () => Promise<void>;
}) {
  const [h, setH] = useState<HouseholdState | null>(null);
  const [emailOn, setEmailOn] = useState(false);
  const [emailList, setEmailList] = useState("");
  const [smsOn, setSmsOn] = useState(false);
  const [smsList, setSmsList] = useState("");
  const [rotatedMailgun, setRotatedMailgun] = useState<string | null>(null);
  const [tokens, setTokens] = useState<
    { id: string; label: string; scopes: string; lastUsedAt: string | null }[]
  >([]);
  const [tokenLabel, setTokenLabel] = useState("Home Assistant");
  const [plainToken, setPlainToken] = useState<string | null>(null);
  const [guestLinks, setGuestLinks] = useState<
    { id: string; label: string; expiresAt: string }[]
  >([]);
  const [plainGuest, setPlainGuest] = useState<string | null>(null);

  const load = useCallback(async () => {
    const [settings, inbound, tok, links] = await Promise.all([
      clientApi.householdSettings(),
      clientApi.inboundConfig(),
      clientApi.apiTokens(),
      clientApi.guestLinks(),
    ]);
    setH(settings.household);
    setEmailOn(inbound.email?.enabled ?? false);
    setEmailList(inbound.email?.allowlist ?? "");
    setSmsOn(inbound.sms?.enabled ?? false);
    setSmsList(inbound.sms?.allowlist ?? "");
    setTokens(tok.tokens);
    setGuestLinks(links.links);
    if (settings.household.theme) {
      document.documentElement.dataset.theme = settings.household.theme;
    }
  }, []);

  useEffect(() => {
    load().catch(() => undefined);
  }, [load]);

  if (!h) return null;

  async function saveExtras() {
    await clientApi.patchHouseholdSettings({
      weatherEnabled: h!.weatherEnabled,
      weatherLat: h!.weatherLat,
      weatherLon: h!.weatherLon,
      quoteEnabled: h!.quoteEnabled,
      verseEnabled: h!.verseEnabled,
      verseBundle: h!.verseBundle,
    });
    onMessage("Morning slip extras saved");
  }

  async function saveTheme(theme: "warm" | "slate" | "forest") {
    await clientApi.patchHouseholdSettings({ theme });
    setH({ ...h!, theme });
    document.documentElement.dataset.theme = theme;
    onMessage("Theme saved");
  }

  async function saveInbound(channel: "email" | "sms") {
    const res = await clientApi.patchInboundConfig({
      channel,
      enabled: channel === "email" ? emailOn : smsOn,
      allowlist: channel === "email" ? emailList : smsList,
      rotateSecret: true,
    });
    if (res.rotatedSecret) {
      setRotatedMailgun(res.rotatedSecret);
      onMessage(`${channel} saved — copy new webhook secret below`);
    } else {
      onMessage(`${channel} config saved`);
    }
  }

  async function mintToken() {
    const res = await clientApi.createApiToken({
      label: tokenLabel,
      scopes: ["print_note", "print_today", "add_todo"],
    });
    setPlainToken(res.plainToken);
    await load();
    onMessage("Token created — copy it now");
  }

  async function mintGuest() {
    const res = await clientApi.createGuestLink({ label: "Family guest" });
    setPlainGuest(res.plainToken);
    await load();
    onMessage("Guest link created");
  }

  return (
    <>
      <details className="settings-group border-b border-[var(--line)]">
        <summary className="flex items-center justify-between py-4 outline-none focus-visible:bg-[var(--surface)]">
          <h2 className="text-[15px] font-medium">Appearance</h2>
          <svg viewBox="0 0 24 24" className="chev h-4 w-4 text-[var(--muted)]" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden><path d="M9 6l6 6-6 6" /></svg>
        </summary>
        <div className="pb-5">
        <div className="mt-2 flex gap-2">
          {(["warm", "slate", "forest"] as const).map((t) => (
            <button
              key={t}
              type="button"
              onClick={() => saveTheme(t).catch((e) => onMessage(e.message))}
              className={`flex-1 rounded-lg py-2 text-xs capitalize ${
                h.theme === t ? "bg-amber-500 text-stone-950" : "bg-stone-800"
              }`}
            >
              {t}
            </button>
          ))}
        </div>
        <Link href="/setup" className="mt-3 block text-center text-xs text-amber-400">
          Setup wizard (LAN printer scan) →
        </Link>
      </div>
      </details>

      <details className="settings-group border-b border-[var(--line)]">
        <summary className="flex items-center justify-between py-4 outline-none focus-visible:bg-[var(--surface)]">
          <h2 className="text-[15px] font-medium">Morning / Today slip extras</h2>
          <svg viewBox="0 0 24 24" className="chev h-4 w-4 text-[var(--muted)]" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden><path d="M9 6l6 6-6 6" /></svg>
        </summary>
        <div className="pb-5">
        <label className="mt-2 flex items-center gap-2 text-sm">
          <input
            type="checkbox"
            checked={h.weatherEnabled}
            onChange={(e) => setH({ ...h, weatherEnabled: e.target.checked })}
          />
          Weather (Open-Meteo)
        </label>
        <div className="mt-2 flex gap-2">
          <input
            type="number"
            step="any"
            className="w-1/2 rounded-lg border border-stone-700 bg-stone-900 px-2 py-2 text-sm"
            placeholder="Lat"
            value={h.weatherLat ?? ""}
            onChange={(e) =>
              setH({ ...h, weatherLat: e.target.value === "" ? null : Number(e.target.value) })
            }
          />
          <input
            type="number"
            step="any"
            className="w-1/2 rounded-lg border border-stone-700 bg-stone-900 px-2 py-2 text-sm"
            placeholder="Lon"
            value={h.weatherLon ?? ""}
            onChange={(e) =>
              setH({ ...h, weatherLon: e.target.value === "" ? null : Number(e.target.value) })
            }
          />
        </div>
        <label className="mt-2 flex items-center gap-2 text-sm">
          <input
            type="checkbox"
            checked={h.quoteEnabled}
            onChange={(e) => setH({ ...h, quoteEnabled: e.target.checked })}
          />
          Quote of the day
        </label>
        <label className="flex items-center gap-2 text-sm">
          <input
            type="checkbox"
            checked={h.verseEnabled}
            onChange={(e) => setH({ ...h, verseEnabled: e.target.checked })}
          />
          Bible verse
        </label>
        <select
          className="mt-2 w-full rounded-lg border border-stone-700 bg-stone-900 px-3 py-2 text-sm"
          value={h.verseBundle}
          onChange={(e) => setH({ ...h, verseBundle: e.target.value as "KJV" | "WEB" })}
        >
          <option value="KJV">KJV</option>
          <option value="WEB">WEB</option>
        </select>
        <button
          type="button"
          className="mt-3 w-full rounded-xl border border-amber-500/50 py-2 text-sm"
          onClick={() => saveExtras().catch((e) => onMessage(e.message))}
        >
          Save morning extras
        </button>
      </div>
      </details>

      <details className="settings-group border-b border-[var(--line)]">
        <summary className="flex items-center justify-between py-4 outline-none focus-visible:bg-[var(--surface)]">
          <h2 className="text-[15px] font-medium">Inbound email (Mailgun)</h2>
          <svg viewBox="0 0 24 24" className="chev h-4 w-4 text-[var(--muted)]" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden><path d="M9 6l6 6-6 6" /></svg>
        </summary>
        <div className="pb-5">
        <p className="mb-2 text-xs text-stone-500">
          Set `SLIPNOTE_INBOUND_EMAIL_ENABLED=true` on the server. Allowlist sender addresses.
        </p>
        <label className="flex items-center gap-2 text-sm">
          <input type="checkbox" checked={emailOn} onChange={(e) => setEmailOn(e.target.checked)} />
          Enabled in app
        </label>
        <textarea
          className="mt-2 w-full rounded-lg border border-stone-700 bg-stone-900 px-3 py-2 text-xs"
          rows={2}
          placeholder="owner@example.com, partner@example.com"
          value={emailList}
          onChange={(e) => setEmailList(e.target.value)}
        />
        <button
          type="button"
          className="mt-2 w-full rounded-lg border border-stone-600 py-2 text-sm"
          onClick={() => saveInbound("email").catch((e) => onMessage(e.message))}
        >
          Save email allowlist + rotate secret
        </button>
      </div>
      </details>

      <details className="settings-group border-b border-[var(--line)]">
        <summary className="flex items-center justify-between py-4 outline-none focus-visible:bg-[var(--surface)]">
          <h2 className="text-[15px] font-medium">Inbound SMS (Twilio)</h2>
          <svg viewBox="0 0 24 24" className="chev h-4 w-4 text-[var(--muted)]" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden><path d="M9 6l6 6-6 6" /></svg>
        </summary>
        <div className="pb-5">
        <p className="mb-2 text-xs text-stone-500">Set `SLIPNOTE_INBOUND_SMS_ENABLED=true`. E.164 numbers.</p>
        <label className="flex items-center gap-2 text-sm">
          <input type="checkbox" checked={smsOn} onChange={(e) => setSmsOn(e.target.checked)} />
          Enabled in app
        </label>
        <textarea
          className="mt-2 w-full rounded-lg border border-stone-700 bg-stone-900 px-3 py-2 text-xs"
          rows={2}
          placeholder="+15551234567"
          value={smsList}
          onChange={(e) => setSmsList(e.target.value)}
        />
        <button
          type="button"
          className="mt-2 w-full rounded-lg border border-stone-600 py-2 text-sm"
          onClick={() => saveInbound("sms").catch((e) => onMessage(e.message))}
        >
          Save SMS allowlist + rotate secret
        </button>
        {rotatedMailgun ? (
          <p className="mt-2 break-all text-xs text-amber-300">Webhook signing secret: {rotatedMailgun}</p>
        ) : null}
      </div>
      </details>

      <details className="settings-group border-b border-[var(--line)]">
        <summary className="flex items-center justify-between py-4 outline-none focus-visible:bg-[var(--surface)]">
          <h2 className="text-[15px] font-medium">API tokens (Siri / Home Assistant)</h2>
          <svg viewBox="0 0 24 24" className="chev h-4 w-4 text-[var(--muted)]" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden><path d="M9 6l6 6-6 6" /></svg>
        </summary>
        <div className="pb-5">
        <input
          className="mt-2 w-full rounded-lg border border-stone-700 bg-stone-900 px-3 py-2 text-sm"
          value={tokenLabel}
          onChange={(e) => setTokenLabel(e.target.value)}
        />
        <button
          type="button"
          className="mt-2 w-full rounded-lg bg-stone-100 py-2 text-sm font-medium text-stone-900"
          onClick={() => mintToken().catch((e) => onMessage(e.message))}
        >
          Create token
        </button>
        {plainToken ? (
          <p className="mt-2 break-all text-xs text-amber-300">Copy now: {plainToken}</p>
        ) : null}
        <ul className="mt-3 space-y-1 text-xs text-stone-400">
          {tokens.map((t) => (
            <li key={t.id} className="flex justify-between gap-2 rounded bg-stone-900 px-2 py-1">
              <span>
                {t.label} ({t.scopes})
              </span>
              <button
                type="button"
                className="text-rose-400"
                onClick={() =>
                  clientApi.deleteApiToken(t.id).then(load).then(() => onMessage("Token revoked"))
                }
              >
                Revoke
              </button>
            </li>
          ))}
        </ul>
      </div>
      </details>

      <details className="settings-group border-b border-[var(--line)]">
        <summary className="flex items-center justify-between py-4 outline-none focus-visible:bg-[var(--surface)]">
          <h2 className="text-[15px] font-medium">Guest print links</h2>
          <svg viewBox="0 0 24 24" className="chev h-4 w-4 text-[var(--muted)]" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden><path d="M9 6l6 6-6 6" /></svg>
        </summary>
        <div className="pb-5">
        <button
          type="button"
          className="w-full rounded-lg border border-amber-500/50 py-2 text-sm"
          onClick={() => mintGuest().catch((e) => onMessage(e.message))}
        >
          Create guest link
        </button>
        {plainGuest ? (
          <p className="mt-2 break-all text-xs text-amber-300">
            POST /api/guest/print with Authorization: Bearer {plainGuest}
          </p>
        ) : null}
        <ul className="mt-3 space-y-1 text-xs">
          {guestLinks.map((g) => (
            <li key={g.id} className="flex justify-between rounded bg-stone-900 px-2 py-1">
              <span>
                {g.label} · expires {new Date(g.expiresAt).toLocaleDateString()}
              </span>
              <button
                type="button"
                className="text-rose-400"
                onClick={() =>
                  clientApi.deleteGuestLink(g.id).then(load).then(() => onMessage("Link revoked"))
                }
              >
                Revoke
              </button>
            </li>
          ))}
        </ul>
      </div>
      </details>

      <details className="settings-group border-b border-[var(--line)]">
        <summary className="flex items-center justify-between py-4 outline-none focus-visible:bg-[var(--surface)]">
          <h2 className="text-[15px] font-medium">Printer roles & health</h2>
          <svg viewBox="0 0 24 24" className="chev h-4 w-4 text-[var(--muted)]" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden><path d="M9 6l6 6-6 6" /></svg>
        </summary>
        <div className="pb-5">
        <ul className="mt-2 space-y-2 text-sm">
          {printers.map((p) => (
            <li key={p.id} className="rounded-lg bg-stone-900 p-2">
              <div className="font-medium">
                {p.name}{" "}
                {p.statusOffline ? <span className="text-rose-400">offline</span> : null}
                {p.statusPaperLow ? <span className="text-amber-400"> low paper</span> : null}
              </div>
              <div className="text-xs text-stone-500">
                {p.host}:{p.port} · usage {p.paperUsageCounter ?? 0}
              </div>
              <select
                className="mt-2 w-full rounded border border-stone-700 bg-stone-950 px-2 py-1 text-xs"
                value={p.role ?? "DEFAULT"}
                onChange={(e) =>
                  clientApi
                    .patchPrinter(p.id, {
                      role: e.target.value as "DEFAULT" | "KITCHEN" | "OFFICE",
                    })
                    .then(onPrintersChange)
                    .then(() => onMessage("Printer role updated"))
                }
              >
                <option value="DEFAULT">Default</option>
                <option value="KITCHEN">Kitchen</option>
                <option value="OFFICE">Office</option>
              </select>
            </li>
          ))}
        </ul>
      </div>
      </details>
    </>
  );
}