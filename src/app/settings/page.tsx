"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { clientApi, setCsrfToken, type PrintJobWire, type PrinterWire } from "@/lib/client-api";
import { DEFAULT_PRINTER_PORT } from "@slipnote/config";
import { ReceiptPreview } from "@/components/ReceiptPreview";
import { VisibilityToggle, type VisibilityChoice } from "@/components/VisibilityToggle";
import type { PreviewItemWire } from "@/lib/client-api";
import { JobReprintButton } from "@/components/JobReprintButton";
import { SettingsHouseholdPanels } from "@/components/settings/SettingsHouseholdPanels";

function retryWhen(iso: string): string {
  const s = Math.round((new Date(iso).getTime() - Date.now()) / 1000);
  if (s <= 5) return "shortly";
  return s < 90 ? `in ${s} seconds` : `in ${Math.round(s / 60)} minutes`;
}

const CANCELLABLE = new Set(["QUEUED", "PRINTING", "FAILED", "HELD"]);
const RESTARTABLE = new Set(["HELD", "FAILED"]);
const JOB_STATUS_LABEL: Record<string, string> = {
  QUEUED: "Waiting to print",
  PRINTING: "Printing",
  DONE: "Printed",
  FAILED: "Failed",
  HELD: "On hold: fix the printer, then restart",
  CANCELLED: "Cancelled",
};

