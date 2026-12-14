"use client";

import { useState } from "react";
import { clientApi } from "@/lib/client-api";

/** Type the code a TV is showing, give the screen a name, connect. */
export function ConnectScreen({
  onConnected,
  big,
  reconnect,
}: {
  onConnected?: (name: string) => void;
  big?: boolean;
  /** Put this existing screen back (same name and settings) instead of adding a new one. */
  reconnect?: { id: string; name: string };
}) {
  const [code, setCode] = useState("");
  const [name, setName] = useState(reconnect?.name ?? "Living room TV");
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const field = `w-full rounded-xl border border-[var(--line)] bg-[var(--background)] px-3 ${big ? "py-3 text-lg" : "py-2 text-sm"}`;

  async function connect() {
    setBusy(true);
    setMsg(null);
    try {
      const r = await clientApi.claimHubScreen(
        code,
        name.trim() || "TV",
        reconnect?.id,
      );
      setMsg({
        ok: true,
        text: `Connected! ${r.display.name} will show SlipNote in a few seconds.`,
      });
      setCode("");
      onConnected?.(r.display.name);
    } catch (e) {
      setMsg({
        ok: false,
        text:
          e instanceof Error
            ? e.message
            : "That didn't work. Check the code on the TV.",
      });
    } finally {
      setBusy(false);
    }
  }

  return (
    <form
      className="space-y-3"
      onSubmit={(e) => {
        e.preventDefault();
        void connect();
      }}
    >
      <label className="block text-sm">
        Code on the TV
        <input
          className={`${field} mt-1 text-center font-mono uppercase tracking-[0.3em] ${big ? "text-3xl" : "text-xl"}`}
          inputMode="text"
          autoCapitalize="characters"
          autoComplete="off"
          spellCheck={false}
          maxLength={12}
          placeholder="ABC 123"
          value={code}
          onChange={(e) => setCode(e.target.value.toUpperCase())}
          aria-label="Code on the TV"
        />
      </label>
      {reconnect ? null : (
        <label className="block text-sm">
          Name for this screen
          <input
            className={`${field} mt-1`}
            maxLength={60}
            value={name}
            onChange={(e) => setName(e.target.value)}
          />
        </label>
      )}
      <button
        type="submit"
        disabled={busy || code.replace(/[\s-]/g, "").length < 6}
        className={`w-full rounded-xl bg-amber-500 font-semibold text-stone-950 disabled:opacity-40 ${big ? "py-3 text-lg" : "py-2 text-sm"}`}
      >
        {busy ? "Connecting…" : "Connect"}
      </button>
      {msg ? (
        <p
          role="status"
          className={`rounded-lg px-3 py-2 text-sm ${msg.ok ? "bg-emerald-500/15 text-emerald-300" : "bg-rose-500/15 text-rose-300"}`}
        >
          {msg.text}
        </p>
      ) : null}
    </form>
  );
}
