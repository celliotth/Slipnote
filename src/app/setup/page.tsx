"use client";

import Link from "next/link";
import { useState } from "react";
import { clientApi, setCsrfToken } from "@/lib/client-api";

export default function SetupPage() {
  const [prefix, setPrefix] = useState("192.168.1");
  const [hosts, setHosts] = useState<string[]>([]);
  const [msg, setMsg] = useState<string | null>(null);

  async function scan() {
    const me = await clientApi.me();
    if (me.csrfToken) setCsrfToken(me.csrfToken);
    const res = await clientApi.setupScan(prefix);
    setHosts(res.hosts);
    setMsg(res.hosts.length ? `Found ${res.hosts.length} device(s)` : "No printers found on :9100");
  }

  return (
    <div className="min-h-dvh bg-stone-950 px-4 py-5 text-stone-100">
      <Link href="/settings" className="text-sm text-amber-400">
        ← Settings
      </Link>
      <h1 className="mt-3 text-xl font-semibold">Setup wizard</h1>
      <p className="mt-2 text-sm text-stone-400">
        Scan your LAN for ESC/POS printers listening on port 9100. Enter the first three octets of your subnet.
      </p>
      <input
        className="mt-4 w-full rounded-lg border border-stone-700 bg-stone-900 px-3 py-2 text-sm"
        value={prefix}
        onChange={(e) => setPrefix(e.target.value)}
        placeholder="192.168.1"
      />
      <button type="button" className="mt-3 w-full rounded-lg bg-amber-600 py-2 text-sm" onClick={() => scan().catch((e) => setMsg(String(e)))}>
        Scan subnet
      </button>
      {msg && <p className="mt-2 text-sm text-emerald-400">{msg}</p>}
      <ul className="mt-4 space-y-1 text-sm">
        {hosts.map((h) => (
          <li key={h} className="rounded bg-stone-900 px-3 py-2">
            {h}:9100
          </li>
        ))}
      </ul>
    </div>
  );
}