"use client";

import { useState } from "react";
import { clientApi } from "@/lib/client-api";

type Entry = { id: string; name: string; color: string; added: boolean; primary: boolean };

/** Lists the other calendars in a connected Google account and adds the ones ticked. */
export function GoogleCalendarPicker({ sourceId, onAdded }: { sourceId: string; onAdded: () => void | Promise<void> }) {
  const [open, setOpen] = useState(false);
  const [list, setList] = useState<Entry[] | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);

  async function show() {
    setOpen(true);
    setErr(null);
    try {
      setList((await clientApi.googleCalendarsFor(sourceId)).calendars);
    } catch (e) {
      setErr(e instanceof Error ? e.message : "Could not load the calendars");
    }
  }

  async function add(c: Entry) {
    setBusy(c.id);
    setErr(null);
    try {
      await clientApi.addGoogleCalendar(sourceId, { calendarId: c.id, label: c.name.slice(0, 80), color: c.color });
      setList((cur) => cur?.map((x) => (x.id === c.id ? { ...x, added: true } : x)) ?? null);
      await onAdded();
    } catch (e) {
      setErr(e instanceof Error ? e.message : "Could not add it");
    } finally {
      setBusy(null);
    }
  }

  if (!open) {
    return (
      <button type="button" className="rounded-md border border-amber-500/50 px-2 py-1 text-xs text-amber-300 hover:bg-amber-500/10" onClick={() => void show()}>
        + More calendars from this account
      </button>
    );
  }
  return (
    <div className="mt-2 w-full rounded-lg border border-stone-800 p-3 text-xs">
      <div className="flex items-center justify-between">
        <p className="font-medium text-stone-300">Calendars in this Google account</p>
        <button type="button" className="text-stone-500" onClick={() => setOpen(false)}>
          Close
        </button>
      </div>
      {err ? <p className="mt-1 text-rose-400">{err}</p> : null}
      {!list && !err ? <p className="mt-1 text-stone-500">Loading…</p> : null}
      <ul className="mt-2 space-y-1.5">
        {list?.map((c) => (
          <li key={c.id} className="flex items-center justify-between gap-2">
            <span className="flex items-center gap-2">
              <span className="inline-block h-3 w-3 rounded-full" style={{ background: c.color || "#78716c" }} />
              {c.name}
              {c.primary ? <span className="text-stone-500">(main)</span> : null}
            </span>
            {c.added ? (
              <span className="text-emerald-400">Added</span>
            ) : (
              <button
                type="button"
                className="rounded-md border border-amber-500/50 px-2 py-0.5 text-amber-300"
                disabled={busy !== null}
                onClick={() => void add(c)}
              >
                {busy === c.id ? "Adding…" : "Add"}
              </button>
            )}
          </li>
        ))}
      </ul>
    </div>
  );
}
