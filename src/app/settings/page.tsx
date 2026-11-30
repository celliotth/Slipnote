"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { clientApi, setCsrfToken, type PrintJobWire, type PrinterWire } from "@/lib/client-api";
import { DEFAULT_PRINTER_PORT } from "@slipnote/config";
import { ReceiptPreview } from "@/components/ReceiptPreview";
import { VisibilityToggle, type VisibilityChoice } from "@/components/VisibilityToggle";
import type { PreviewItemWire } from "@/lib/client-api";
import { JobReprintButton } from "@/components/JobReprintButton";

export default function SettingsPage() {
  const [printers, setPrinters] = useState<PrinterWire[]>([]);
  const [jobs, setJobs] = useState<PrintJobWire[]>([]);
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

  async function refresh() {
    const me = await clientApi.me();
    if (me.csrfToken) setCsrfToken(me.csrfToken);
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
  }

  async function saveDailyPrint() {
    await clientApi.patchHouseholdSettings({
      timeZone,
      dailyPrintEnabled,
      dailyPrintTime,
    });
    setMsg("Daily today slip schedule saved");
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

  return (
    <div className="min-h-dvh bg-stone-950 px-4 py-5 pb-20 text-stone-100">
      <h1 className="text-lg font-semibold">Printer settings</h1>
      <Link href="/" className="text-sm text-amber-400">
        ← Home
      </Link>

      <section className="mt-6 rounded-2xl border border-stone-800 p-4">
        <h2 className="text-sm font-medium text-stone-300">New notes default</h2>
        <p className="mb-2 text-xs text-stone-500">Applies to compose & voice unless you change it.</p>
        <VisibilityToggle
          value={defaultVisibility}
          onChange={(v) => saveDefaultVisibility(v).catch((e) => setMsg(e.message))}
          compact
        />
      </section>

      <section className="mt-6 rounded-2xl border border-stone-800 p-4">
        <h2 className="text-sm font-medium text-stone-300">Daily today slip</h2>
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
      </section>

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

      <section className="mt-8">
        <h2 className="text-sm text-stone-400">Saved printers</h2>
        <ul className="mt-2 space-y-2 text-sm">
          {printers.map((p) => (
            <li key={p.id} className="rounded-lg bg-stone-900 px-3 py-2">
              {p.name} — {p.host}:{p.port} ({p.paperWidthMm}mm / {p.columns} cols)
            </li>
          ))}
        </ul>
      </section>

      <section className="mt-6">
        <h2 className="text-sm text-stone-400">Recent print jobs</h2>
        <ul className="mt-2 space-y-2 text-sm">
          {jobs.map((j) => (
            <li
              key={j.id}
              className="flex items-center justify-between gap-2 rounded-lg bg-stone-900 px-3 py-2"
            >
              <span>
                <span className="font-medium">{j.label}</span> — {j.status}
                {j.error ? <span className="block text-rose-400">{j.error}</span> : null}
              </span>
              {j.reprintable !== false ? (
                <JobReprintButton jobId={j.id} onDone={() => refresh().catch(() => undefined)} />
              ) : (
                <span className="text-xs text-stone-600">Purged</span>
              )}
            </li>
          ))}
        </ul>
      </section>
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