export default function SettingsPage() {
  const [printers, setPrinters] = useState<PrinterWire[]>([]);
  const [jobs, setJobs] = useState<PrintJobWire[]>([]);
  const [showAllJobs, setShowAllJobs] = useState(false);
  const [build, setBuild] = useState<string | null>(null);
  const [blocked, setBlocked] = useState(false);
  const [name, setName] = useState("Receipt printer");
  const [host, setHost] = useState("");
  const [port, setPort] = useState(DEFAULT_PRINTER_PORT);
  const [width, setWidth] = useState<58 | 80>(80);
  const [columns, setColumns] = useState(48);
  const [preview, setPreview] = useState<PreviewItemWire[] | null>(null);
  const [msg, setMsg] = useState<string | null>(null);
  const [defaultVisibility, setDefaultVisibility] = useState<VisibilityChoice>("shared");
  const [timeZone, setTimeZone] = useState("America/Chicago");
  const [dailyPrintEnabled, setDailyPrintEnabled] = useState(false);
  const [dailyPrintTime, setDailyPrintTime] = useState("07:00");
  const [dailyPrintMode, setDailyPrintMode] = useState<"FAMILY" | "PER_PERSON">("FAMILY");
  const [homeCidrs, setHomeCidrs] = useState("192.168.0.0/16,10.0.0.0/8,172.16.0.0/12");
  const [homePublicIps, setHomePublicIps] = useState("");
  const [presenceStaleMinutes, setPresenceStaleMinutes] = useState(15);
  const [deliveryMode, setDeliveryMode] = useState<"AUTO" | "PRINT_NOTIFY" | "PHONE_ONLY">("AUTO");
  const [presenceHomeAway, setPresenceHomeAway] = useState<string | null>(null);
  const [manualHomeAway, setManualHomeAway] = useState<string | null>(null);

  async function refresh() {
    const me = await clientApi.me();
    if (me.csrfToken) setCsrfToken(me.csrfToken);
    if (me.user.role === "CHILD") {
      setBlocked(true);
      return;
    }
    clientApi
      .version()
      .then((v) => setBuild(v.build))
      .catch(() => undefined);
    const [p, j, h] = await Promise.all([
      clientApi.printers(),
      clientApi.printJobs(),
      clientApi.householdSettings(),
    ]);
    setPrinters(p.printers);
    setJobs(j.jobs);
    if (p.printers[0] && !host) {
      setHost(p.printers[0].host);
    }
    setDefaultVisibility(me.user.defaultNoteVisibility);
    setTimeZone(h.household.timeZone);
    setDailyPrintEnabled(h.household.dailyPrintEnabled);
    setDailyPrintTime(h.household.dailyPrintTime);
    setDailyPrintMode(h.household.dailyPrintMode ?? "FAMILY");
    setHomeCidrs(h.household.homeCidrs);
    setHomePublicIps(h.household.homePublicIps);
    setPresenceStaleMinutes(h.household.presenceStaleMinutes);
    const d = await clientApi.deliverySettings();
    setDeliveryMode(d.deliveryMode);
    setPresenceHomeAway(d.presence?.homeAway ?? null);
    setManualHomeAway(d.presence?.manualHomeAway ?? null);
  }

  async function removePrinter(id: string, name: string) {
    if (!window.confirm(`Remove "${name}"? Anything still waiting for it will be cancelled.`)) return;
    const res = await clientApi.deletePrinter(id);
    setMsg(
      res.cancelledJobs > 0
        ? `Printer removed. ${res.cancelledJobs} waiting job${res.cancelledJobs === 1 ? "" : "s"} cancelled.`
        : "Printer removed",
    );
    await refresh();
  }

  async function cancelJob(id: string) {
    await clientApi.cancelPrintJob(id);
    setMsg("Print job cancelled");
    await refresh();
  }

  async function restartJob(id: string) {
    await clientApi.restartPrintJob(id);
    setMsg("Slip restarted");
    await refresh();
  }

  async function restartHeld() {
    const res = await clientApi.restartHeldPrintJobs();
    setMsg(res.restarted > 0 ? `${res.restarted} held slip${res.restarted === 1 ? "" : "s"} restarted` : "Nothing was on hold");
    await refresh();
  }

  async function cancelAllJobs() {
    const res = await clientApi.cancelAllPrintJobs();
    setMsg(res.cancelled > 0 ? `${res.cancelled} job${res.cancelled === 1 ? "" : "s"} cancelled` : "Nothing was waiting");
    await refresh();
  }

  async function saveDailyPrint() {
    await clientApi.patchHouseholdSettings({
      timeZone,
      dailyPrintEnabled,
      dailyPrintTime,
      dailyPrintMode,
    });
    setMsg("Daily today slip schedule saved");
  }

  async function saveHomeNetwork() {
    await clientApi.patchHouseholdSettings({
      homeCidrs,
      homePublicIps,
      presenceStaleMinutes,
    });
    setMsg("Home network presence settings saved");
  }

  async function saveDeliveryMode(mode: "AUTO" | "PRINT_NOTIFY" | "PHONE_ONLY") {
    setDeliveryMode(mode);
    await clientApi.patchDeliveryMode(mode);
    setMsg("Delivery mode saved");
    await refresh();
  }

  async function setManualPresence(mode: "HOME" | "AWAY" | null) {
    await clientApi.setPresenceManual(mode);
    setManualHomeAway(mode);
    setMsg(mode ? `Manual status: ${mode}` : "Manual override cleared");
    await refresh();
  }

  async function saveDefaultVisibility(v: VisibilityChoice) {
    setDefaultVisibility(v);
    await clientApi.setDefaultNoteVisibility(v);
    setMsg("Default note visibility saved");
  }

  useEffect(() => {
    refresh().catch(() => undefined);
  }, []);

  async function savePrinter() {
    await clientApi.addPrinter({
      name,
      host,
      port,
      paperWidthMm: width,
      columns: width === 58 ? 32 : columns,
    });
    setMsg("Printer saved");
    await refresh();
  }

  async function testPrint() {
    const res = await clientApi.printPreview({ kind: "test" });
    setPreview(res.previewItems);
    await clientApi.printEnqueue({ label: "Test print", receipt: res.receipt });
    setMsg("Test job queued");
    await refresh();
  }

  if (blocked) {
    return (
      <div className="mx-auto min-h-dvh max-w-md px-5 pt-10">
        <h1 className="text-[26px] font-semibold tracking-tight">Settings</h1>
        <p className="mt-4 rounded-xl border border-[var(--line)] p-4 text-[15px]">
          Settings are for parents. Ask a parent if something needs changing.
        </p>
      </div>
    );
  }

  return (
    <div className="mx-auto min-h-dvh max-w-md px-5 pb-20 pt-10 md:max-w-2xl md:px-10 md:pt-14 text-[var(--foreground)]">
      <h1 className="text-[26px] font-semibold tracking-tight">Settings</h1>
      <p className="mt-1 text-sm text-[var(--muted)]">Printer, partner, calendars and access.</p>
      <div className="mt-6 border-t border-[var(--line)]" />

      <Link
        href="/people"
        className="flex items-center justify-between gap-4 border-b border-[var(--line)] py-4 outline-none focus-visible:bg-[var(--surface)]"
      >
        <span>
          <span className="block text-[15px] font-medium">People</span>
          <span className="block text-sm text-[var(--muted)]">Add your family and choose who can sign in</span>
        </span>
        <svg viewBox="0 0 24 24" className="h-4 w-4 shrink-0 text-[var(--muted)]" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
          <path d="M9 6l6 6-6 6" />
        </svg>
      </Link>

      <details className="settings-group border-b border-[var(--line)]" open>
        <summary className="flex items-center justify-between py-4 outline-none focus-visible:bg-[var(--surface)]">
          <h2 className="text-[15px] font-medium">New notes default</h2>
          <svg viewBox="0 0 24 24" className="chev h-4 w-4 text-[var(--muted)]" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden><path d="M9 6l6 6-6 6" /></svg>
        </summary>
        <div className="pb-5">
        <p className="mb-2 text-xs text-stone-500">Applies to compose & voice unless you change it.</p>
        <VisibilityToggle
          value={defaultVisibility}
          onChange={(v) => saveDefaultVisibility(v).catch((e) => setMsg(e.message))}
          compact
        />
      </div>
      </details>

      <SettingsHouseholdPanels
        printers={printers}
        onPrintersChange={refresh}
        onMessage={setMsg}
      />

      <details className="settings-group border-b border-[var(--line)]">
        <summary className="flex items-center justify-between py-4 outline-none focus-visible:bg-[var(--surface)]">
          <h2 className="text-[15px] font-medium">Notes to partner</h2>
          <svg viewBox="0 0 24 24" className="chev h-4 w-4 text-[var(--muted)]" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden><path d="M9 6l6 6-6 6" /></svg>
        </summary>
        <div className="pb-5">
        <p className="mb-3 text-xs text-stone-500">
          How notes from your partner reach you. Auto prints when you’re home; away sends the note in
          the push notification.
        </p>
        <div className="flex flex-col gap-2">
          {(
            [
              ["AUTO", "Auto (home → print + alert, away → phone)"],
              ["PRINT_NOTIFY", "Always print + notify"],
              ["PHONE_ONLY", "Phone only (no print)"],
            ] as const
          ).map(([value, label]) => (
            <button
              key={value}
              type="button"
              onClick={() => saveDeliveryMode(value).catch((e) => setMsg(e.message))}
              className={`rounded-lg px-3 py-2 text-left text-sm ${
                deliveryMode === value ? "bg-amber-500 text-stone-950" : "bg-stone-800"
              }`}
            >
              {label}
            </button>
          ))}
        </div>
        {presenceHomeAway ? (
          <p className="mt-3 text-xs text-stone-500">
            Detected: <span className="text-stone-300">{presenceHomeAway}</span>
            {manualHomeAway ? ` (manual: ${manualHomeAway})` : null}
          </p>
        ) : null}
        <div className="mt-3 flex gap-2">
          <button
            type="button"
            className="flex-1 rounded-lg border border-stone-700 py-2 text-xs"
            onClick={() => setManualPresence("HOME").catch((e) => setMsg(e.message))}
          >
            I’m home
          </button>
          <button
            type="button"
            className="flex-1 rounded-lg border border-stone-700 py-2 text-xs"
            onClick={() => setManualPresence("AWAY").catch((e) => setMsg(e.message))}
          >
            I’m away
          </button>
          <button
            type="button"
            className="flex-1 rounded-lg border border-stone-700 py-2 text-xs"
            onClick={() => setManualPresence(null).catch((e) => setMsg(e.message))}
          >
            Auto
          </button>
        </div>
      </div>
      </details>

      <details className="settings-group border-b border-[var(--line)]">
        <summary className="flex items-center justify-between py-4 outline-none focus-visible:bg-[var(--surface)]">
          <h2 className="text-[15px] font-medium">Home network (presence)</h2>
          <svg viewBox="0 0 24 24" className="chev h-4 w-4 text-[var(--muted)]" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden><path d="M9 6l6 6-6 6" /></svg>
        </summary>
        <div className="pb-5">
        <p className="mb-3 text-xs text-stone-500">
          Requests from these LAN CIDRs (and optional public home IP) count as “home” when the PWA
          heartbeats recently.
        </p>
        <input
          className="mb-2 w-full rounded-lg border border-stone-700 bg-stone-900 px-3 py-2 text-sm"
          value={homeCidrs}
          onChange={(e) => setHomeCidrs(e.target.value)}
          placeholder="192.168.0.0/16,10.0.0.0/8"
        />
        <input
          className="mb-2 w-full rounded-lg border border-stone-700 bg-stone-900 px-3 py-2 text-sm"
          value={homePublicIps}
          onChange={(e) => setHomePublicIps(e.target.value)}
          placeholder="Optional WAN IP when not on LAN"
        />
        <label className="mb-2 block text-xs text-stone-500">
          Heartbeat stale (minutes)
          <input
            type="number"
            min={5}
            max={120}
            className="mt-1 w-full rounded-lg border border-stone-700 bg-stone-900 px-3 py-2 text-sm"
            value={presenceStaleMinutes}
            onChange={(e) => setPresenceStaleMinutes(Number(e.target.value))}
          />
        </label>
        <button
          type="button"
          className="w-full rounded-xl border border-amber-500/50 py-2 text-sm"
          onClick={() => saveHomeNetwork().catch((e) => setMsg(e.message))}
        >
          Save home network
        </button>
      </div>
      </details>

      <details className="settings-group border-b border-[var(--line)]">
        <summary className="flex items-center justify-between py-4 outline-none focus-visible:bg-[var(--surface)]">
          <h2 className="text-[15px] font-medium">Daily today slip</h2>
          <svg viewBox="0 0 24 24" className="chev h-4 w-4 text-[var(--muted)]" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden><path d="M9 6l6 6-6 6" /></svg>
        </summary>
        <div className="pb-5">
        <p className="mb-3 text-xs text-stone-500">
          Worker auto-prints open shared-list items once per local day (no duplicate if restarted).
        </p>
        <label className="mb-2 flex items-center gap-2 text-sm">
          <input
            type="checkbox"
            checked={dailyPrintEnabled}
            onChange={(e) => setDailyPrintEnabled(e.target.checked)}
          />
          Enable scheduled print
        </label>
        <fieldset className="mb-3 text-sm">
          <legend className="mb-1 text-xs text-stone-500">What to print</legend>
          <label className="mb-1 flex items-start gap-2">
            <input type="radio" name="dailyMode" className="mt-1" checked={dailyPrintMode === "FAMILY"} onChange={() => setDailyPrintMode("FAMILY")} />
            <span>One family sheet <span className="block text-xs text-stone-500">Everyone&apos;s tasks and the kids&apos; chores on a single slip.</span></span>
          </label>
          <label className="flex items-start gap-2">
            <input type="radio" name="dailyMode" className="mt-1" checked={dailyPrintMode === "PER_PERSON"} onChange={() => setDailyPrintMode("PER_PERSON")} />
            <span>A slip for each person <span className="block text-xs text-stone-500">Each person gets their own slip to carry around.</span></span>
          </label>
        </fieldset>
        <input
          className="mb-2 w-full rounded-lg border border-stone-700 bg-stone-900 px-3 py-2 text-sm"
          value={timeZone}
          onChange={(e) => setTimeZone(e.target.value)}
          placeholder="IANA time zone"
        />
        <input
          className="mb-2 w-full rounded-lg border border-stone-700 bg-stone-900 px-3 py-2 text-sm"
          value={dailyPrintTime}
          onChange={(e) => setDailyPrintTime(e.target.value)}
          placeholder="HH:mm"
        />
        <button
          type="button"
          className="w-full rounded-xl border border-amber-500/50 py-2 text-sm"
          onClick={() => saveDailyPrint().catch((e) => setMsg(e.message))}
        >
          Save schedule
        </button>
        <Link href="/slips" className="mt-2 block text-center text-xs text-amber-400">
          Recent slips →
        </Link>
      </div>
      </details>

      <div className="mt-6 space-y-3 rounded-2xl border border-stone-800 p-4">
        <input
          className="w-full rounded-lg border border-stone-700 bg-stone-900 px-3 py-2"
          value={name}
          onChange={(e) => setName(e.target.value)}
          placeholder="Name"
        />
        <input
          className="w-full rounded-lg border border-stone-700 bg-stone-900 px-3 py-2"
          value={host}
          onChange={(e) => setHost(e.target.value)}
          placeholder="Printer IP"
        />
        <input
          type="number"
          className="w-full rounded-lg border border-stone-700 bg-stone-900 px-3 py-2"
          value={port}
          onChange={(e) => setPort(Number(e.target.value))}
        />
        <div className="flex gap-2">
          {([58, 80] as const).map((w) => (
            <button
              key={w}
              type="button"
              onClick={() => {
                setWidth(w);
                setColumns(w === 58 ? 32 : 48);
              }}
              className={`flex-1 rounded-lg py-2 text-sm ${
                width === w ? "bg-amber-500 text-stone-950" : "bg-stone-800"
              }`}
            >
              {w}mm
            </button>
          ))}
        </div>
        {width === 80 ? (
          <ColumnPicker columns={columns} onChange={setColumns} />
        ) : null}
        <button
          type="button"
          onClick={() => savePrinter().catch((e) => setMsg(e.message))}
          className="w-full rounded-xl bg-stone-100 py-3 text-sm font-medium text-stone-900"
        >
          Save printer
        </button>
        <button
          type="button"
          onClick={() => testPrint().catch((e) => setMsg(e.message))}
          className="w-full rounded-xl border border-amber-500/60 py-3 text-sm"
        >
          Test print
        </button>
      </div>

      {msg ? <p className="mt-3 text-sm text-amber-300">{msg}</p> : null}

      {preview ? (
        <div className="mt-6">
          <ReceiptPreview items={preview} columns={width === 58 ? 32 : columns} />
        </div>
      ) : null}

      <section className="mt-10" aria-label="Saved printers">
        <div className="flex items-center justify-between gap-3">
          <h2 className="text-[15px] font-medium">Saved printers</h2>
          <Link href="/diagnostics" className="text-sm text-[var(--accent)] outline-none focus-visible:underline">
            Not printing? Troubleshoot
          </Link>
        </div>
        <p className="mt-1 text-sm text-[var(--muted)]">
          Don&apos;t know your printer&apos;s address?{" "}
          <Link href="/setup" className="text-[var(--accent)] outline-none focus-visible:underline">
            Find printers on my network
          </Link>
        </p>
        {printers.length === 0 ? (
          <p className="mt-2 text-sm text-[var(--muted)]">No printers yet. Add one above.</p>
        ) : (
          <ul className="mt-2 divide-y divide-[var(--line)] border-y border-[var(--line)]">
            {printers.map((p) => (
              <li key={p.id} className="flex items-center justify-between gap-3 py-3">
                <span className="min-w-0">
                  <span className="block truncate text-[15px]">{p.name}</span>
                  <span className="block text-sm text-[var(--muted)]">
                    {p.host}:{p.port} · {p.paperWidthMm} mm · {p.columns} columns
                  </span>
                </span>
                <button
                  type="button"
                  onClick={() => removePrinter(p.id, p.name).catch((e) => setMsg(e.message))}
                  className="shrink-0 rounded-lg border border-[var(--line)] px-3 py-1.5 text-sm text-rose-400 outline-none hover:bg-[var(--surface)] focus-visible:ring-2 focus-visible:ring-[var(--accent)]"
                  aria-label={`Remove ${p.name}`}
                >
                  Remove
                </button>
              </li>
            ))}
          </ul>
        )}
      </section>

      <details className="settings-group mt-6 border-y border-[var(--line)]" aria-label="Recent print jobs">
        <summary className="flex items-center justify-between gap-3 py-4 outline-none focus-visible:bg-[var(--surface)]">
          <h2 className="text-[15px] font-medium">
            Recent print jobs
            <span className="ml-2 text-sm font-normal text-[var(--muted)]">{jobs.length}</span>
            {jobs.filter((j) => CANCELLABLE.has(j.status)).length > 0 ? (
              <span className="ml-2 text-sm font-normal text-[var(--ember)]">
                {jobs.filter((j) => j.status === "HELD").length > 0
                  ? `${jobs.filter((j) => j.status === "HELD").length} on hold`
                  : `${jobs.filter((j) => CANCELLABLE.has(j.status)).length} waiting`}
              </span>
            ) : null}
          </h2>
          <svg viewBox="0 0 24 24" className="chev h-4 w-4 text-[var(--muted)]" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden><path d="M9 6l6 6-6 6" /></svg>
        </summary>
        <div className="pb-5">
          {jobs.some((j) => j.status === "HELD") ? (
            <button
              type="button"
              onClick={() => restartHeld().catch((e) => setMsg(e.message))}
              className="mb-3 mr-2 rounded-lg border border-[var(--accent)] px-3 py-1.5 text-sm text-[var(--accent)] outline-none hover:bg-[var(--surface)] focus-visible:ring-2 focus-visible:ring-[var(--accent)]"
            >
              Restart all held
            </button>
          ) : null}
          {jobs.some((j) => CANCELLABLE.has(j.status)) ? (
            <button
              type="button"
              onClick={() => cancelAllJobs().catch((e) => setMsg(e.message))}
              className="mb-3 rounded-lg border border-[var(--line)] px-3 py-1.5 text-sm text-rose-400 outline-none hover:bg-[var(--surface)] focus-visible:ring-2 focus-visible:ring-[var(--accent)]"
            >
              Cancel all waiting
            </button>
          ) : null}
        {jobs.length === 0 ? (
          <p className="mt-2 text-sm text-[var(--muted)]">Nothing has been printed yet.</p>
        ) : (
          <ul className="mt-2 divide-y divide-[var(--line)] border-y border-[var(--line)]">
            {(showAllJobs ? jobs : jobs.slice(0, 10)).map((j) => (
              <li key={j.id} className="flex items-center justify-between gap-3 py-3">
                <span className="min-w-0">
                  <span className="block truncate text-[15px]">{j.label}</span>
                  <span className={`block text-sm ${j.status === "FAILED" ? "text-rose-400" : "text-[var(--muted)]"}`}>
                    {JOB_STATUS_LABEL[j.status] ?? j.status}
                    {j.status === "FAILED" && j.nextAttemptAt ? ` · trying again ${retryWhen(j.nextAttemptAt)}` : ""}
                    {(j.status === "FAILED" || j.status === "HELD") && j.error ? ` · ${j.error}` : ""}
                  </span>
                </span>
                <span className="flex shrink-0 items-center gap-2">
                  {RESTARTABLE.has(j.status) ? (
                    <button
                      type="button"
                      onClick={() => restartJob(j.id).catch((e) => setMsg(e.message))}
                      className="rounded-lg border border-[var(--accent)] px-3 py-1.5 text-sm text-[var(--accent)] outline-none hover:bg-[var(--surface)] focus-visible:ring-2 focus-visible:ring-[var(--accent)]"
                      aria-label={`Restart ${j.label}`}
                    >
                      Restart
                    </button>
                  ) : null}
                  {CANCELLABLE.has(j.status) ? (
                    <button
                      type="button"
                      onClick={() => cancelJob(j.id).catch((e) => setMsg(e.message))}
                      className="rounded-lg border border-[var(--line)] px-3 py-1.5 text-sm text-rose-400 outline-none hover:bg-[var(--surface)] focus-visible:ring-2 focus-visible:ring-[var(--accent)]"
                      aria-label={`Cancel ${j.label}`}
                    >
                      Cancel
                    </button>
                  ) : null}
                  {j.reprintable !== false && !CANCELLABLE.has(j.status) ? (
                    <JobReprintButton jobId={j.id} onDone={() => refresh().catch(() => undefined)} />
                  ) : null}
                </span>
              </li>
            ))}
          </ul>
        )}
        {jobs.length > 10 ? (
          <button
            type="button"
            onClick={() => setShowAllJobs((v) => !v)}
            className="mt-3 rounded-lg border border-[var(--line)] px-3 py-1.5 text-sm outline-none hover:bg-[var(--surface)] focus-visible:ring-2 focus-visible:ring-[var(--accent)]"
          >
            {showAllJobs ? "Show fewer" : `Show older (${jobs.length - 10} more)`}
          </button>
        ) : null}
        </div>
      </details>

      {build ? <p className="mt-8 text-center text-xs text-[var(--muted)]">Slipnote build {build}</p> : null}
    </div>
  );
}

function ColumnPicker({
  columns,
  onChange,
}: {
  columns: number;
  onChange: (n: number) => void;
}) {
  return (
    <div className="flex gap-2">
      {[42, 48].map((c) => (
        <button
          key={c}
          type="button"
          onClick={() => onChange(c)}
          className={`flex-1 rounded-lg py-2 text-sm ${
            columns === c ? "bg-amber-500 text-stone-950" : "bg-stone-800"
          }`}
        >
          {c} columns
        </button>
      ))}
    </div>
  );
}