"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { clientApi, setCsrfToken } from "@/lib/client-api";

export default function SetupPage() {
  const router = useRouter();
  const [prefix, setPrefix] = useState("192.168.1");
  const [hosts, setHosts] = useState<string[]>([]);
  const [msg, setMsg] = useState<string | null>(null);
  const [printerHost, setPrinterHost] = useState("");

  async function ensureSession() {
    const me = await clientApi.me();
    if (me.csrfToken) setCsrfToken(me.csrfToken);
  }

  async function scan() {
    await ensureSession();
    const res = await clientApi.setupScan(prefix);
    setHosts(res.hosts);
    if (res.hosts[0]) setPrinterHost(res.hosts[0]);
    setMsg(res.hosts.length ? `Found ${res.hosts.length} device(s)` : "No printers found on :9100");
  }

  async function savePrinter() {
    if (!printerHost.trim()) {
      setMsg("Pick a printer IP from scan or type one");
      return;
    }
    await ensureSession();
    await clientApi.addPrinter({
      name: "Receipt printer",
      host: printerHost.trim(),
      port: 9100,
      paperWidthMm: 80,
      columns: 48,
    });
    setMsg("Printer saved");
  }

  async function finish() {
    await ensureSession();
    await clientApi.patchHouseholdSettings({ setupCompleted: true });
    setMsg("Setup complete");
    router.replace("/");
  }

  return (
    <div className="min-h-dvh bg-stone-950 px-4 py-5 pb-24 text-stone-100">
      <h1 className="text-xl font-semibold">Welcome — quick setup</h1>
      <p className="mt-2 text-sm text-stone-400">
        Find your LAN receipt printer, confirm it, then continue to the app. You can change everything
        later under Printer settings.
      </p>

      <section className="mt-6 rounded-2xl border border-stone-800 p-4">
        <h2 className="text-sm font-medium">1. Scan subnet</h2>
        <input
          className="mt-2 w-full rounded-lg border border-stone-700 bg-stone-900 px-3 py-2 text-sm"
          value={prefix}
          onChange={(e) => setPrefix(e.target.value)}
          placeholder="192.168.1"
        />
        <button
          type="button"
          className="mt-3 w-full rounded-lg bg-amber-600 py-2 text-sm"
          onClick={() => scan().catch((e) => setMsg(String(e)))}
        >
          Scan port 9100
        </button>
        <ul className="mt-3 space-y-1 text-sm">
          {hosts.map((h) => (
            <li key={h}>
              <button
                type="button"
                className={`w-full rounded px-3 py-2 text-left ${
                  printerHost === h ? "bg-amber-500 text-stone-950" : "bg-stone-900"
                }`}
                onClick={() => setPrinterHost(h)}
              >
                {h}:9100
              </button>
            </li>
          ))}
        </ul>
      </section>

      <section className="mt-4 rounded-2xl border border-stone-800 p-4">
        <h2 className="text-sm font-medium">2. Printer IP</h2>
        <input
          className="mt-2 w-full rounded-lg border border-stone-700 bg-stone-900 px-3 py-2 text-sm"
          value={printerHost}
          onChange={(e) => setPrinterHost(e.target.value)}
          placeholder="192.168.1.50"
        />
        <button
          type="button"
          className="mt-3 w-full rounded-lg border border-stone-600 py-2 text-sm"
          onClick={() => savePrinter().catch((e) => setMsg(String(e)))}
        >
          Save printer
        </button>
      </section>

      <button
        type="button"
        className="mt-6 w-full rounded-xl bg-stone-100 py-3 text-sm font-medium text-stone-900"
        onClick={() => finish().catch((e) => setMsg(String(e)))}
      >
        Finish setup
      </button>

      {msg ? <p className="mt-3 text-sm text-emerald-400">{msg}</p> : null}

      <Link href="/settings" className="mt-4 block text-center text-xs text-stone-500">
        Skip for now → settings
      </Link>
    </div>
  );
}